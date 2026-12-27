// ==========================================================================
// PHASE 3: READ-ONLY GUIDED CALIBRATION CAPTURE WORKFLOW
// Persists scrubbed before/after charge & live state captures locally under
// localStorage["punchev_calibration_log_v1"]. Zero OBD writes; never touches
// secret/stalling DIDs. Export passes through PunchEvAuditCore scrubber.
// ==========================================================================

const LS_CAL_LOG = "punchev_calibration_log_v1";

const GUIDED_CAL_ENERGY_DIDS = ["BMS:353E", "BMS:353F", "BMS:3567"];
const GUIDED_CAL_STATE_DIDS = [
  "BMS:340E", "BMS:347B", "BMS:347C", "BMS:3527", "VECU:3489", "VECU:3563",
  "BMS:3540", "VECU:342B", "VECU:3468", "VECU:3470", "VECU:3471",
  "VECU:350A", "VECU:7002", "MCU:0511", "VECU:34AD", "VECU:34FD", "VECU:34FF",
  "VECU:3431", "VECU:3432", "BMS:3400"
];
const GUIDED_CAL_ALL_DIDS = new Set([...GUIDED_CAL_ENERGY_DIDS, ...GUIDED_CAL_STATE_DIDS]);

const calCaptureState = {
  entries: []
};

function loadCalCaptureLog() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_CAL_LOG) || "null");
    if (raw && raw.format === "punchev_calibration_log_v1" && Array.isArray(raw.entries)) {
      calCaptureState.entries = raw.entries.slice(-40);
    } else if (Array.isArray(raw)) {
      calCaptureState.entries = raw.slice(-40);
    }
  } catch (_) {}
}

function saveCalCaptureLog() {
  try {
    localStorage.setItem(LS_CAL_LOG, JSON.stringify({
      format: "punchev_calibration_log_v1",
      updatedAt: new Date().toISOString(),
      entries: calCaptureState.entries.slice(-40)
    }));
  } catch (_) {}
}

function extractCalReadings(snap) {
  const core = (typeof globalThis !== "undefined" && globalThis.PunchEvAuditCore) ? globalThis.PunchEvAuditCore : null;
  const src = snap || state.currentSnap;
  const rows = Array.isArray(src?.values) ? src.values : [];
  const readings = {};
  for (const r of rows) {
    if (!r || !Number.isFinite(r.val)) continue;
    const s = typeof sensorMapEntry === "function" ? sensorMapEntry(r.id) : SENSORS[r.id];
    if (!s) continue;
    const ecu = s[4], did = s[5];
    const key = `${ecu}:${did}`;
    if (!GUIDED_CAL_ALL_DIDS.has(key)) continue;
    if (core && core.SECRET_DIDS.has(did)) continue;
    const hex = String(r.hex || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
    const rawDec = hex ? parseInt(hex, 16) : null;
    readings[key] = {
      key,
      sensorId: s[0],
      eq: typeof getEffectiveEquation === "function" ? getEffectiveEquation(s) : s[6],
      val: Number(r.val),
      hex,
      rawDec: Number.isFinite(rawDec) ? rawDec : null,
      unit: s[9] || ""
    };
  }
  return readings;
}

function captureCalibrationSnapshot(phase, opts = {}) {
  const readings = extractCalReadings(opts.snap || state.currentSnap);
  const count = Object.keys(readings).length;
  if (!count) {
    if (!opts.quiet && typeof showToast === "function") {
      showToast("No watchlist DIDs in current scan — run a scan or Demo Car first.", 2600);
    }
    return null;
  }
  const active = typeof getActiveModel === "function" ? getActiveModel() : { id: "punch_ev_lr", capKwh: 35, packVNom: 330, calibrationStatus: "verified" };
  const meteredKwh = Number($("calMeteredKwh")?.value ?? opts.meteredKwh);
  const odoKm = Number($("calOdoKm")?.value ?? opts.odoKm);
  const ambientC = Number($("calAmbientC")?.value ?? opts.ambientC);
  const rawNote = String($("calNoteIn")?.value ?? opts.note ?? "").slice(0, 240);
  const core = (typeof globalThis !== "undefined" && globalThis.PunchEvAuditCore) ? globalThis.PunchEvAuditCore : null;
  const note = core ? core.scrubDiagnosticText(rawNote).text : rawNote;

  const entry = {
    id: `cal_${Date.now()}_${calCaptureState.entries.length + 1}`,
    ts: new Date().toISOString(),
    phase: ["before_charge", "after_charge", "live_state"].includes(phase) ? phase : "live_state",
    modelId: active.id,
    capKwh: active.capKwh,
    packVNom: active.packVNom,
    calibrationStatus: active.calibrationStatus || (active.verified ? "verified" : "provisional"),
    meteredKwh: Number.isFinite(meteredKwh) && meteredKwh > 0 ? meteredKwh : null,
    odoKm: Number.isFinite(odoKm) && odoKm >= 0 ? odoKm : null,
    ambientC: Number.isFinite(ambientC) ? ambientC : null,
    note,
    readings
  };
  calCaptureState.entries.push(entry);
  if (calCaptureState.entries.length > 40) calCaptureState.entries = calCaptureState.entries.slice(-40);
  saveCalCaptureLog();
  renderGuidedCalCard();
  if (!opts.quiet && typeof showToast === "function") {
    showToast(`Saved ${entry.phase.replace("_", " ")} capture (${count} DID(s)).`, 2200);
  }
  return entry;
}
window.captureCalibrationSnapshot = captureCalibrationSnapshot;

function computeCalibrationAnalysis(entries) {
  const list = Array.isArray(entries) ? entries : calCaptureState.entries;
  const before = [...list].reverse().find((e) => e.phase === "before_charge") || null;
  const after = [...list].reverse().find((e) => e.phase === "after_charge") || null;
  const latest = list[list.length - 1] || null;
  const packVNom = Number(after?.packVNom || before?.packVNom || latest?.packVNom || 330);
  const meteredKwh = Number(after?.meteredKwh || before?.meteredKwh || 0);
  const energyDeltas = [];

  if (before && after && after.ts >= before.ts) {
    for (const k of GUIDED_CAL_ENERGY_DIDS) {
      const b = before.readings?.[k];
      const a = after.readings?.[k];
      if (!b || !a || !Number.isFinite(b.val) || !Number.isFinite(a.val)) continue;
      const delta = a.val - b.val;
      let hypothesis = "Need positive delta during charge";
      if (delta > 0 && meteredKwh > 0) {
        const impliedIf01Kwh = delta * 0.1;
        const impliedIfAh = (delta * packVNom) / 1000;
        const err01 = Math.abs(impliedIf01Kwh - meteredKwh) / meteredKwh;
        const errAh = Math.abs(impliedIfAh - meteredKwh) / meteredKwh;
        hypothesis = err01 < errAh
          ? `Closer to 0.1 kWh/count (~${impliedIf01Kwh.toFixed(1)} kWh vs ${meteredKwh} kWh)`
          : `Closer to 1 Ah/count (~${impliedIfAh.toFixed(1)} kWh @ ${packVNom} V vs ${meteredKwh} kWh)`;
      } else if (delta > 0) {
        hypothesis = `Δ=${delta} (enter metered kWh to compare 0.1 kWh vs Ah)`;
      } else if (delta === 0) {
        hypothesis = "No change (check whether counter is discharge-only or regen-netted)";
      }
      energyDeltas.push({ key: k, beforeVal: b.val, afterVal: a.val, delta, beforeHex: b.hex, afterHex: a.hex, hypothesis });
    }
  }

  const pinHeatChecks = [];
  if (latest) {
    const amb = latest.ambientC;
    for (const k of ["VECU:3470", "VECU:3471"]) {
      const r = latest.readings?.[k];
      if (!r || !r.hex) continue;
      const raw = parseInt(r.hex.slice(0, 2), 16);
      const a40 = raw - 40;
      const a60 = raw - 60;
      const hint = Number.isFinite(amb)
        ? (Math.abs(a60 - amb) < Math.abs(a40 - amb) ? `Closer to A-60 (${a60}°C vs ${amb}°C)` : `Closer to A-40 (${a40}°C vs ${amb}°C)`)
        : `A-40=${a40}°C · A-60=${a60}°C`;
      pinHeatChecks.push({ key: k, hex: r.hex, a40, a60, hint });
    }
  }

  const crashPair = latest ? {
    bms3527: latest.readings?.["BMS:3527"]?.val ?? null,
    vecu3489: latest.readings?.["VECU:3489"]?.val ?? null,
    vecu3563: latest.readings?.["VECU:3563"]?.val ?? null
  } : null;

  const busbarCheck = latest ? {
    vecu34ad: latest.readings?.["VECU:34AD"] || null,
    bms3400: latest.readings?.["BMS:3400"] || null
  } : null;

  return { before, after, latest, energyDeltas, pinHeatChecks, crashPair, busbarCheck };
}
window.computeCalibrationAnalysis = computeCalibrationAnalysis;

function buildScrubbedCalibrationExport() {
  const core = (typeof globalThis !== "undefined" && globalThis.PunchEvAuditCore) ? globalThis.PunchEvAuditCore : null;
  const payload = {
    format: "punchev_calibration_log_v1",
    appVersion: "6.1.0",
    exportedAt: new Date().toISOString(),
    readOnly: true,
    targetDids: { energyCounters: GUIDED_CAL_ENERGY_DIDS, statePolarityOffsets: GUIDED_CAL_STATE_DIDS },
    analysis: computeCalibrationAnalysis(calCaptureState.entries),
    entries: calCaptureState.entries
  };
  const json = JSON.stringify(payload, null, 2);
  return core ? core.scrubDiagnosticText(json).text : json;
}
window.buildScrubbedCalibrationExport = buildScrubbedCalibrationExport;

function renderGuidedCalCard() {
  const sum = $("calLogSummary");
  const out = $("calLogAnalysis");
  if (!sum || !out) return;
  const n = calCaptureState.entries.length;
  sum.textContent = `${n} capture(s) saved locally (punchev_calibration_log_v1)`;
  if (!n) {
    out.innerHTML = `<div style="font-size:11.6px;color:var(--dim);">Capture a <strong>Before Charge</strong> snapshot, charge on a metered AC wallbox, enter kWh, and capture <strong>After Charge</strong> to test <code>BMS:353E/353F/3567</code> (0.1 kWh vs Ah), <code>VECU:3470/3471</code> (A-40 vs A-60), <code>BMS:3527</code> crash polarity, <code>VECU:34AD</code> contactor state, and <code>VECU:34FD/34FF</code> vs <code>3431/3432</code>.</div>`;
    return;
  }
  const a = computeCalibrationAnalysis(calCaptureState.entries);
  const parts = [];
  if (a.energyDeltas.length) {
    parts.push(
      `<div style="font-weight:700;font-size:11.5px;margin-top:6px;">Energy / Ah Charge Deltas</div>` +
      a.energyDeltas.map((d) => `<div class="cap-issue-row info"><strong>${esc(d.key)}</strong>: ${esc(d.beforeVal)} (<code>0x${esc(d.beforeHex)}</code>) → ${esc(d.afterVal)} (<code>0x${esc(d.afterHex)}</code>) · Δ ${esc(d.delta)}<div style="font-size:10.5px;color:var(--dim);">${esc(d.hypothesis)}</div></div>`).join("")
    );
  }
  if (a.pinHeatChecks.length) {
    parts.push(
      `<div style="font-weight:700;font-size:11.5px;margin-top:6px;">DC Pin Temp Offset Check (A-40 vs A-60)</div>` +
      a.pinHeatChecks.map((p) => `<div class="cap-issue-row info"><strong>${esc(p.key)}</strong> <code>0x${esc(p.hex)}</code> · ${esc(p.hint)}</div>`).join("")
    );
  }
  if (a.crashPair && (a.crashPair.bms3527 !== null || a.crashPair.vecu3489 !== null || a.crashPair.vecu3563 !== null)) {
    parts.push(`<div class="cap-issue-row info"><strong>Crash Flag Pair</strong>: BMS:3527=${esc(a.crashPair.bms3527)} · VECU:3489=${esc(a.crashPair.vecu3489)} · VECU:3563=${esc(a.crashPair.vecu3563)}</div>`);
  }
  if (a.busbarCheck && a.busbarCheck.vecu34ad) {
    const vBus = a.busbarCheck.vecu34ad;
    const vPack = a.busbarCheck.bms3400;
    const openNote = vBus.hex === "00" && vBus.val === 0 ? " (Contactor Open — safe 0 V)" : "";
    parts.push(`<div class="cap-issue-row info"><strong>HV Busbar Guard</strong>: VECU:34AD=${esc(vBus.val)} V (<code>0x${esc(vBus.hex)}</code>)${openNote}${vPack ? ` vs BMS:3400=${esc(vPack.val)} V` : ""}</div>`);
  }
  if (a.latest?.readings?.["BMS:340E"]) {
    const r = a.latest.readings["BMS:340E"];
    parts.push(`<div class="cap-issue-row info"><strong>BMS:340E Mode</strong>: ${esc(r.val)} (<code>0x${esc(r.hex)}</code>)${r.val === 10 ? " · READY (0x0A observed)" : ""}</div>`);
  }
  out.innerHTML = parts.join("") || `<div style="font-size:11.5px;color:var(--dim);">Captured ${n} snapshot(s). Capture both Before &amp; After Charge for automatic deltas.</div>`;
}

function injectGuidedCalCard() {
  const tech = $("tabTech");
  if (!tech || $("guidedCalCard")) return;
  const card = document.createElement("div");
  card.className = "card";
  card.id = "guidedCalCard";
  card.innerHTML = `
    <div class="chead">
      <h2 class="ctitle">🧪 Guided Calibration Capture (Read-Only)</h2>
      <span id="calLogSummary" class="pill info">0 captures</span>
    </div>
    <div style="font-size:11.5px;color:var(--dim);margin-bottom:8px;">
      Captures unconfirmed Watchlist DIDs (<code>353E/353F/3567</code>, <code>340E</code>, <code>347B/347C</code>, <code>3527</code>, <code>3540</code>, <code>342B</code>, <code>3468</code>, <code>3470/3471</code>, <code>350A</code>, <code>7002</code>, <code>0511</code>, <code>34AD</code>, <code>34FD/34FF</code>) for offline equation verification. Never writes to the car.
    </div>
    <div class="btn-row" style="margin-bottom:6px;">
      <input id="calMeteredKwh" type="number" step="0.1" min="0" placeholder="Metered kWh (AC charge)" style="flex:1;min-width:130px;" />
      <input id="calOdoKm" type="number" step="1" min="0" placeholder="Odometer (km)" style="flex:1;min-width:120px;" />
      <input id="calAmbientC" type="number" step="0.5" placeholder="Ambient (°C)" style="flex:1;min-width:110px;" />
    </div>
    <div class="btn-row" style="margin-bottom:8px;">
      <input id="calNoteIn" type="text" placeholder="State note (e.g. cold soak, brake pump cycle, 3.3 kW charge)" style="flex:1;min-width:200px;" />
    </div>
    <div class="btn-row" style="margin-bottom:8px;">
      <button id="btnCalBefore" type="button" class="btn sm primary">Save Before-Charge</button>
      <button id="btnCalAfter" type="button" class="btn sm ok">Save After-Charge</button>
      <button id="btnCalLive" type="button" class="btn sm">Capture Live State</button>
      <button id="btnCalExport" type="button" class="btn sm">Export Scrubbed JSON</button>
      <button id="btnCalClear" type="button" class="btn xs err">Clear Log</button>
    </div>
    <div id="calLogAnalysis"></div>
  `;
  const anchor = $("capAuditCard");
  if (anchor && anchor.parentNode === tech) {
    tech.insertBefore(card, anchor.nextSibling);
  } else {
    tech.appendChild(card);
  }

  $("btnCalBefore")?.addEventListener("click", () => captureCalibrationSnapshot("before_charge"));
  $("btnCalAfter")?.addEventListener("click", () => captureCalibrationSnapshot("after_charge"));
  $("btnCalLive")?.addEventListener("click", () => captureCalibrationSnapshot("live_state"));
  $("btnCalExport")?.addEventListener("click", () => {
    const out = buildScrubbedCalibrationExport();
    const fname = `punchev_calibration_log_v1_${new Date().toISOString().slice(0, 10)}.json`;
    let saved = false;
    try {
      if (typeof isAndroidNative === "function" && isAndroidNative() && typeof window.AndroidBridge?.saveFile === "function") {
        saved = window.AndroidBridge.saveFile(fname, "application/json", out);
      }
    } catch (_) {}
    if (!saved && typeof copyTextSafe === "function") copyTextSafe(out);
    if (typeof showToast === "function") showToast(saved ? `Saved ${fname} to Downloads/PunchEV.` : "Scrubbed calibration JSON copied to clipboard.", 2800);
  });
  $("btnCalClear")?.addEventListener("click", () => {
    if (typeof confirm === "function" && !confirm("Clear all saved local calibration captures?")) return;
    calCaptureState.entries = [];
    try { localStorage.removeItem(LS_CAL_LOG); } catch (_) {}
    renderGuidedCalCard();
    if (typeof showToast === "function") showToast("Calibration log cleared.", 1800);
  });
}

function initGuidedCalWorkflow() {
  loadCalCaptureLog();
  injectGuidedCalCard();
  renderGuidedCalCard();
}

if (typeof eraseAllLocalData === "function" && !eraseAllLocalData._calWrapped) {
  const _origEraseCal = eraseAllLocalData;
  eraseAllLocalData = function (...args) {
    calCaptureState.entries = [];
    try { localStorage.removeItem(LS_CAL_LOG); } catch (_) {}
    const out = _origEraseCal.apply(this, args);
    renderGuidedCalCard();
    return out;
  };
  eraseAllLocalData._calWrapped = true;
}

if (typeof init === "function" && !init._calWrapped) {
  const _origInitCal = init;
  init = function (...args) {
    const out = _origInitCal.apply(this, args);
    try { initGuidedCalWorkflow(); } catch (_) {}
    return out;
  };
  init._calWrapped = true;
}
