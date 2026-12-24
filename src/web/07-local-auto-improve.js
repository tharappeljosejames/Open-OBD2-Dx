// =========================================================================
// v6.0.0 (Offline): LOCAL AUTO-IMPROVE, FORMULA SOLVER, TREND REGRESSION &
// OFFLINE AI REVIEW PROMPT HANDOFF (NON-DESTRUCTIVE OVERLAYS + 1-TAP UNDO)
// =========================================================================
function saveAutoStores() {
  try { localStorage.setItem(LS_AUTO_CFG, JSON.stringify({ autoApply: !!state.autoImprove.autoApply, minConf: state.autoImprove.minConf || 92 })); } catch(_) {}
  try { localStorage.setItem(LS_AUTO_SAMPLES, JSON.stringify(state.autoImprove.samples || {})); } catch(_) {}
  try { localStorage.setItem(LS_AUTO_LOG, JSON.stringify((state.autoImprove.log || []).slice(0, 50))); } catch(_) {}
}

const CLEAN_CONSTANTS = [
  0.001, 0.002, 0.005, 0.01, 0.01953125, 0.02, 0.025, 0.04, 0.05,
  0.1, 0.1125, 0.125, 0.2, 0.25, 0.5, 1, 2, 4, 5, 10, 100, 1000,
  -0.01, -0.1, -0.5, -1, -2, -10, -20, -40, -50, -60, -80, -100,
  -120, -128, -200, -320, -400, -510, -600, -1000, -32768, -17000
];

function snapCleanNumber(v, relTol = 0.005) {
  if (!Number.isFinite(v)) return 0;
  if (Math.abs(v) < 1e-6) return 0;
  for (const c of CLEAN_CONSTANTS) {
    const scale = Math.max(Math.abs(c), 1e-6);
    if (Math.abs(v - c) / scale <= relTol) return c;
  }
  const nearInt = Math.round(v);
  if (Math.abs(v - nearInt) <= Math.max(0.01, Math.abs(nearInt) * 0.002)) return nearInt;
  const r2 = Math.round(v * 100) / 100;
  if (Math.abs(v - r2) <= Math.max(0.001, Math.abs(v) * 0.003)) return r2;
  return Number(v.toPrecision(4));
}

function fmtExprOffset(expr, b) {
  const nb = Number(b) || 0;
  if (Math.abs(nb) < 1e-6) return expr;
  return nb > 0 ? `${expr}+${nb}` : `${expr}-${Math.abs(nb)}`;
}

function fmtExprScale(expr, m) {
  const nm = Number(m);
  if (!Number.isFinite(nm) || Math.abs(nm - 1) < 1e-6) return expr;
  if (Math.abs(nm - 0.1) < 1e-6) return `${expr}/10`;
  if (Math.abs(nm - 0.01) < 1e-6) return `${expr}/100`;
  if (Math.abs(nm - 0.001) < 1e-6) return `${expr}/1000`;
  if (Math.abs(nm - 0.5) < 1e-6) return `${expr}/2`;
  if (Math.abs(nm - -1) < 1e-6) return `-(${expr})`;
  return `${expr}*${nm}`;
}

function fitLinearOLS(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (!n) return { m: 1, b: 0, rmse: Infinity, maxErr: Infinity, r2: 0 };
  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
  const mx = sx / n, my = sy / n;
  let num = 0, den = 0, sst = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    num += dx * dy; den += dx * dx; sst += dy * dy;
  }
  const m = den > 1e-9 ? num / den : 0;
  const b = my - m * mx;
  let sse = 0, maxErr = 0;
  for (let i = 0; i < n; i++) {
    const err = Math.abs((m * xs[i] + b) - ys[i]);
    sse += err * err;
    if (err > maxErr) maxErr = err;
  }
  const rmse = Math.sqrt(sse / n);
  const r2 = sst > 1e-9 ? Math.max(0, 1 - (sse / sst)) : (rmse < 1e-3 ? 1 : 0);
  return { m, b, rmse, maxErr, r2 };
}

function scoreFormulaCandidate(expr, samplePairs, currentRmse, label, isSimpleAdjust) {
  const ys = samplePairs.map(s => s.actual);
  const n = samplePairs.length;
  let sse = 0, maxErr = 0, sst = 0;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const preds = [];
  for (const sp of samplePairs) {
    let val;
    try {
      val = evalEquationSafe(expr, sp.bytes);
    } catch (_) {
      return null;
    }
    if (!Number.isFinite(val)) return null;
    preds.push(val);
    const err = Math.abs(val - sp.actual);
    sse += err * err;
    if (err > maxErr) maxErr = err;
    sst += (sp.actual - my) ** 2;
  }
  const rmse = Math.sqrt(sse / n);
  const r2 = sst > 1e-9 ? Math.max(0, 1 - (sse / sst)) : (rmse <= 0.05 ? 1 : 0);
  const span = Math.max(1, Math.max(...ys) - Math.min(...ys), Math.abs(my) * 0.1);
  const relErr = rmse / span;

  // Conservative confidence scoring: >=3 points needed to exceed 86% (Auto-Apply floor is 92%)
  let conf = 0;
  if (n >= 3) {
    conf = Math.round(Math.max(0, Math.min(99, (r2 * 70) + (Math.max(0, 1 - relErr * 15) * 29))));
    if (currentRmse > 0 && rmse > currentRmse * 0.6) conf = Math.min(conf, 75);
  } else if (n === 2) {
    conf = Math.round(Math.max(0, Math.min(86, 86 - relErr * 120)));
  } else {
    conf = Math.round(Math.max(0, Math.min(72, 72 - relErr * 150)));
  }
  if (isSimpleAdjust) conf = Math.min(99, conf + (n >= 3 && maxErr < span * 0.01 ? 1 : 0));
  return {
    eq: expr,
    family: label,
    isSimpleAdjust: !!isSimpleAdjust,
    rmse: +rmse.toFixed(4),
    maxErr: +maxErr.toFixed(4),
    r2: +r2.toFixed(4),
    confidence: conf,
    sampleCount: n,
    preds
  };
}

function solveFormulaFromSamples(sensor, rawSamples) {
  if (!sensor || !Array.isArray(sensor)) return { ok: false, error: "Invalid sensor" };
  const [id, , plainTitle, , ecu, did, origEq, vmin, vmax, unit] = sensor;
  if (CAL_PRIVACY_EXCLUDE_DIDS.has(String(did || "").toUpperCase())) {
    return { ok: false, error: `DID ${did} is permanently excluded for security/privacy.` };
  }
  const cleanSamples = [];
  for (const sp of (rawSamples || [])) {
    const bytes = hexToBytes(sp?.hex);
    const actual = Number(sp?.actual);
    if (!bytes.length || !Number.isFinite(actual)) continue;
    cleanSamples.push({ hex: bytes.map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(""), bytes, actual });
  }
  if (!cleanSamples.length) return { ok: false, error: "Add at least 1 valid (Raw Hex, Actual Value) sample." };

  const curEq = getEffectiveEquation(sensor);
  const oldEval = scoreFormulaCandidate(curEq, cleanSamples, Infinity, "Current", false);
  const oldRmse = oldEval ? oldEval.rmse : Infinity;
  const minBytes = Math.min(...cleanSamples.map(s => s.bytes.length));
  const ys = cleanSamples.map(s => s.actual);
  const span = Math.max(1, Math.max(...ys) - Math.min(...ys), Math.abs(ys.reduce((a, b) => a + b, 0) / ys.length) * 0.05);
  const tol = Math.max(0.5, span * 0.02);

  const seen = new Set();
  const candidates = [];
  const tryCand = (eq, label, simple) => {
    const expr = String(eq || "").trim();
    if (!expr || expr === curEq || seen.has(expr)) return;
    seen.add(expr);
    const c = scoreFormulaCandidate(expr, cleanSamples, oldRmse, label, simple);
    if (!c) return;
    // Physical range sanity guard (allow modest slack for sensors with tight catalog bounds)
    if (Number.isFinite(vmin) && Number.isFinite(vmax) && vmax > vmin) {
      const rangePad = Math.max(20, (vmax - vmin) * 0.5);
      if (c.preds.some(v => v < vmin - rangePad || v > vmax + rangePad)) return;
    }
    candidates.push(c);
  };

  // A. Adjustments to the existing equation (classic 10x/0.1x/100x/offset bugs)
  const ratios = [0.001, 0.01, 0.1, 0.2, 0.25, 0.5, 2, 4, 5, 10, 100, 1000, -1];
  for (const k of ratios) {
    tryCand(fmtExprScale(`(${curEq})`, k), `Scale current ×${k}`, true);
  }
  if (oldEval && oldEval.preds.length === cleanSamples.length) {
    const diffs = cleanSamples.map((sp, i) => sp.actual - oldEval.preds[i]).sort((a, b) => a - b);
    const medDiff = snapCleanNumber(diffs[Math.floor(diffs.length / 2)]);
    if (Math.abs(medDiff) > 1e-4) {
      tryCand(fmtExprOffset(`(${curEq})`, medDiff), `Offset current ${medDiff >= 0 ? "+" : ""}${medDiff}`, true);
    }
  }

  // B. Raw byte-width decoders
  const decoders = [
    { name: "Byte A", expr: "A", need: 1, fn: b => b[0] },
    { name: "Signed A", expr: "if(A>127;A-256;A)", need: 1, fn: b => (b[0] > 127 ? b[0] - 256 : b[0]) }
  ];
  if (minBytes >= 2) {
    decoders.push({ name: "U16 BE", expr: "(A*256+B)", need: 2, fn: b => b[0] * 256 + b[1] });
    decoders.push({ name: "S16 BE", expr: "ShortSigned(A,B)", need: 2, fn: b => { const v = b[0] * 256 + b[1]; return v >= 32768 ? v - 65536 : v; } });
    decoders.push({ name: "U16 LE", expr: "(B*256+A)", need: 2, fn: b => b[1] * 256 + b[0] });
    decoders.push({ name: "Byte B", expr: "B", need: 2, fn: b => b[1] });
  }
  if (minBytes >= 3) {
    decoders.push({ name: "U24 BE", expr: "(A*65536+B*256+C)", need: 3, fn: b => b[0] * 65536 + b[1] * 256 + b[2] });
  }
  if (minBytes >= 4) {
    decoders.push({ name: "U32 BE", expr: "(A*16777216+B*65536+C*256+D)", need: 4, fn: b => b[0] * 16777216 + b[1] * 65536 + b[2] * 256 + b[3] });
  }

  const commonDivs = [1, 2, 4, 5, 10, 100, 1000];
  const commonOffs = [0, -40, -50, -100, -120, -128, -200, -320, -510, -600, -1000, -17000];
  for (const d of decoders) {
    if (minBytes < d.need) continue;
    const xs = cleanSamples.map(sp => d.fn(sp.bytes));
    // Pure scale & classic offset fits
    for (const div of commonDivs) {
      const scaled = div === 1 ? d.expr : `${d.expr}/${div}`;
      tryCand(scaled, `${d.name} /${div}`, div !== 1);
      for (const off of commonOffs) {
        if (off === 0) continue;
        tryCand(fmtExprOffset(scaled, off), `${d.name} /${div} ${off}`, true);
      }
    }
    // Single-point exact offset or ratio
    const diffs = xs.map((x, i) => ys[i] - x).sort((a, b) => a - b);
    const medOff = snapCleanNumber(diffs[Math.floor(diffs.length / 2)]);
    tryCand(fmtExprOffset(d.expr, medOff), `${d.name} + offset`, true);
    if (xs[0] !== 0) {
      const rat = snapCleanNumber(ys[0] / xs[0]);
      if (rat > 0 && rat <= 1000) tryCand(fmtExprScale(d.expr, rat), `${d.name} ×${rat}`, true);
    }
    // Full OLS affine regression when >= 2 distinct raw values
    if (new Set(xs).size >= 2) {
      const fit = fitLinearOLS(xs, ys);
      const sm = snapCleanNumber(fit.m, 0.008);
      const sb = snapCleanNumber(fit.b, 0.008);
      if (Number.isFinite(sm) && Math.abs(sm) > 1e-6 && Number.isFinite(sb)) {
        tryCand(fmtExprOffset(fmtExprScale(d.expr, sm), sb), `${d.name} OLS (snapped)`, false);
      }
      if (Number.isFinite(fit.m) && Math.abs(fit.m) > 1e-6 && Number.isFinite(fit.b)) {
        const rm = Number(fit.m.toPrecision(4));
        const rb = Number(fit.b.toFixed(2));
        tryCand(fmtExprOffset(fmtExprScale(d.expr, rm), rb), `${d.name} OLS (exact)`, false);
      }
    }
  }

  candidates.sort((a, b) =>
    (a.rmse - b.rmse) ||
    (b.confidence - a.confidence) ||
    (a.eq.length - b.eq.length)
  );
  const top = candidates.slice(0, 6);
  const best = top[0] || null;
  const alreadyAccurate = oldEval && oldEval.rmse <= Math.max(0.15, span * 0.005);
  const distinctHexCount = new Set(cleanSamples.map(s => s.hex)).size;
  const minConf = state.autoImprove?.minConf || 92;
  const eligibleAutoApply = !!(
    best &&
    best.isSimpleAdjust &&
    !alreadyAccurate &&
    cleanSamples.length >= 3 &&
    distinctHexCount >= 3 &&
    best.confidence >= minConf &&
    best.maxErr <= tol &&
    (!Number.isFinite(oldRmse) || oldRmse === 0 || best.rmse <= oldRmse * 0.5)
  );

  return {
    ok: true,
    sensorId: id,
    ecu,
    did,
    name: plainTitle || sensor[1],
    unit: unit || "",
    currentEq: curEq,
    origEq,
    oldRmse: Number.isFinite(oldRmse) ? +oldRmse.toFixed(4) : null,
    sampleCount: cleanSamples.length,
    alreadyAccurate: !!alreadyAccurate,
    candidates: top,
    best,
    eligibleAutoApply
  };
}

function applyLocalAutoFix(sensor, candidate, meta = {}) {
  if (!sensor || !candidate || !candidate.eq) return { ok: false, error: "Invalid fix candidate" };
  const [id, , plainTitle, , ecu, did] = sensor;
  if (CAL_PRIVACY_EXCLUDE_DIDS.has(String(did || "").toUpperCase())) {
    return { ok: false, error: `DID ${did} blocked` };
  }
  const testBytes = hexToBytes(meta.sampleHex || "01020304");
  try { evalEquationSafe(candidate.eq, testBytes.length ? testBytes : [1, 2, 3, 4]); }
  catch (e) { return { ok: false, error: `Formula rejected: ${e.message}` }; }

  const oldEq = getEffectiveEquation(sensor);
  if (oldEq === candidate.eq) return { ok: false, error: "Formula already active" };

  // Save rollback backup before modifying overlay
  state.aiRollback = {
    overrides: JSON.parse(JSON.stringify(state.aiOverrides)),
    customDids: JSON.parse(JSON.stringify(state.aiCustomDids)),
    savedAt: new Date().toISOString()
  };
  const now = new Date().toISOString();
  const source = meta.source || (meta.auto ? "Auto-Analysis" : "Local Solver");
  const reason = meta.reason || `${candidate.family} (conf ${candidate.confidence}%, RMSE ${candidate.rmse})`;
  state.aiOverrides[String(id)] = {
    sensorId: id, ecu, did, name: plainTitle || sensor[1],
    oldEq, newEq: candidate.eq, reason, appliedAt: now, sourceAgent: source
  };
  const entry = {
    id: "fix_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    ts: now,
    sensorId: id, ecu, did, name: plainTitle || sensor[1],
    oldEq, newEq: candidate.eq,
    source,
    mode: meta.auto ? "auto" : "manual",
    confidence: candidate.confidence ?? 0,
    rmseBefore: meta.rmseBefore ?? null,
    rmseAfter: candidate.rmse ?? null,
    r2: candidate.r2 ?? null,
    sampleCount: candidate.sampleCount ?? 0,
    undone: false
  };
  state.autoImprove.log.unshift(entry);
  state.autoImprove.log = state.autoImprove.log.slice(0, 50);
  saveAiStores();
  saveAutoStores();
  renderAiActiveList();
  renderAutoLog();

  // Re-decode active snapshot immediately so Home/Sensors reflect the fix right away
  if (state.currentSnap && Array.isArray(state.currentSnap.values)) {
    const rec = state.currentSnap.values.find(v => v.id === id);
    if (rec && rec.hex && rec.hex !== "CALC") {
      try {
        rec.val = evalEquation(candidate.eq, hexToBytes(rec.hex), null);
        refreshCurrentRender();
      } catch(_) {}
    }
  }
  return { ok: true, entry };
}

function undoAutoLogEntry(entryId) {
  const entry = (state.autoImprove.log || []).find(x => x.id === entryId);
  if (!entry || entry.undone) return { ok: false, error: "Entry not found or already undone" };
  const orig = SENSORS[entry.sensorId]?.[6];
  if (entry.oldEq && orig && entry.oldEq !== orig) {
    state.aiOverrides[String(entry.sensorId)] = {
      sensorId: entry.sensorId, ecu: entry.ecu, did: entry.did, name: entry.name,
      oldEq: entry.newEq, newEq: entry.oldEq, reason: "Reverted via Auto-Improve Undo",
      appliedAt: new Date().toISOString(), sourceAgent: "Undo"
    };
  } else {
    delete state.aiOverrides[String(entry.sensorId)];
  }
  entry.undone = true;
  saveAiStores();
  saveAutoStores();
  renderAiActiveList();
  renderAutoLog();
  if (state.currentSnap && Array.isArray(state.currentSnap.values)) {
    const rec = state.currentSnap.values.find(v => v.id === entry.sensorId);
    if (rec && rec.hex && rec.hex !== "CALC") {
      try {
        rec.val = evalEquation(getEffectiveEquation(SENSORS[entry.sensorId]), hexToBytes(rec.hex), null);
        refreshCurrentRender();
      } catch(_) {}
    }
  }
  return { ok: true };
}

// --- Local Cross-Check Auto-Analysis & Bit-Mask Hypotheses ---
const AUTO_CROSS_CHECKS = [
  { refId: 0,  targetId: 66, label: "Pack Voltage",   refName: "BMS 3400",  tgtName: "VECU 341E" },
  { refId: 2,  targetId: 69, label: "Battery SoC",    refName: "BMS 3402",  tgtName: "VECU 3421" },
  { refId: 3,  targetId: 70, label: "Battery SoH",    refName: "BMS 3403",  tgtName: "VECU 3422" },
  { refId: 9,  targetId: 71, label: "Max Cell Temp",  refName: "BMS 3409",  tgtName: "VECU 3423" },
  { refId: 11, targetId: 72, label: "Min Cell Temp",  refName: "BMS 340B",  tgtName: "VECU 3424" }
];

function deriveCalBitHypotheses() {
  const hyps = [];
  if (!state.cal || !Array.isArray(state.cal.steps) || state.cal.steps.length < 2) return hyps;
  const bundle = buildCalBundle(state.cal.scenario);
  for (const d of (bundle.diffSummary || [])) {
    if (!d.moved) continue;
    const valid = (d.hexPerStep || []).filter(h => /^[0-9A-F]{2,}$/i.test(h));
    if (valid.length < 2) continue;
    const b0 = hexToBytes(valid[0]), b1 = hexToBytes(valid[valid.length - 1]);
    const nBytes = Math.min(b0.length, b1.length);
    const bitChanges = [];
    for (let i = 0; i < nBytes; i++) {
      const xr = b0[i] ^ b1[i];
      if (!xr) continue;
      const bName = ["A", "B", "C", "D"][i] || `byte[${i}]`;
      for (let bit = 0; bit < 8; bit++) {
        if ((xr >> bit) & 1) bitChanges.push(`GetBit(${bName},${bit})`);
      }
    }
    hyps.push({
      kind: "bitmask",
      key: d.key,
      title: `${d.key} (${d.name}) moved across "${bundle.scenarioTitle}"`,
      detail: `${valid[0]} → ${valid[valid.length - 1]}${bitChanges.length && bitChanges.length <= 4 ? ` · Candidate bit(s): ${bitChanges.join(", ")}` : ` · Multi-bit/analog change (${bitChanges.length} bits flipped)`}`,
      suggestedEq: bitChanges.length === 1 ? bitChanges[0] : (nBytes === 1 ? "A" : "(A*256+B)")
    });
  }
  return hyps.slice(0, 12);
}

function runLocalAutoAnalysis(opts = {}) {
  const findings = [];
  const autoApplied = [];
  const snaps = [];
  if (state.currentSnap) snaps.push(state.currentSnap);
  for (const h of (state.history || [])) {
    if (!state.currentSnap || h.id !== state.currentSnap.id) snaps.push(h);
  }
  const allowAuto = false; // Cross-ECU reads are non-atomic across 45s scans; keep review-only.

  // 1. Cross-check verified BMS signals vs secondary VECU signals
  for (const cc of AUTO_CROSS_CHECKS) {
    const refS = SENSORS[cc.refId], tgtS = SENSORS[cc.targetId];
    if (!refS || !tgtS) continue;
    const allPairs = [];
    const parkedPairs = [];
    for (const sn of snaps) {
      const vr = sn.values?.find(x => x.id === cc.refId);
      const vt = sn.values?.find(x => x.id === cc.targetId);
      if (vr && vt && Number.isFinite(vr.val) && vt.hex && vt.hex !== "CALC") {
        const pair = { hex: vt.hex, actual: vr.val };
        allPairs.push(pair);
        const cur = sn.values?.find(x => x.id === 1)?.val;
        const spd = sn.values?.find(x => x.id === 128)?.val;
        if ((cur == null || Math.abs(cur) <= 5) && (spd == null || spd <= 2)) {
          parkedPairs.push(pair);
        }
      }
    }
    const pairs = parkedPairs.length >= 2 ? parkedPairs : allPairs;
    if (!pairs.length) continue;
    const distinctHex = new Set(pairs.map(p => p.hex)).size;
    if (distinctHex < 2) {
      const curEval = scoreFormulaCandidate(getEffectiveEquation(tgtS), pairs.map(p => ({ hex: p.hex, bytes: hexToBytes(p.hex), actual: p.actual })), Infinity, "Current", false);
      if (curEval && curEval.rmse > 1.0) {
        findings.push({
          kind: "info",
          sensorId: cc.targetId,
          title: `${cc.tgtName} stayed constant (0x${pairs[0].hex}) while ${cc.refName} read ${pairs[0].actual}`,
          detail: `Do not apply a constant offset across unchanging raw hex — treat ${cc.refName} as authoritative.`
        });
      }
      continue;
    }
    const res = solveFormulaFromSamples(tgtS, pairs);
    if (!res.ok || res.alreadyAccurate || !res.best) continue;
    // Flag only meaningful improvements (> 1.0 absolute RMSE reduction or > 50% relative drop)
    if (res.oldRmse != null && (res.oldRmse - res.best.rmse) < 1.0 && res.best.rmse > res.oldRmse * 0.5) continue;

    let applied = false;
    if (allowAuto && res.eligibleAutoApply) {
      const a = applyLocalAutoFix(tgtS, res.best, {
        auto: true,
        source: "Auto Cross-Check",
        rmseBefore: res.oldRmse,
        sampleHex: pairs[0].hex,
        reason: `Matched ${cc.refName} (${pairs.length} pts, RMSE ${res.oldRmse}→${res.best.rmse})`
      });
      if (a.ok) {
        applied = true;
        autoApplied.push(a.entry);
      }
    }
    findings.push({
      kind: "crosscheck",
      sensorId: cc.targetId,
      title: `${cc.tgtName} disagrees with ${cc.refName} (${cc.label})`,
      detail: `Review only (non-atomic scan) · RMSE ${res.oldRmse ?? "?"} → ${res.best.rmse} · ${res.best.sampleCount} scan(s) · Suggested: ${res.best.eq} (${res.best.confidence}% conf)`,
      candidate: res.best,
      oldRmse: res.oldRmse,
      sampleHex: pairs[0].hex,
      autoApplied: applied
    });
  }

  // 2. Calibration diff bit-mask / byte-shift hypotheses
  for (const h of deriveCalBitHypotheses()) findings.push(h);

  // 3. Top active WATCHLIST registers from Live Monitor
  const wlArr = [...(state.mon?.wlStats?.values?.() || [])].filter(w => w.changes > 0).sort((a, b) => b.changes - a.changes).slice(0, 5);
  for (const w of wlArr) {
    findings.push({
      kind: "watchlist",
      title: `Active Watchlist: ${w.key} (${w.changes} changes)`,
      detail: `Last hex ${w.lastHex || "--"} · Verify with Guided Calibration to assign exact scaling/enum.`
    });
  }

  // 4. 360° naked-eye feedback mismatches
  const wrong360 = Object.entries(state.veh360?.feedback || {}).filter(([, v]) => v && v.mark === "wrong");
  for (const [id, v] of wrong360) {
    findings.push({
      kind: "veh360",
      title: `360° Mismatch flagged: ${id}`,
      detail: v.note ? `User note: ${v.note}` : "Check inverted polarity (active-low) or alternate bit in Guided Calibration."
    });
  }

  state.autoImprove.findings = findings;
  state.autoImprove.lastRunTs = Date.now();
  renderAutoFindings();
  if (autoApplied.length && !opts.silent) {
    showToast(`Auto-applied ${autoApplied.length} verified fix(es) — Undo available in Auto-Lab!`, 3400);
  } else if (!opts.quiet) {
    showToast(`Auto-analysis complete: ${findings.length} finding(s).`, 2200);
  }
  return { findings, autoApplied };
}

// --- Longitudinal Trend & Degradation Forecast (OLS + Inline SVG) ---
function computeTrendAnalytics() {
  const snaps = [...(state.history || [])].filter(h => h && Number.isFinite(h.id) && h.id > 0).sort((a, b) => a.id - b.id);
  const series = (getter) => {
    const pts = [];
    for (const h of snaps) {
      const y = getter(h);
      if (y != null && Number.isFinite(y)) pts.push({ t: h.id, y });
    }
    return pts;
  };
  const buildMetric = (label, unit, pts, warnLow, warnHigh, targetFloor = null) => {
    if (!pts.length) return { label, unit, pts: [], latest: null, slopePerMonth: null, etaMonths: null, status: "info", note: "Take scans to begin tracking." };
    const t0 = pts[0].t;
    const xsDays = pts.map(p => (p.t - t0) / 86400000);
    const ys = pts.map(p => p.y);
    const latest = ys[ys.length - 1];
    let slopePerMonth = 0, fit = { m: 0, b: latest, r2: 0 };
    if (pts.length >= 2 && (xsDays[xsDays.length - 1] - xsDays[0]) >= 0.0001) {
      fit = fitLinearOLS(xsDays, ys);
      slopePerMonth = fit.m * 30;
    }
    let etaMonths = null;
    if (targetFloor != null && slopePerMonth < -0.02 && latest > targetFloor) {
      etaMonths = Math.round((latest - targetFloor) / Math.abs(slopePerMonth));
    }
    let status = "ok", note = pts.length < 2 ? "Need ≥2 scans across time for trend slope." : `Trend: ${slopePerMonth >= 0 ? "+" : ""}${slopePerMonth.toFixed(2)} ${unit}/mo`;
    if (warnLow != null && latest <= warnLow) { status = "err"; note = `Below ${warnLow} ${unit} threshold`; }
    else if (warnHigh != null && latest >= warnHigh) { status = "warn"; note = `Above ${warnHigh} ${unit} watch level`; }
    else if (etaMonths != null && etaMonths <= 36) { status = "warn"; note += ` · ~${etaMonths} mo to ${targetFloor}${unit} floor`; }
    return { label, unit, pts, fit, t0, latest, slopePerMonth, etaMonths, status, note };
  };

  const getSnapVal = (h, prefix) => gVal(buildValMapFromSnap(h), prefix);
  const sohPts = series(h => getSnapVal(h, "[BMS 3403]"));
  const v12Pts = series(h => Number.isFinite(h.atrv) ? h.atrv : getSnapVal(h, "[BMS 3492]"));
  const dvPts  = series(h => getSnapVal(h, "[BMS 34D5]"));
  const chgPts = (state.wdCharges || []).filter(c => Number.isFinite(c?.ts) && Number.isFinite(c?.dvStd)).sort((a, b) => a.ts - b.ts).map(c => ({ t: c.ts, y: c.dvStd }));

  return {
    scanCount: snaps.length,
    soh: buildMetric("Battery SoH Fade", "%", sohPts, 72, null, 70),
    v12: buildMetric("12V Aux Trend", "V", v12Pts, 12.35, null, 12.30),
    dv:  buildMetric("Cell Spread ΔV", "mV", dvPts, null, 45, null),
    chg: buildMetric("Top-of-Charge Drift", "mV", chgPts, null, 180, null)
  };
}

function renderTrendSvg(m) {
  const pts = m.pts || [];
  if (!pts.length) return `<svg class="trend-svg" viewBox="0 0 220 56"><line x1="8" y1="28" x2="212" y2="28" stroke="var(--border2)" stroke-dasharray="4 4"/></svg>`;
  const ys = pts.map(p => p.y);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const padY = Math.max(0.2, (maxY - minY) * 0.2);
  const lo = minY - padY, hi = maxY + padY;
  const t0 = pts[0].t, tSpan = Math.max(1, pts[pts.length - 1].t - t0);
  const sx = (t, i) => pts.length === 1 ? 110 : (10 + ((tSpan > 1 ? (t - t0) / tSpan : i / (pts.length - 1)) * 200));
  const sy = (y) => 48 - (((y - lo) / Math.max(1e-6, hi - lo)) * 40);
  const color = m.status === "err" ? "var(--err)" : m.status === "warn" ? "var(--warn)" : "var(--ok)";
  const poly = pts.map((p, i) => `${sx(p.t, i).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
  let regLine = "";
  if (pts.length >= 2 && m.fit && (pts[pts.length - 1].t - t0) > 1000) {
    const xDaysEnd = (pts[pts.length - 1].t - t0) / 86400000;
    const y0 = m.fit.b, y1 = m.fit.m * xDaysEnd + m.fit.b;
    regLine = `<line x1="10" y1="${sy(y0).toFixed(1)}" x2="210" y2="${sy(y1).toFixed(1)}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  }
  const dots = pts.slice(-10).map((p, idx, arr) => `<circle cx="${sx(p.t, pts.length - arr.length + idx).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="2.6" fill="${color}"/>`).join("");
  return `<svg class="trend-svg" viewBox="0 0 220 56" role="img" aria-label="${esc(m.label)} trend">${regLine}<polyline fill="none" stroke="${color}" stroke-width="2" points="${poly}"/>${dots}</svg>`;
}

function renderAutoTrends() {
  const grid = $("autoTrendGrid"), pill = $("autoTrendStatusPill");
  if (!grid) return;
  const tr = computeTrendAnalytics();
  if (pill) pill.textContent = `${tr.scanCount} scan${tr.scanCount === 1 ? "" : "s"} · Local OLS`;
  const cards = [tr.soh, tr.v12, tr.dv, tr.chg];
  grid.innerHTML = cards.map(m => {
    const valTxt = m.latest != null ? (m.unit === "V" ? `${m.latest.toFixed(2)} V` : m.unit === "%" ? `${m.latest.toFixed(1)}%` : `${Math.round(m.latest)} ${m.unit}`) : "--";
    return `<div class="trend-card">
      <div class="trend-head"><strong style="font-size:12px;">${esc(m.label)}</strong><span class="pill ${m.status}">${m.status === "ok" ? "Stable" : m.status === "warn" ? "Watch" : m.status === "err" ? "Alert" : "Waiting"}</span></div>
      <div class="trend-val">${esc(valTxt)}</div>
      ${renderTrendSvg(m)}
      <div style="font-size:10.8px;color:var(--dim);">${esc(m.note)}</div>
    </div>`;
  }).join("");
}

// --- Auto-Lab UI Renderers ---
function populateAutoSensorSelect() {
  const sel = $("autoSensorSel");
  if (!sel || sel.options.length) return;
  const priorityIds = [0, 1, 2, 3, 9, 11, 19, 21, 23, 42, 49, 66, 69, 70, 71, 72, 128];
  const added = new Set();
  for (const id of priorityIds) {
    const s = SENSORS[id];
    if (!s || s[10] === "CALC" || CAL_PRIVACY_EXCLUDE_DIDS.has(String(s[5]).toUpperCase())) continue;
    sel.add(new Option(`★ ${s[4]} 22${s[5]} · ${s[2]} (${s[9] || "raw"})`, String(s[0])));
    added.add(s[0]);
  }
  for (const s of SENSORS) {
    if (added.has(s[0]) || s[10] === "CALC" || CAL_PRIVACY_EXCLUDE_DIDS.has(String(s[5]).toUpperCase())) continue;
    sel.add(new Option(`${s[4]} 22${s[5]} · ${s[2]}`, String(s[0])));
  }
}

function getSelectedAutoSensor() {
  const id = Number($("autoSensorSel")?.value ?? 0);
  return Number.isInteger(id) && SENSORS[id] ? SENSORS[id] : SENSORS[0];
}

function renderAutoSensorContext() {
  const s = getSelectedAutoSensor();
  if (!s) return;
  const info = $("autoCurInfo");
  const curEq = getEffectiveEquation(s);
  const ov = !!state.aiOverrides?.[String(s[0])];
  const rec = state.currentSnap?.values?.find(v => v.id === s[0]);
  if (rec && rec.hex && rec.hex !== "CALC" && $("autoHexIn") && !$("autoHexIn").value.trim()) {
    $("autoHexIn").value = rec.hex;
  }
  if (info) {
    info.innerHTML = `Current formula${ov ? ' <span class="pill ok">Override</span>' : ""}: <code class="mono">${esc(curEq)}</code>${rec ? ` · Last scan: <strong>${esc(formatHumanValue(s, rec.val).text)}</strong> (<code>${esc(rec.hex)}</code>)` : ""}`;
  }
  const sBox = $("autoSamplesWrap");
  const samples = state.autoImprove.samples?.[String(s[0])] || [];
  if (sBox) {
    if (!samples.length) {
      sBox.innerHTML = "";
    } else {
      sBox.innerHTML = `<div style="display:flex;gap:5px;flex-wrap:wrap;">` + samples.map((sp, i) =>
        `<span class="auto-chip">${esc(sp.hex)} → ${esc(String(sp.actual))} <button type="button" data-auto-del-sp="${i}" style="border:0;background:none;color:var(--err);cursor:pointer;padding:0 2px;" aria-label="Remove sample">×</button></span>`
      ).join("") + `</div>`;
      sBox.querySelectorAll("[data-auto-del-sp]").forEach(btn => btn.addEventListener("click", () => {
        const arr = state.autoImprove.samples[String(s[0])] || [];
        arr.splice(Number(btn.dataset.autoDelSp), 1);
        if (!arr.length) delete state.autoImprove.samples[String(s[0])];
        saveAutoStores();
        renderAutoSensorContext();
      }));
    }
  }
}

function renderAutoSolverResults(res) {
  const box = $("autoSolverOut");
  if (!box) return;
  if (!res) { box.innerHTML = ""; return; }
  if (!res.ok) {
    box.innerHTML = `<div class="auto-row warn">${esc(res.error)}</div>`;
    return;
  }
  if (res.alreadyAccurate && !res.candidates.length) {
    box.innerHTML = `<div class="auto-row ok">Current formula already matches your samples accurately (RMSE ${res.oldRmse}).</div>`;
    return;
  }
  if (!res.candidates.length) {
    box.innerHTML = `<div class="auto-row warn">No safe candidate improved RMSE. Add 2–3 samples across different values (e.g., low &amp; high).</div>`;
    return;
  }
  const s = SENSORS[res.sensorId];
  const hdr = `<div style="font-size:11px;color:var(--dim);">${res.alreadyAccurate ? "Current formula is already close — " : ""}Baseline RMSE: <strong>${res.oldRmse ?? "?"}</strong> across ${res.sampleCount} sample(s)${res.eligibleAutoApply ? ' · <span class="pill ok">Auto-Apply Eligible</span>' : ""}</div>`;
  box.innerHTML = hdr + res.candidates.slice(0, 4).map((c, idx) =>
    `<div class="auto-row ${c.confidence >= 92 ? "ok" : ""}">
      <div style="flex:1;min-width:190px;">
        <div><strong>#${idx + 1} ${esc(c.family)}</strong> <span class="pill ${c.confidence >= 92 ? "ok" : "info"}">${c.confidence}% conf</span></div>
        <div class="mono" style="margin-top:2px;"><code>${esc(c.eq)}</code></div>
        <div style="font-size:10.6px;color:var(--dim);">RMSE ${res.oldRmse ?? "?"} → <strong>${c.rmse}</strong> · MaxErr ${c.maxErr} · R² ${c.r2}</div>
      </div>
      <button type="button" class="btn xs primary" data-auto-apply-idx="${idx}">Apply Fix</button>
    </div>`
  ).join("");
  box.querySelectorAll("[data-auto-apply-idx]").forEach(btn => btn.addEventListener("click", () => {
    const c = res.candidates[Number(btn.dataset.autoApplyIdx)];
    const out = applyLocalAutoFix(s, c, { auto: false, source: "Local Solver", rmseBefore: res.oldRmse, sampleHex: (state.autoImprove.samples[String(s[0])]?.[0]?.hex || "01020304") });
    if (out.ok) { showToast(`Applied ${s[4]} 22${s[5]} fix (Undo ready)!`, 2400); renderAutoSensorContext(); }
    else showToast(out.error || "Could not apply", 2400);
  }));
}

function renderAutoFindings() {
  const box = $("autoFindingsOut");
  if (!box) return;
  const arr = state.autoImprove.findings || [];
  if (!arr.length) {
    box.innerHTML = `<div style="font-size:11.4px;color:var(--dim);">No anomalies or calibration diffs detected yet. Take scans, capture a Guided Calibration bundle, or run Live Monitor.</div>`;
    return;
  }
  box.innerHTML = arr.map((f, i) => {
    const actBtn = f.kind === "crosscheck" && !f.autoApplied
      ? `<button type="button" class="btn xs primary" data-auto-find-apply="${i}">Apply Fix</button>`
      : f.autoApplied ? `<span class="pill ok">Auto-Applied</span>` : "";
    return `<div class="auto-row ${f.autoApplied ? "ok" : (f.kind === "crosscheck" || f.kind === "veh360" ? "warn" : "")}">
      <div style="flex:1;min-width:190px;"><strong>${esc(f.title)}</strong><div style="color:var(--dim);font-size:10.8px;margin-top:2px;">${esc(f.detail)}</div></div>
      ${actBtn}
    </div>`;
  }).join("");
  box.querySelectorAll("[data-auto-find-apply]").forEach(btn => btn.addEventListener("click", () => {
    const f = arr[Number(btn.dataset.autoFindApply)];
    if (!f || !f.candidate) return;
    const out = applyLocalAutoFix(SENSORS[f.sensorId], f.candidate, { auto: false, source: "Auto Cross-Check", rmseBefore: f.oldRmse, sampleHex: f.sampleHex });
    if (out.ok) { f.autoApplied = true; renderAutoFindings(); showToast("Cross-check fix applied (Undo ready)!", 2400); }
    else showToast(out.error || "Could not apply", 2400);
  }));
}

function renderAutoLog() {
  const box = $("autoLogOut"), pill = $("autoLogCountPill");
  const log = state.autoImprove.log || [];
  const activeCnt = log.filter(x => !x.undone).length;
  if (pill) pill.textContent = `${activeCnt} fix${activeCnt === 1 ? "" : "es"}`;
  if (!box) return;
  if (!log.length) {
    box.innerHTML = `<div style="font-size:11.4px;color:var(--dim);">No local solver or auto-analysis fixes applied yet.</div>`;
    return;
  }
  box.innerHTML = log.slice(0, 20).map(it =>
    `<div class="auto-row ${it.undone ? "undone" : "ok"}">
      <div style="flex:1;min-width:190px;">
        <div><strong>${esc(it.ecu)} 22${esc(it.did)} · ${esc(it.name)}</strong> <span class="pill ${it.undone ? "" : (it.mode === "auto" ? "ok" : "info")}">${it.undone ? "Undone" : (it.mode === "auto" ? "Auto" : "Manual")} · ${it.confidence}%</span></div>
        <div class="mono" style="font-size:10.6px;margin-top:2px;">${esc(it.oldEq)} &rarr; <strong>${esc(it.newEq)}</strong></div>
        <div style="font-size:10.4px;color:var(--dim);">${esc(it.source)} · ${esc(String(it.ts || "").slice(0, 19).replace("T", " "))} · RMSE ${it.rmseBefore ?? "?"} → ${it.rmseAfter ?? "?"}</div>
      </div>
      ${it.undone ? "" : `<button type="button" class="btn xs err" data-auto-undo="${esc(it.id)}">Undo</button>`}
    </div>`
  ).join("");
  box.querySelectorAll("[data-auto-undo]").forEach(btn => btn.addEventListener("click", () => {
    const r = undoAutoLogEntry(btn.dataset.autoUndo);
    showToast(r.ok ? "Reverted formula override!" : r.error, 2000);
  }));
}

function renderAutoLab() {
  populateAutoSensorSelect();
  if ($("chkAutoApply")) $("chkAutoApply").checked = !!state.autoImprove.autoApply;
  if ($("autoApplyPill")) {
    $("autoApplyPill").textContent = state.autoImprove.autoApply ? "Auto-Apply: ON" : "Review Only";
    $("autoApplyPill").className = "pill " + (state.autoImprove.autoApply ? "ok" : "info");
  }
  renderAutoSensorContext();
  renderAutoFindings();
  renderAutoLog();
}

async function runOllamaAutoReview() {
  const analysis = runLocalAutoAnalysis({ trigger: "offline_review", quiet: true, allowAutoApply: false });
  const summaryObj = {
    model: getActiveModel().id,
    findings: analysis.findings.slice(0, 15).map(f => ({ kind: f.kind, title: f.title, detail: f.detail })),
    calDiffs: deriveCalBitHypotheses(),
    activeOverrides: Object.values(state.aiOverrides || {}).map(o => ({ ecu: o.ecu, did: o.did, newEq: o.newEq }))
  };
  const { text: clean } = scrubForAi(JSON.stringify(summaryObj, null, 2));
  const prompt = [
    "You are an EV UDS/OBD2 calibration assistant for Tata.ev vehicles.",
    "Review the scrubbed local auto-analysis findings below and reply STRICTLY with a punchev_ai_patch_v1 JSON object (formulaOverrides, newDids, findings). Never suggest write/flash/reset/security commands.",
    clean
  ].join("\n\n");
  state.aiLastPrompt = prompt;
  if ($("aiPromptPreview")) $("aiPromptPreview").textContent = prompt;
  if ($("aiPromptBytes")) $("aiPromptBytes").textContent = `${prompt.length} chars`;
  if ($("aiPromptPreviewWrap")) $("aiPromptPreviewWrap").style.display = "block";
  if (!state.aiMode) {
    copyTextSafe(prompt);
    showToast("Scrubbed AI review prompt ready & copied (offline Share/Copy handoff).", 3200);
    $("btnAiUnlockCta")?.click?.();
    return;
  }
  copyTextSafe(prompt);
  showToast("Scrubbed AI review prompt ready & copied — share to any AI app manually (100% offline APK).", 3400);
}

function initAutoImproveLab() {
  renderAutoTrends();
  renderAutoLab();
  $("btnAutoTrendRefresh")?.addEventListener("click", () => { renderAutoTrends(); showToast("Trends refreshed locally.", 1400); });
  $("btnJumpAutoLab")?.addEventListener("click", () => { switchTab("tabTech"); renderAutoLab(); });
  $("chkAutoApply")?.addEventListener("change", () => {
    state.autoImprove.autoApply = !!$("chkAutoApply").checked;
    saveAutoStores();
    renderAutoLab();
    showToast(state.autoImprove.autoApply ? "Auto-Apply ON (≥92% conf, ≥3 pts, reversible)." : "Auto-Apply OFF (Review Only).", 2400);
  });
  $("autoSensorSel")?.addEventListener("change", () => {
    if ($("autoHexIn")) $("autoHexIn").value = "";
    state.autoImprove.lastCandidates = null;
    renderAutoSolverResults(null);
    renderAutoSensorContext();
  });
  const runSolveForSelected = () => {
    const s = getSelectedAutoSensor();
    const samples = state.autoImprove.samples?.[String(s[0])] || [];
    const res = solveFormulaFromSamples(s, samples);
    state.autoImprove.lastCandidates = res;
    if (res.ok && res.eligibleAutoApply && state.autoImprove.autoApply && res.best) {
      const a = applyLocalAutoFix(s, res.best, { auto: true, source: "Local Solver", rmseBefore: res.oldRmse, sampleHex: samples[0]?.hex });
      if (a.ok) showToast(`Auto-applied ${s[4]} 22${s[5]} (${res.best.confidence}% conf) — Undo ready!`, 3000);
    }
    renderAutoSolverResults(res);
    renderAutoSensorContext();
    return res;
  };
  $("btnAutoAddSample")?.addEventListener("click", () => {
    const s = getSelectedAutoSensor();
    const hex = ($("autoHexIn")?.value || "").replace(/\s+/g, "").toUpperCase();
    const actualRaw = $("autoActualIn")?.value;
    const actual = Number(actualRaw);
    if (!hexToBytes(hex).length) { showToast("Enter valid even-length hex bytes (e.g. 0D48).", 2200); return; }
    if (actualRaw === "" || !Number.isFinite(actual)) { showToast("Enter your actual/dashboard value.", 2200); return; }
    const k = String(s[0]);
    if (!state.autoImprove.samples[k]) state.autoImprove.samples[k] = [];
    state.autoImprove.samples[k].push({ hex, actual, ts: new Date().toISOString() });
    if ($("autoActualIn")) $("autoActualIn").value = "";
    saveAutoStores();
    runSolveForSelected();
  });
  $("btnAutoSolve")?.addEventListener("click", runSolveForSelected);
  $("btnAutoClearSamples")?.addEventListener("click", () => {
    const s = getSelectedAutoSensor();
    delete state.autoImprove.samples[String(s[0])];
    saveAutoStores();
    renderAutoSolverResults(null);
    renderAutoSensorContext();
  });
  $("btnAutoAnalyze")?.addEventListener("click", () => {
    runLocalAutoAnalysis({ trigger: "manual", quiet: false, allowAutoApply: true });
    renderAutoTrends();
  });
  $("btnOllamaAutoReview")?.addEventListener("click", runOllamaAutoReview);
  $("btnAutoClearLog")?.addEventListener("click", () => {
    if (!confirm("Clear Auto-Improve audit log? Active formula overrides will be kept.")) return;
    state.autoImprove.log = [];
    saveAutoStores();
    renderAutoLog();
  });
}
