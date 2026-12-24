// Tier 1 & 2 Pro EV Diagnostics (#1, #2, #3, #4, #6, #10, #11, #12, #14, #15)
const LS_V54_LAST_SCAN = "punchev_v54_last_scan";
const LS_V54_INSUL_LOG = "punchev_v54_insul_log";
const LS_V54_FW_LOG    = "punchev_v54_fw_log";
const LS_V54_CHG_LOG   = "punchev_v54_chg_log";
const LS_V54_AUX_LOG   = "punchev_v54_aux_log";
const LS_V54_MINHIST   = "punchev_v54_min_hist";

const v54State = {
  lastEcu12v: [],
  rolling60m: { soc: [], packV: [], kw: [], auxV: [], tempC: [], dv: [] },
  activeCurve: [],
  adapterInfo: { tier: "ok", name: "Not fingerprinted yet", delayMs: 55, mtu: 128, warn: "" },
  auxTest: { restingV: null, loadV: null, readyV: null, verdict: "--" },
  fwSnapshots: [],
  insulHistory: [],
  chgSessions: []
};

function v54LoadStores() {
  try { v54State.insulHistory = JSON.parse(localStorage.getItem(LS_V54_INSUL_LOG) || "[]"); } catch (_) {}
  try { v54State.fwSnapshots = JSON.parse(localStorage.getItem(LS_V54_FW_LOG) || "[]"); } catch (_) {}
  try { v54State.chgSessions = JSON.parse(localStorage.getItem(LS_V54_CHG_LOG) || "[]"); } catch (_) {}
  try {
    const mh = JSON.parse(localStorage.getItem(LS_V54_MINHIST) || "null");
    if (mh && typeof mh === "object") Object.assign(v54State.rolling60m, mh);
  } catch (_) {}
}

// #6 Record 1-hour rolling min/max samples (max 60 minute buckets)
function v54RecordRollingSample(snap) {
  if (!snap) return;
  const minKey = Math.floor(Date.now() / 60000);
  const push = (arr, val) => {
    if (val == null || !Number.isFinite(Number(val))) return;
    const n = Number(val);
    const last = arr[arr.length - 1];
    if (last && last.m === minKey) {
      last.min = Math.min(last.min, n);
      last.max = Math.max(last.max, n);
      last.v = n;
    } else {
      arr.push({ m: minKey, min: n, max: n, v: n });
      if (arr.length > 60) arr.shift();
    }
  };
  const vm = typeof buildValMapFromSnap === "function" ? buildValMapFromSnap(snap) : new Map();
  const soc = snap.socPct ?? vm.get("DISPLAY_SOC") ?? null;
  const pv = snap.packV ?? null;
  const kw = snap.powerKw ?? null;
  const tc = snap.maxTempC ?? null;
  const dv = snap.cellSpreadMv ?? null;
  push(v54State.rolling60m.soc, soc);
  push(v54State.rolling60m.packV, pv);
  push(v54State.rolling60m.kw, kw);
  push(v54State.rolling60m.auxV, state.atrv);
  push(v54State.rolling60m.tempC, tc);
  push(v54State.rolling60m.dv, dv);

  // #10 Track charging curve points when charging (negative kW or plugged)
  if (kw != null && kw < -0.8 && soc != null) {
    const cap = getActiveModel().maxDcKw || 50;
    const estLimit = soc < 55 ? cap : soc < 80 ? cap * 0.72 : soc < 90 ? cap * 0.42 : cap * 0.2;
    const lastC = v54State.activeCurve[v54State.activeCurve.length - 1];
    if (!lastC || Math.abs(lastC.soc - soc) >= 1 || Math.abs(lastC.kw - Math.abs(kw)) >= 0.8) {
      v54State.activeCurve.push({ soc: Number(soc.toFixed(1)), kw: Number(Math.abs(kw).toFixed(1)), limitKw: Number(estLimit.toFixed(1)), tempC: tc ?? 30, ts: Date.now() });
      if (v54State.activeCurve.length > 180) v54State.activeCurve.shift();
    }
  }
  try { localStorage.setItem(LS_V54_MINHIST, JSON.stringify(v54State.rolling60m)); } catch (_) {}
}

// #4 Post-Scan Delta vs Last Scan
function v54ComputeScanDelta(snap) {
  if (!snap) return null;
  let prev = null;
  try { prev = JSON.parse(localStorage.getItem(LS_V54_LAST_SCAN) || "null"); } catch (_) {}
  const cur = {
    ts: Date.now(),
    soh: snap.sohPct ?? null,
    soc: snap.socPct ?? null,
    dv: snap.cellSpreadMv ?? null,
    auxV: state.atrv ?? null,
    insulK: snap.insulationKOhm ?? null,
    actDtcs: (state.scannedDtcs || []).filter(d => !d.isEmpty && (d.st & 0x05)).length
  };
  try { localStorage.setItem(LS_V54_LAST_SCAN, JSON.stringify(cur)); } catch (_) {}
  if (cur.insulK != null && Number.isFinite(cur.insulK)) {
    v54State.insulHistory.push({ ts: cur.ts, kOhm: cur.insulK });
    if (v54State.insulHistory.length > 60) v54State.insulHistory.shift();
    try { localStorage.setItem(LS_V54_INSUL_LOG, JSON.stringify(v54State.insulHistory)); } catch (_) {}
  }
  if (!prev) return { first: true, cur };
  const diff = (a, b) => (a != null && b != null) ? Number((a - b).toFixed(2)) : null;
  return {
    first: false,
    cur,
    prev,
    dSoh: diff(cur.soh, prev.soh),
    dDv: diff(cur.dv, prev.dv),
    dAux: diff(cur.auxV, prev.auxV),
    dInsul: diff(cur.insulK, prev.insulK),
    dDtc: cur.actDtcs - (prev.actDtcs || 0)
  };
}

// #3 Fair Health Score: Incomplete ≠ Failed (never penalizes unpolled/sleeping checks)
function computeFairHealthScore(opts) {
  const o = opts || {};
  const checks = [];
  const add = (label, val, status, weight, detail) => checks.push({ label, val, status, weight, detail });

  if (o.soh != null) {
    const st = o.soh >= 90 ? "pass" : o.soh >= 80 ? "warn" : "fail";
    add("Battery SoH", `${o.soh.toFixed(1)}%`, st, 35, o.soh >= 70 ? "Above 70% warranty floor" : "Below 70% floor");
  } else add("Battery SoH", "Not read", "incomplete", 35, "Incomplete — not penalized");

  if (o.insulK != null) {
    const st = o.insulK >= 1000 ? "pass" : o.insulK >= 500 ? "warn" : "fail";
    add("HV Insulation", `${Math.round(o.insulK)} kΩ`, st, 25, st === "pass" ? "Healthy isolation" : "Check PTC/AC drain");
  } else add("HV Insulation", "Not read", "incomplete", 25, "Incomplete — not penalized");

  if (o.auxV != null) {
    const st = o.auxV >= 12.5 ? "pass" : o.auxV >= 12.35 ? "warn" : "fail";
    add("12V Aux Battery", `${o.auxV.toFixed(2)} V`, st, 20, st === "pass" ? "Healthy" : "Check resting/DC-DC");
  } else add("12V Aux Battery", "Not read", "incomplete", 20, "Incomplete — not penalized");

  if (o.activeDtcs != null) {
    const st = o.activeDtcs === 0 ? "pass" : o.activeDtcs <= 1 ? "warn" : "fail";
    add("Active Faults (DTC)", String(o.activeDtcs), st, 20, o.activeDtcs === 0 ? "Zero active faults" : "Inspect DTC tab");
  } else add("Active Faults (DTC)", "Not scanned", "incomplete", 20, "Incomplete — not penalized");

  // Cell balance without timing context is INFORMATIONAL ONLY (never lowers grade!)
  if (o.dv != null) {
    add("Cell Spread ΔV (Info)", `${Math.round(o.dv)} mV`, "info", 0, o.hasTimingContext ? "Timed load/rest sample" : "Informational only (no timing context)");
  }

  let totalW = 0, earned = 0, inc = 0;
  for (const c of checks) {
    if (c.status === "incomplete") { inc++; continue; }
    if (c.weight === 0) continue;
    totalW += c.weight;
    earned += c.status === "pass" ? c.weight : c.status === "warn" ? c.weight * 0.65 : c.weight * 0.2;
  }
  const score = totalW > 0 ? Math.round((earned / totalW) * 100) : null;
  const grade = score == null ? "Incomplete" : score >= 92 ? "A+" : score >= 84 ? "A" : score >= 74 ? "B" : score >= 60 ? "C" : "D";
  return { score, grade, checks, incompleteCount: inc };
}

// #1 Cross-ECU 12V Voltage Check
async function runCrossEcu12vCheck() {
  const ecus = ["BMS", "VECU", "BCM", "DCDC", "MCU", "OBC"];
  const rows = [];
  if (!transport) {
    // Demo/simulated realistic multi-ECU readout
    const base = state.atrv != null ? state.atrv : 13.78;
    const offsets = { BMS: 0.0, VECU: -0.04, BCM: -0.09, DCDC: 0.05, MCU: -0.06, OBC: -0.02 };
    for (const e of ecus) {
      const v = Number((base + (offsets[e] || 0)).toFixed(2));
      rows.push({ ecu: e, v, status: v >= 12.45 ? "ok" : v >= 12.2 ? "warn" : "bad", source: "demo" });
    }
  } else {
    if (state.busy || state.mon?.running) { showToast("Stop live monitor before running Cross-ECU 12V check."); return; }
    state.busy = true; updateUiLocks();
    try {
      const refV = await readAtrv();
      for (const e of ecus) {
        const ok = await selectAndPingEcu(e, false);
        if (!ok) { rows.push({ ecu: e, v: null, status: "warn", source: "sleeping" }); continue; }
        const v = await readAtrv();
        rows.push({ ecu: e, v: v ?? refV, status: (v ?? refV) >= 12.45 ? "ok" : "warn", source: "ATRV" });
      }
    } finally {
      try { await restoreActiveSession(); } catch (_) {}
      state.busy = false; updateUiLocks();
    }
  }
  v54State.lastEcu12v = rows;
  renderV54Ecu12v();
  const vs = rows.map(r => r.v).filter(v => typeof v === "number");
  const spread = vs.length >= 2 ? (Math.max(...vs) - Math.min(...vs)) : 0;
  showToast(spread > 0.35 ? `⚠️ ECU voltage spread ${spread.toFixed(2)} V — check ground/fuse!` : `Cross-ECU 12V spread OK (${spread.toFixed(2)} V)`, 2600);
}

// #2 Smart DTC Clear (reads first, archives Freeze Frames/DTCs, clears ONLY ECUs that reported faults!)
async function runSmartDtcClear() {
  const dirty = [...new Set((state.scannedDtcs || []).filter(d => !d.isEmpty).map(d => d.ecu))];
  if (!dirty.length) { showToast("No fault-bearing ECUs found in last scan — nothing to clear.", 2400); return; }
  if (!state.expertMode) { showToast("Unlock Expert Mode (🔒 Read-Only) first to clear DTCs.", 3000); return; }
  const ok = confirm(`Smart Clear will archive ${state.scannedDtcs.length} record(s) and clear ONLY ${dirty.length} ECU(s) with faults:\n\n${dirty.join(", ")}\n\nProceed?`);
  if (!ok) return;
  try {
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    downloadBlob(JSON.stringify({ archivedBeforeSmartClear: ts, ecus: dirty, dtcs: state.scannedDtcs }, null, 2), `PunchEV_DTC_PreClear_${ts}.json`, "application/json");
  } catch (_) {}
  if (!transport) { showToast(`Demo: Smart Clear would send 14FFFFFF to ${dirty.join(", ")}`, 2600); return; }
  state.busy = true; updateUiLocks();
  let cleared = 0;
  try {
    for (const ecu of dirty) {
      const awake = await selectAndPingEcu(ecu, false);
      if (!awake) continue;
      await transport.send("14FFFFFF", 3000, 5);
      cleared++;
    }
    showToast(`Smart Clear done: ${cleared}/${dirty.length} ECU(s) cleared.`, 2800);
  } catch (e) {
    showToast(`Smart Clear error: ${e.message}`, 3200);
  } finally {
    state.busy = false; updateUiLocks();
  }
}

// #11 Insulation Resistance Trend Analysis (Monsoon / PTC Heater early warning)
function analyzeInsulationTrend() {
  const hist = v54State.insulHistory || [];
  if (hist.length < 2) {
    return { status: "info", msg: "Collect 2+ snapshots with insulation readings to track monsoon/PTC drift." };
  }
  const latest = hist[hist.length - 1].kOhm;
  const first = hist[0].kOhm;
  const pct = first > 0 ? ((latest - first) / first) * 100 : 0;
  if (latest < 500) return { status: "bad", msg: `CRITICAL: ${Math.round(latest)} kΩ (<500 kΩ). Inspect PTC heater / AC drain at Tata EV SC immediately.` };
  if (pct <= -25) return { status: "warn", msg: `DRIFT WARNING: Insulation dropped ${Math.abs(pct).toFixed(0)}% (${Math.round(first)} → ${Math.round(latest)} kΩ). Check AC drain before monsoon!` };
  return { status: "ok", msg: `Stable: ${Math.round(latest)} kΩ (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}% vs baseline).` };
}

// #12 ECU Firmware Diff Tracker (non-PII F187/F188 only — NEVER F190 VIN)
function v54CaptureFirmwareSnapshot(ids) {
  const rec = ids || {
    ts: new Date().toISOString(),
    BMS_SW: "BMS_DEMO_R14",
    VECU_SW: "VECU_DEMO_R22",
    DCDC_SW: "DCDC_DEMO_R05",
    BCM_SW: "BCM_DEMO_R19"
  };
  const prev = v54State.fwSnapshots[v54State.fwSnapshots.length - 1];
  const diffs = [];
  if (prev) {
    for (const [k, v] of Object.entries(rec)) {
      if (k === "ts") continue;
      if (prev[k] && prev[k] !== v) diffs.push(`${k}: ${prev[k]} → ${v}`);
    }
  }
  v54State.fwSnapshots.push(rec);
  if (v54State.fwSnapshots.length > 20) v54State.fwSnapshots.shift();
  try { localStorage.setItem(LS_V54_FW_LOG, JSON.stringify(v54State.fwSnapshots)); } catch (_) {}
  return { rec, diffs };
}

// #14 12V Parasitic Drain & Load Verdict
function computeAux12vVerdict(restingV, loadV, readyV) {
  const r = Number(restingV), l = Number(loadV), d = Number(readyV);
  if (!Number.isFinite(r) || r <= 0) return { tier: "incomplete", text: "Enter resting 12V voltage first." };
  if (Number.isFinite(d) && d > 0 && d < 13.4) return { tier: "bad", text: `DC-DC Weak (${d.toFixed(2)} V in READY, expected 13.8–14.5 V).` };
  if (r < 12.2 || (Number.isFinite(l) && l > 0 && l < 11.4)) return { tier: "bad", text: `WEAK 12V (${r.toFixed(2)} V rest${l ? ` / ${l.toFixed(2)} V load` : ""}) — replace before phantom HV alerts!` };
  if (r < 12.5 || (Number.isFinite(l) && l > 0 && l < 11.9)) return { tier: "warn", text: `MONITOR (${r.toFixed(2)} V rest) — leave car in READY mode 40 min & check 10 mm negative bolt.` };
  return { tier: "ok", text: `GOOD (${r.toFixed(2)} V rest${d ? ` · DC-DC ${d.toFixed(2)} V` : ""}).` };
}

// #15 One-Tap Service Visit PDF Pack (print-optimized HTML window)
function exportServiceVisitPdfPack() {
  const m = getActiveModel();
  const fair = computeFairHealthScore({
    soh: state.currentSnap?.sohPct ?? null,
    insulK: state.currentSnap?.insulationKOhm ?? null,
    auxV: state.atrv ?? null,
    activeDtcs: (state.scannedDtcs || []).filter(d => !d.isEmpty && (d.st & 0x05)).length,
    dv: state.currentSnap?.cellSpreadMv ?? null
  });
  const ins = analyzeInsulationTrend();
  const dtcLines = (state.scannedDtcs || []).filter(d => !d.isEmpty)
    .map(d => `${d.ecu} ${d.base}(${d.ftb}) [0x${d.st.toString(16).toUpperCase().padStart(2, "0")}] — ${d.desc}`);
  const txt = [
    `=== SERVICE VISIT DIAGNOSTIC PACK (NON-OEM) ===`,
    `App: Punch.ev Care Pro v5.4.0 | Date: ${new Date().toISOString()}`,
    `Vehicle: ${state.vehicleNick || m.name} (${m.name}, ${m.capKwh} kWh)`,
    `Fair Health Score: ${fair.score != null ? fair.score + "/100 (" + fair.grade + ")" : "Incomplete"} (${fair.incompleteCount} incomplete not penalized)`,
    `12V Aux: ${state.atrv != null ? state.atrv.toFixed(2) + " V" : "Not read"} | Insulation: ${ins.msg}`,
    ``,
    `--- Cross-ECU 12V Check ---`,
    ...(v54State.lastEcu12v.length ? v54State.lastEcu12v.map(r => `  ${r.ecu}: ${r.v != null ? r.v.toFixed(2) + " V" : "sleeping"}`) : ["  Not run yet"]),
    ``,
    `--- Active / Stored DTCs (${dtcLines.length}) ---`,
    ...(dtcLines.length ? dtcLines.map(x => `  • ${x}`) : ["  None recorded"]),
    ``,
    `--- ECU Software IDs (Non-PII) ---`,
    ...(v54State.fwSnapshots.length ? [JSON.stringify(v54State.fwSnapshots[v54State.fwSnapshots.length - 1])] : ["  None recorded"]),
    ``,
    `Note: Independent non-OEM reference report. Confirm all repairs at an EV-authorized service center.`
  ].join("\n");
  if (isAndroidBridge() && typeof window.AndroidBridge.printHtml === "function") {
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;}pre{white-space:pre-wrap;background:#f8fafc;border:1px solid #cbd5e1;padding:14px;border-radius:10px;font-size:12px;}</style></head><body><h2>Service Visit Diagnostic Pack (Non-OEM)</h2><pre>${esc(txt)}</pre></body></html>`;
    window.AndroidBridge.printHtml("EV Service Visit Pack (Non-OEM)", html);
  } else {
    copyText(txt, "Service Visit Pack copied (print/PDF ready)");
  }
}

// SVG Charging Curve Renderer (#10)
function buildChargingCurveSvg(pts) {
  const data = (pts && pts.length >= 2) ? pts : [
    { soc: 20, kw: 46, limitKw: 50 },
    { soc: 50, kw: 44, limitKw: 47 },
    { soc: 80, kw: 30, limitKw: 33 },
    { soc: 95, kw: 11, limitKw: 14 }
  ];
  const isDemo = !(pts && pts.length >= 2);
  const maxKw = Math.max(10, ...data.map(p => Math.max(p.kw, p.limitKw || 0))) * 1.1;
  const sx = s => 36 + (s / 100) * 388;
  const sy = k => 126 - (k / maxKw) * 104;
  const line = data.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.soc).toFixed(1)},${sy(p.kw).toFixed(1)}`).join(" ");
  const lim = data.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.soc).toFixed(1)},${sy(p.limitKw || p.kw).toFixed(1)}`).join(" ");
  return `<svg class="v54-curve-svg" viewBox="0 0 440 150" role="img" aria-label="Charging curve kW vs SoC">` +
    `<g stroke="rgba(148,163,184,.18)" stroke-width="1">` +
    `<line x1="36" y1="22" x2="424" y2="22"/><line x1="36" y1="74" x2="424" y2="74"/><line x1="36" y1="126" x2="424" y2="126"/></g>` +
    `<path d="${lim}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 4" opacity="0.85"/>` +
    `<path d="${line}" fill="none" stroke="#10b981" stroke-width="3" stroke-linecap="round"/>` +
    data.map(p => `<circle cx="${sx(p.soc).toFixed(1)}" cy="${sy(p.kw).toFixed(1)}" r="3.5" fill="#34d399"/>`).join("") +
    `<text x="40" y="15" font-size="9.5" fill="#94a3b8">${isDemo ? "Sample CCS2 Curve" : "Live Curve"} · Green: kW · Amber: BMS Limit</text>` +
    `<text x="6" y="26" font-size="9.5" fill="#94a3b8">${Math.round(maxKw)}</text><text x="12" y="129" font-size="9.5" fill="#94a3b8">0</text>` +
    `<text x="36" y="143" font-size="9.5" fill="#94a3b8">0%</text><text x="220" y="143" font-size="9.5" fill="#94a3b8">50%</text><text x="406" y="143" font-size="9.5" fill="#94a3b8">100%</text>` +
    `</svg>`;
}

// #6 Build 60-minute min/max sparkline SVG
function buildRolling60mSvg(arr, color = "#38bdf8", unit = "") {
  if (!arr || !arr.length) return `<div style="font-size:11px;color:var(--dim);padding:6px;">No 1-hour samples yet — connect Demo or live adapter.</div>`;
  const mins = arr.map(x => x.min), maxs = arr.map(x => x.max);
  const lo = Math.min(...mins), hi = Math.max(...maxs);
  const span = Math.max(0.5, hi - lo);
  const sx = i => arr.length === 1 ? 120 : 8 + (i / (arr.length - 1)) * 224;
  const sy = v => 46 - ((v - lo) / span) * 36;
  const p = arr.map((x, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)},${sy(x.v).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 240 54" style="width:100%;height:54px;">` +
    `<path d="${p}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<text x="6" y="10" font-size="8.5" fill="#94a3b8">Max ${hi.toFixed(1)}${unit}</text>` +
    `<text x="6" y="52" font-size="8.5" fill="#94a3b8">Min ${lo.toFixed(1)}${unit} · ${arr.length} min</text></svg>`;
}
