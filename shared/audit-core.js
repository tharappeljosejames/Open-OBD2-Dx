/* Shared Single Source of Truth (SSOT) for Punch.ev Care Pro
 * Works identically in Node.js (CommonJS) and browser/Android WebView (globalThis.PunchEvAuditCore).
 * Contains: 12-model Tata.ev specs, secret/PII scrubber, safe equation evaluator,
 * 3-class sensor auditor (catalog_oor / industry_std / vehicle_cap), and strict patch validator.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PunchEvAuditCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this), function () {
  "use strict";

  const SECRET_DIDS = new Set([
    "F190", "F18C", "125B", "4222", "4428", "5246", "349A", "354B", "3590", "7283", "722D"
  ]);

  const BLOCKED_CMDS = new Set([
    "22349A", "223436", "22125B", "22354B", "223590", "227283", "224222", "224428", "225246", "22722D"
  ]);

  const VALID_ECUS = new Set(["BMS", "VECU", "DCDC", "BCM", "MCU", "OBC", "PEPS", "IMMO"]);

  const TATA_EV_MODELS = [
    { id: "punch_ev_lr",   family: "Punch.ev",   name: "Tata Punch.ev Empowered+ LR (35 kWh)", shortName: "Punch.ev LR",   platform: "acti.ev",  body: "microsuv", capKwh: 35.0, defaultWhKm: 122, acKw: 7.2, dcKw: 50,  cells: 102,  packVNom: 330, packVMin: 285, packVMax: 374, peakTorqueNm: 190, maxRpm: 14000, verified: true,  calibrationStatus: "verified" },
    { id: "punch_ev_mr",   family: "Punch.ev",   name: "Tata Punch.ev MR (25 kWh)",            shortName: "Punch.ev MR",   platform: "acti.ev",  body: "microsuv", capKwh: 25.0, defaultWhKm: 118, acKw: 3.3, dcKw: 50,  cells: null, packVNom: 320, packVMin: 260, packVMax: 395, peakTorqueNm: 114, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "nexon_ev_45",   family: "Nexon.ev",   name: "Tata Nexon.ev 45 (45 kWh)",            shortName: "Nexon.ev 45",   platform: "acti.ev",  body: "suv",      capKwh: 45.0, defaultWhKm: 132, acKw: 7.2, dcKw: 60,  cells: null, packVNom: 350, packVMin: 260, packVMax: 420, peakTorqueNm: 215, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "nexon_ev_lr",   family: "Nexon.ev",   name: "Tata Nexon.ev Max / LR (40.5 kWh)",    shortName: "Nexon.ev LR",   platform: "Ziptron",  body: "suv",      capKwh: 40.5, defaultWhKm: 130, acKw: 7.2, dcKw: 50,  cells: null, packVNom: 320, packVMin: 255, packVMax: 395, peakTorqueNm: 250, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "nexon_ev_mr",   family: "Nexon.ev",   name: "Tata Nexon.ev Prime / MR (30 kWh)",    shortName: "Nexon.ev MR",   platform: "Ziptron",  body: "suv",      capKwh: 30.0, defaultWhKm: 128, acKw: 3.3, dcKw: 50,  cells: null, packVNom: 320, packVMin: 255, packVMax: 395, peakTorqueNm: 245, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "curvv_ev_55",   family: "Curvv.ev",   name: "Tata Curvv.ev 55 (55 kWh)",            shortName: "Curvv.ev 55",   platform: "acti.ev",  body: "coupe",    capKwh: 55.0, defaultWhKm: 135, acKw: 7.2, dcKw: 70,  cells: null, packVNom: 360, packVMin: 270, packVMax: 435, peakTorqueNm: 215, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "curvv_ev_45",   family: "Curvv.ev",   name: "Tata Curvv.ev 45 (45 kWh)",            shortName: "Curvv.ev 45",   platform: "acti.ev",  body: "coupe",    capKwh: 45.0, defaultWhKm: 132, acKw: 7.2, dcKw: 60,  cells: null, packVNom: 350, packVMin: 260, packVMax: 420, peakTorqueNm: 215, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "tiago_ev_lr",   family: "Tiago.ev",   name: "Tata Tiago.ev LR (24 kWh)",            shortName: "Tiago.ev LR",   platform: "Ziptron",  body: "hatch",    capKwh: 24.0, defaultWhKm: 110, acKw: 7.2, dcKw: 30,  cells: null, packVNom: 310, packVMin: 245, packVMax: 375, peakTorqueNm: 114, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "tiago_ev_mr",   family: "Tiago.ev",   name: "Tata Tiago.ev MR (19.2 kWh)",          shortName: "Tiago.ev MR",   platform: "Ziptron",  body: "hatch",    capKwh: 19.2, defaultWhKm: 108, acKw: 3.3, dcKw: 25,  cells: null, packVNom: 310, packVMin: 245, packVMax: 375, peakTorqueNm: 110, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "tigor_ev_26",   family: "Tigor.ev",   name: "Tata Tigor.ev / Xpres-T (26 kWh)",     shortName: "Tigor.ev 26",   platform: "Ziptron",  body: "sedan",    capKwh: 26.0, defaultWhKm: 115, acKw: 3.3, dcKw: 25,  cells: null, packVNom: 312, packVMin: 245, packVMax: 375, peakTorqueNm: 170, maxRpm: 14000, verified: false, calibrationStatus: "provisional" },
    { id: "harrier_ev_75", family: "Harrier.ev", name: "Tata Harrier.ev 75 RWD/QWD (75 kWh)",  shortName: "Harrier.ev 75", platform: "acti.ev+", body: "fullsuv",  capKwh: 75.0, defaultWhKm: 165, acKw: 7.2, dcKw: 120, cells: null, packVNom: 390, packVMin: 285, packVMax: 470, peakTorqueNm: 315, maxRpm: 15000, verified: false, calibrationStatus: "provisional" },
    { id: "harrier_ev_65", family: "Harrier.ev", name: "Tata Harrier.ev 65 (65 kWh)",          shortName: "Harrier.ev 65", platform: "acti.ev+", body: "fullsuv",  capKwh: 65.0, defaultWhKm: 160, acKw: 7.2, dcKw: 100, cells: null, packVNom: 380, packVMin: 280, packVMax: 460, peakTorqueNm: 315, maxRpm: 15000, verified: false, calibrationStatus: "provisional" }
  ];

  const MODEL_BY_ID = new Map(TATA_EV_MODELS.map((m) => [m.id, m]));

  const KNOWN_CATALOG_BOUNDS = {
    "BMS:3400":  { vmin: 280, vmax: 380, unit: "V", sensorId: 0 },
    "BMS:3401":  { vmin: -200, vmax: 360, unit: "A", sensorId: 1 },
    "BMS:3402":  { vmin: 0, vmax: 100, unit: "%", sensorId: 2 },
    "BMS:3403":  { vmin: 70, vmax: 100, unit: "%", sensorId: 3 },
    "BMS:3409":  { vmin: 10, vmax: 55, unit: "C", sensorId: 9 },
    "BMS:340B":  { vmin: 10, vmax: 55, unit: "C", sensorId: 11 },
    "BMS:340E":  { vmin: 0, vmax: 15, unit: "", sensorId: 14 },
    "BMS:3413":  { vmin: 0, vmax: 20000, unit: "kOhm", sensorId: 19 },
    "BMS:3414":  { vmin: 0, vmax: 3, unit: "", sensorId: 20 },
    "BMS:3415":  { vmin: 2700, vmax: 3700, unit: "mV", sensorId: 21 },
    "BMS:3417":  { vmin: 2700, vmax: 3700, unit: "mV", sensorId: 23 },
    "BMS:347B":  { vmin: 0, vmax: 200, unit: "A", sensorId: 29 },
    "BMS:347C":  { vmin: 0, vmax: 400, unit: "A", sensorId: 30 },
    "BMS:3492":  { vmin: 10, vmax: 16, unit: "V", sensorId: 42 },
    "BMS:34D5":  { vmin: 0, vmax: 300, unit: "mV", sensorId: 49 },
    "BMS:3527":  { vmin: 0, vmax: 1, unit: "bool", sensorId: 50 },
    "BMS:353E":  { vmin: 0, vmax: 200000, unit: "Ah", sensorId: 58 },
    "BMS:353F":  { vmin: 0, vmax: 200000, unit: "Ah", sensorId: 59 },
    "BMS:3540":  { vmin: 0, vmax: 1000, unit: "", sensorId: 60 },
    "BMS:3567":  { vmin: 0, vmax: 200000, unit: "Ah", sensorId: 63 },
    "VECU:3422": { vmin: 0, vmax: 100, unit: "%", sensorId: 70 },
    "VECU:3429": { vmin: 0, vmax: 400, unit: "V", sensorId: 77 },
    "VECU:342A": { vmin: 0, vmax: 16, unit: "V", sensorId: 78 },
    "VECU:342B": { vmin: 0, vmax: 420, unit: "V", sensorId: 79 },
    "VECU:343B": { vmin: 0, vmax: 200, unit: "A", sensorId: 92 },
    "VECU:343C": { vmin: 0, vmax: 150, unit: "A", sensorId: 93 },
    "VECU:3468": { vmin: -110, vmax: 10, unit: "kPa", sensorId: 132 },
    "VECU:3470": { vmin: -20, vmax: 140, unit: "C", sensorId: 140 },
    "VECU:3471": { vmin: -20, vmax: 140, unit: "C", sensorId: 141 },
    "VECU:34AD": { vmin: 0, vmax: 420, unit: "V", sensorId: 172 },
    "VECU:34FD": { vmin: 0, vmax: 5, unit: "V", sensorId: 251 },
    "VECU:34FF": { vmin: 0, vmax: 5, unit: "V", sensorId: 253 },
    "VECU:350A": { vmin: -20, vmax: 140, unit: "C", sensorId: 264 },
    "VECU:3547": { vmin: 0, vmax: 65535, unit: "", sensorId: 313 },
    "VECU:7002": { vmin: 0, vmax: 255, unit: "", sensorId: 466 },
    "DCDC:1312": { vmin: 0, vmax: 16, unit: "V", sensorId: 482 },
    "DCDC:1317": { vmin: 10, vmax: 16, unit: "V", sensorId: 487 },
    "BCM:7008":  { vmin: 10, vmax: 16, unit: "V", sensorId: 600 },
    "MCU:0506":  { vmin: 0, vmax: 350, unit: "Nm", sensorId: 497 },
    "MCU:0507":  { vmin: -350, vmax: 0, unit: "Nm", sensorId: 498 },
    "MCU:0508":  { vmin: 0, vmax: 16000, unit: "rpm", sensorId: 499 },
    "MCU:0509":  { vmin: -16000, vmax: 0, unit: "rpm", sensorId: 500 },
    "MCU:0510":  { vmin: -15000, vmax: 15000, unit: "rpm", sensorId: 501 },
    "MCU:0511":  { vmin: -350, vmax: 350, unit: "Nm", sensorId: 502 },
    "MCU:0512":  { vmin: -250, vmax: 400, unit: "A", sensorId: 503 },
    "MCU:0513":  { vmin: 0, vmax: 480, unit: "V", sensorId: 504 },
    "MCU:0515":  { vmin: -20, vmax: 150, unit: "C", sensorId: 506 }
  };

  function getModel(modelOrId) {
    if (modelOrId && typeof modelOrId === "object") {
      const match = MODEL_BY_ID.get(String(modelOrId.id || ""));
      return match ? { ...match, ...modelOrId, peakTorqueNm: match.peakTorqueNm, maxRpm: match.maxRpm, calibrationStatus: match.calibrationStatus } : modelOrId;
    }
    return MODEL_BY_ID.get(String(modelOrId || "")) || TATA_EV_MODELS[0];
  }

  function scrubDiagnosticText(raw) {
    let text = String(raw || "");
    const counts = { secretDids: 0, vin: 0, mac: 0, email: 0, phone: 0, key: 0, gps: 0 };
    const bump = (k, n) => { if (n > 0) counts[k] += n; };

    const didAlt = [...SECRET_DIDS].join("|");
    text = text.replace(new RegExp(`"\\s*(?:[A-Z]+:)?(?:${didAlt})\\s*"\\s*:\\s*[^,\\n}\\]]+`, "gi"), () => {
      bump("secretDids", 1);
      return '"[REDACTED_DID]":"[SCRUBBED]"';
    });
    text = text.replace(new RegExp(`\\{[^{}]*"did"\\s*:\\s*"(?:${didAlt})"[^{}]*\\}`, "gi"), () => {
      bump("secretDids", 1);
      return '{"did":"[REDACTED]","hex":"[SCRUBBED]"}';
    });
    text = text.replace(new RegExp(`\\b(?:[A-Z]+:)?(?:${didAlt})\\s*[:=]\\s*["']?[0-9A-Za-z]+["']?`, "gi"), () => {
      bump("secretDids", 1);
      return "[REDACTED_DID]:[SCRUBBED]";
    });
    text = text.replace(/\b[A-HJ-NPR-Z0-9]{17}\b/g, (m) => {
      if (/[A-HJ-NPR-Z]/.test(m) && /\d/.test(m)) {
        bump("vin", 1);
        return "[REDACTED_VIN]";
      }
      return m;
    });
    text = text.replace(/\b(?:[0-9A-F]{2}:){5}[0-9A-F]{2}\b/gi, () => {
      bump("mac", 1);
      return "[REDACTED_MAC]";
    });
    text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, () => {
      bump("email", 1);
      return "[REDACTED_EMAIL]";
    });
    text = text.replace(/(?:\+91[\s-]?|\b)[6-9]\d{9}\b/g, () => {
      bump("phone", 1);
      return "[REDACTED_PHONE]";
    });
    text = text.replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,})\b/g, () => {
      bump("key", 1);
      return "[REDACTED_KEY]";
    });
    text = text.replace(/\b-?\d{1,2}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\b/g, () => {
      bump("gps", 1);
      return "[REDACTED_GPS]";
    });
    return { text, counts };
  }

  function hexToBytes(hex) {
    const clean = String(hex || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
    if (!clean || clean.length % 2 !== 0) return [];
    const out = [];
    for (let i = 0; i < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
    return out;
  }

  function rewriteIfExpressions(s) {
    let e = String(s || "");
    let guard = 0;
    while (e.includes("if(") && guard++ < 12) {
      const idx = e.lastIndexOf("if(");
      let depth = 0, parts = [], cur = "", endI = -1;
      for (let i = idx + 3; i < e.length; i++) {
        const ch = e[i];
        if (ch === "(") { depth++; cur += ch; }
        else if (ch === ")") {
          if (depth === 0) { parts.push(cur); endI = i; break; }
          depth--; cur += ch;
        } else if (ch === ";" && depth === 0) { parts.push(cur); cur = ""; }
        else cur += ch;
      }
      if (parts.length !== 3 || endI === -1) throw new Error("BAD_IF");
      e = e.slice(0, idx) + `((${parts[0]})?(${parts[1]}):(${parts[2]}))` + e.slice(endI + 1);
    }
    if (e.includes("if(")) throw new Error("IF_DEPTH");
    return e;
  }

  function evalEquationSafe(expr, bytes) {
    const s = String(expr || "").trim();
    if (!s) throw new Error("EMPTY_EXPR");
    if (s.length > 260) throw new Error("EXPR_TOO_LONG");
    if (/[^0-9A-Za-z_.\s+\-*/%()<>=!&|?:;,]/.test(s)) throw new Error("DISALLOWED_CHAR");
    const allowed = new Set(["A", "B", "C", "D", "GetBit", "And", "ShortSigned", "if", "Math", "abs", "round", "min", "max"]);
    const stripped = s.replace(/\bMath\.(abs|round|min|max)\b/g, "$1");
    if (/\.\s*[A-Za-z_]/.test(stripped)) throw new Error("DISALLOWED_PROP");
    const ids = stripped.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
    for (const id of ids) {
      if (!allowed.has(id)) throw new Error(`DISALLOWED_ID:${id}`);
    }
    if (/(?<![=!<>])=(?!=)/.test(s)) throw new Error("ASSIGNMENT");
    if (/\+\+|--/.test(s)) throw new Error("MUTATION_OP");
    const normalized = s.replace(/\b(abs|round|min|max)\(/g, (m, fn, off, full) => (
      full.slice(Math.max(0, off - 5), off) === "Math." ? m : `Math.${fn}(`
    ));
    const e = rewriteIfExpressions(normalized);
    if (e.includes(";")) throw new Error("STMT_SEPARATOR");
    const need = /\bD\b/.test(e) ? 4 : /\bC\b/.test(e) ? 3 : /\bB\b/.test(e) ? 2 : /\bA\b/.test(e) ? 1 : 0;
    if (bytes.length < need) throw new Error("SHORT_DATA");
    const A = bytes[0] ?? 0, B = bytes[1] ?? 0, C = bytes[2] ?? 0, D = bytes[3] ?? 0;
    const GetBit = (x, n) => ((x | 0) >> (n | 0)) & 1;
    const And = (x, y) => (x | 0) & (y | 0);
    const ShortSigned = (a, b) => {
      const v = ((a & 255) << 8) | (b & 255);
      return v >= 32768 ? v - 65536 : v;
    };
    const fn = new Function("A", "B", "C", "D", "GetBit", "And", "ShortSigned", "Math", `"use strict"; return (${e});`);
    const out = Number(fn(A, B, C, D, GetBit, And, ShortSigned, Math));
    if (!Number.isFinite(out)) throw new Error("NAN");
    return out;
  }

  function auditReadings(rawReadings, modelOrId, opts) {
    const model = getModel(modelOrId);
    const boundsOverride = opts && opts.boundsByKey ? opts.boundsByKey : null;
    const capKwh = Number(model.capKwh || 35);
    const packVNom = Number(model.packVNom || 330);
    const packVMin = Number(model.packVMin || 280);
    const packVMax = Number(model.packVMax || 380);
    const dcKw = Number(model.dcKw || 50);
    const peakTorqueNm = Number(model.peakTorqueNm || 190);
    const capAh = (capKwh * 1000) / packVNom;
    const maxChargeA = Math.max(40, ((dcKw * 1000) / packVMin) * 1.25);
    const maxDischargeA = Math.max(200, capAh * 4.5);

    const readings = (Array.isArray(rawReadings) ? rawReadings : [])
      .slice(0, 200)
      .map((r) => {
        const key = String(r?.key || `${r?.ecu || ""}:${r?.did || ""}`).toUpperCase().trim();
        const parts = key.includes(":") ? key.split(":") : [String(r?.ecu || "").toUpperCase(), String(r?.did || "").toUpperCase()];
        const ecu = parts[0];
        const did = parts[1];
        const meta = KNOWN_CATALOG_BOUNDS[key];
        return {
          key,
          ecu,
          did,
          sensorId: Number.isInteger(r?.sensorId) ? r.sensorId : meta?.sensorId,
          name: String(r?.name || key).slice(0, 120),
          eq: String(r?.eq || "").slice(0, 200),
          val: Number(r?.val),
          hex: String(r?.hex || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase().slice(0, 32),
          unit: String(r?.unit || meta?.unit || "").slice(0, 16)
        };
      })
      .filter((r) => VALID_ECUS.has(r.ecu) && /^[0-9A-F]{4}$/.test(r.did) && !SECRET_DIDS.has(r.did) && !BLOCKED_CMDS.has("22" + r.did));

    const byKey = new Map(readings.map((r) => [r.key, r]));
    const issues = [];
    const formulaOverrides = [];
    const seenOv = new Set();

    const pushOverride = (ecu, did, sensorId, newEq, testHex, reason) => {
      const k = `${ecu}:${did}`;
      if (seenOv.has(k) || SECRET_DIDS.has(did) || BLOCKED_CMDS.has("22" + did)) return;
      const bytes = hexToBytes(testHex);
      if (!bytes.length) return;
      try {
        evalEquationSafe(newEq, bytes);
        seenOv.add(k);
        formulaOverrides.push({ ecu, did, sensorId, newEq, testHex, reason });
      } catch (_) {}
    };

    for (const r of readings) {
      if (!Number.isFinite(r.val)) continue;
      const meta = (boundsOverride && boundsOverride[r.key]) || KNOWN_CATALOG_BOUNDS[r.key];
      const effUnit = r.unit || meta?.unit || "";
      const vmin = meta?.vmin;
      const vmax = meta?.vmax;

      // 1. Catalog out-of-range check
      if (vmin != null && vmax != null && Number.isFinite(vmin) && Number.isFinite(vmax) && (r.val < vmin || r.val > vmax)) {
        issues.push({
          key: r.key,
          category: "catalog_oor",
          severity: "warn",
          sensorId: r.sensorId,
          val: r.val,
          expected: `${vmin}..${vmax} ${effUnit}`.trim(),
          reason: `${r.name} decoded to ${r.val} ${effUnit} (outside catalog range ${vmin}..${vmax} ${effUnit}).`
        });
      }

      // 2. EV industry standard checks
      if (((r.key === "VECU:34FD" || r.key === "VECU:34FF") || (effUnit === "V" && vmax != null && vmax <= 5.5)) && (r.val > 5.5 || r.val < 0)) {
        issues.push({
          key: r.key,
          category: "industry_std",
          severity: "crit",
          sensorId: r.sensorId,
          val: r.val,
          expected: "0..5.0 V (automotive ratiometric analog sensor)",
          reason: `${r.name} reads ${r.val} V under ${r.eq || "current eq"}; standard 5 V pedal/analog sensor overflows (scaling error).`
        });
        if ((r.key === "VECU:34FD" || r.key === "VECU:34FF") && r.hex.length === 4) {
          pushOverride(r.ecu, r.did, meta?.sensorId ?? r.sensorId, "(A*256+B)/10000", r.hex,
            `Provisional /10000 scaling fixes 100x overflow (${r.val} V -> 0-5 V range); verify movement vs VECU 3431/3432.`);
        }
      }

      if (r.key === "BMS:3414" && r.hex === "01" && r.eq.includes("GetBit(A,2)")) {
        issues.push({
          key: r.key,
          category: "industry_std",
          severity: "warn",
          sensorId: r.sensorId,
          val: r.val,
          expected: "state code 0..3",
          reason: "GetBit(A,2) masks out bit 0 so raw 0x01 decodes to 0."
        });
        pushOverride("BMS", "3414", 20, "A", "01", "Return full state code A (0..3) so raw 0x01 decodes to 1 instead of masked 0.");
      }

      if (r.key === "BMS:3492" || r.key === "DCDC:1317" || r.key === "DCDC:1312" || r.key === "BCM:7008") {
        if (r.val < 10 || r.val > 16) {
          issues.push({
            key: r.key,
            category: "industry_std",
            severity: "crit",
            sensorId: r.sensorId,
            val: r.val,
            expected: "10.0..16.0 V (12 V automotive rail)",
            reason: `12 V auxiliary rail reading ${r.val} V is outside standard automotive bounds.`
          });
        } else if ((r.key === "BMS:3492" || r.key === "DCDC:1317") && r.val < 12.2) {
          issues.push({
            key: r.key,
            category: "industry_std",
            severity: "warn",
            sensorId: r.sensorId,
            val: r.val,
            expected: "12.4..14.6 V healthy",
            reason: `12 V supply (${r.val} V) is low; enter READY mode so DC-DC charges it.`
          });
        }
      }

      if (r.key === "BMS:3413") {
        const packV = byKey.get("BMS:3400")?.val || packVNom;
        const minIsoKohm = Math.ceil((packV * 500) / 1000);
        if (r.val < minIsoKohm) {
          issues.push({
            key: r.key,
            category: "industry_std",
            severity: "crit",
            sensorId: r.sensorId,
            val: r.val,
            expected: `>= ${minIsoKohm} kOhm (ISO 6469 500 Ohm/V rule @ ${Math.round(packV)} V)`,
            reason: `HV insulation (${r.val} kOhm) falls below mandatory 500 Ohm/V EV safety floor.`
          });
        }
      }

      if ((r.key === "BMS:3415" || r.key === "BMS:3417") && (r.val < 2500 || r.val > 3680)) {
        issues.push({
          key: r.key,
          category: "industry_std",
          severity: "crit",
          sensorId: r.sensorId,
          val: r.val,
          expected: "2500..3650 mV (LFP cell window)",
          reason: `LFP cell voltage (${r.val} mV) is outside industry-safe lithium-iron-phosphate limits.`
        });
      }

      if ((r.key === "VECU:3470" || r.key === "VECU:3471") && r.val >= 48 && r.val <= 55 && r.hex === "5A") {
        issues.push({
          key: r.key,
          category: "industry_std",
          severity: "info",
          sensorId: r.sensorId,
          val: r.val,
          expected: "ambient when unplugged",
          reason: `${r.name} reads 0x5A (50 C under A-40). Verify whether offset is -50/-60 or a fixed idle sentinel when unplugged.`
        });
      }

      if (r.key === "VECU:7002" && r.val === 1) {
        issues.push({
          key: r.key,
          category: "industry_std",
          severity: "info",
          sensorId: r.sensorId,
          val: r.val,
          expected: "status flag (0/1), not 12 V voltage",
          reason: "Returns 0x01 in READY mode; use BMS:3492 / DCDC:1317 for actual 12 V supply voltage."
        });
      }

      // 3. Vehicle capacity & model-specific checks
      if (r.key === "VECU:34AD" && r.hex === "00") {
        const packV = byKey.get("BMS:3400")?.val;
        if (r.eq === "A+256" || Math.abs(r.val - 256) < 0.1) {
          issues.push({
            key: r.key,
            category: "vehicle_cap",
            severity: "crit",
            sensorId: r.sensorId,
            val: r.val,
            expected: "0 V (HV contactors open)",
            reason: `Raw 0x00 decoded to ${r.val} V under unguarded A+256 — dangerous false HV busbar readout when contactors are open.`
          });
          pushOverride("VECU", "34AD", 172, "A==0?0:A+256", "00",
            "Zero-guard prevents dead HV busbar (0x00) from displaying 256 V when contactors are open.");
        } else if (Number.isFinite(packV) && packV > 100) {
          issues.push({
            key: r.key,
            category: "vehicle_cap",
            severity: "info",
            sensorId: r.sensorId,
            val: 0,
            expected: `~${Math.round(packV)} V when contactors closed; 0 V when open`,
            reason: `Contactor Open (VECU:34AD reads 0 V while BMS:3400 pack reports ${packV} V).`
          });
        }
      } else if (r.key === "VECU:34AD" && r.val < packVMin - 40 && r.hex.length === 2 && r.hex !== "00") {
        const shifted = parseInt(r.hex, 16) + 256;
        if (shifted >= packVMin - 20 && shifted <= packVMax + 20) {
          issues.push({
            key: r.key,
            category: "vehicle_cap",
            severity: "crit",
            sensorId: r.sensorId,
            val: r.val,
            expected: `${packVMin}..${packVMax} V (${model.shortName} ${capKwh} kWh)`,
            reason: `Reads ${r.val} V (low-byte truncation); 0x${r.hex}+256 = ${shifted} V matches ${model.shortName} nominal ${packVNom} V pack.`
          });
          pushOverride("VECU", "34AD", 172, "A==0?0:A+256", r.hex,
            `VECU 34AD returns low byte of 16-bit HV busbar voltage (0x00->0 V contactor open; 0x${r.hex}+256 = ${shifted} V matching ${model.shortName}).`);
        }
      }

      if ((r.key === "BMS:3400" || r.key === "VECU:342B" || r.key === "MCU:0513") && r.val > 0) {
        if (r.val < packVMin - 15 || r.val > packVMax + 15) {
          const isVerified = model.calibrationStatus === "verified";
          issues.push({
            key: r.key,
            category: "vehicle_cap",
            severity: isVerified ? "warn" : "info",
            sensorId: r.sensorId,
            val: r.val,
            expected: `${packVMin}..${packVMax} V (${model.shortName} ${capKwh} kWh${isVerified ? "" : ", provisional"})`,
            reason: `${r.name} (${r.val} V) is outside ${model.shortName} (${capKwh} kWh) HV voltage envelope${isVerified ? "." : " (provisional model spec — confirm via Guided Calibration)."}`
          });
        }
      }

      if (r.key === "VECU:3422" && r.hex === "64" && r.eq && r.eq !== "A" && Math.abs(r.val - 100) > 0.1) {
        issues.push({
          key: r.key,
          category: "vehicle_cap",
          severity: "warn",
          sensorId: r.sensorId,
          val: r.val,
          expected: "100% (raw 0x64) without constant offset",
          reason: `Spurious equation (${r.eq}) shifts static 0x64 (100%) to ${r.val}%; revert to A and use BMS:3403 as authoritative SoH.`
        });
        pushOverride("VECU", "3422", 70, "A", "64",
          "Remove spurious offset applied to static 0x64 (100%); use BMS 3403 as authoritative SoH.");
      }

      if (r.key === "BMS:347B" && r.val > maxChargeA) {
        issues.push({
          key: r.key,
          category: "vehicle_cap",
          severity: "warn",
          sensorId: r.sensorId,
          val: r.val,
          expected: `<= ${Math.round(maxChargeA)} A (${dcKw} kW DC limit on ${capKwh} kWh)`,
          reason: `Max charge current (${r.val} A) exceeds plausible DC fast-charge limit for ${model.shortName}.`
        });
      }

      if (r.key === "BMS:347C" && r.val > maxDischargeA) {
        issues.push({
          key: r.key,
          category: "vehicle_cap",
          severity: "warn",
          sensorId: r.sensorId,
          val: r.val,
          expected: `<= ${Math.round(maxDischargeA)} A (~4.5C on ${capAh.toFixed(0)} Ah pack)`,
          reason: `Max discharge current (${r.val} A) exceeds plausible pack current for ${model.shortName} (${capKwh} kWh).`
        });
      }

      if ((r.key === "BMS:353E" || r.key === "BMS:353F") && r.val > capAh * 5000) {
        issues.push({
          key: r.key,
          category: "vehicle_cap",
          severity: "warn",
          sensorId: r.sensorId,
          val: r.val,
          expected: `< ${Math.round(capAh * 5000)} Ah (5,000 eq. cycles for ${capKwh} kWh)`,
          reason: `Cumulative counter (${r.val}) looks oversized for ${model.shortName} (${capAh.toFixed(0)} Ah nominal) — verify scaling.`
        });
      }

      if (r.key === "MCU:0506" && r.val > peakTorqueNm * 1.45) {
        issues.push({
          key: r.key,
          category: "vehicle_cap",
          severity: "info",
          sensorId: r.sensorId,
          val: r.val,
          expected: `~${peakTorqueNm} Nm peak (${model.shortName})`,
          reason: `Max allowed torque (${r.val} Nm) exceeds rated ${peakTorqueNm} Nm; verify short-term peak vs scaling.`
        });
      }
    }

    // Cell count x avg cell voltage vs pack voltage (verified models strict, provisional models info)
    const vPack = byKey.get("BMS:3400")?.val;
    const vHi = byKey.get("BMS:3415")?.val;
    const vLo = byKey.get("BMS:3417")?.val;
    if (model.cells && Number.isFinite(vPack) && Number.isFinite(vHi) && Number.isFinite(vLo)) {
      const impliedPackV = (model.cells * ((vHi + vLo) / 2)) / 1000;
      if (Math.abs(vPack - impliedPackV) > 15) {
        issues.push({
          key: "BMS:3400",
          category: "vehicle_cap",
          severity: model.calibrationStatus === "verified" ? "warn" : "info",
          sensorId: 0,
          val: vPack,
          expected: `~${impliedPackV.toFixed(1)} V (${model.cells}S x ${Math.round((vHi + vLo) / 2)} mV)`,
          reason: `Pack voltage (${vPack} V) disagrees with ${model.cells}-cell estimate (${impliedPackV.toFixed(1)} V) by >15 V.`
        });
      }
    }

    // Cross-sensor checks
    const r353e = byKey.get("BMS:353E");
    const r353f = byKey.get("BMS:353F");
    const r3567 = byKey.get("BMS:3567");
    if (r353e && r353f && Number.isFinite(r353e.val) && Number.isFinite(r353f.val) && r353e.val > 0 && r353e.val < r353f.val) {
      issues.push({
        key: "BMS:353E",
        category: "vehicle_cap",
        severity: "info",
        sensorId: 58,
        val: r353e.val,
        expected: `>= BMS:353F (${r353f.val}) or distinct regen accounting`,
        reason: `Lifetime charge counter (${r353e.val}) is lower than discharge (${r353f.val}); confirm units (Ah vs 0.1 kWh) across a metered charge.`
      });
    }
    if (r3567 && r353f && Number.isFinite(r3567.val) && r353f.val > 100 && r3567.val > r353f.val * 2) {
      issues.push({
        key: "BMS:3567",
        category: "vehicle_cap",
        severity: "info",
        sensorId: 63,
        val: r3567.val,
        expected: `comparable to ~${Math.round(capAh * 250)} Ah lifetime range`,
        reason: `Mapped Ah counter (${r3567.val}) is ${(r3567.val / r353f.val).toFixed(2)}x BMS:353F (${r353f.val}) — verify sub-unit scaling.`
      });
    }

    const r3527 = byKey.get("BMS:3527");
    const r3489 = byKey.get("VECU:3489");
    const r3563 = byKey.get("VECU:3563");
    if (r3527 && r3527.val === 1 && r3489?.val === 0 && r3563?.val === 0) {
      issues.push({
        key: "BMS:3527",
        category: "industry_std",
        severity: "info",
        sensorId: 50,
        val: 1,
        expected: "verify polarity (likely active-low when VECU 3489/3563 = 0)",
        reason: "BMS crash cut-off shows 0x01 while both VECU crash flags show 0x00 — do not invert until verified."
      });
    }

    const counts = {
      total: issues.length,
      catalog_oor: issues.filter((i) => i.category === "catalog_oor").length,
      industry_std: issues.filter((i) => i.category === "industry_std").length,
      vehicle_cap: issues.filter((i) => i.category === "vehicle_cap").length,
      crit: issues.filter((i) => i.severity === "crit").length,
      warn: issues.filter((i) => i.severity === "warn").length,
      info: issues.filter((i) => i.severity === "info").length
    };

    const patch = {
      format: "punchev_ai_patch_v1",
      findings: issues.slice(0, 20).map((i) => `[${i.category.toUpperCase()}] ${i.key}: ${i.reason}`),
      formulaOverrides,
      newDids: []
    };

    return {
      model,
      capAh: +capAh.toFixed(1),
      maxChargeA: Math.round(maxChargeA),
      maxDischargeA: Math.round(maxDischargeA),
      issues,
      counts,
      patch,
      readingsCount: readings.length
    };
  }

  function validateAiPatchStrict(rawText) {
    const s = String(rawText || "").trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const obj = JSON.parse(fence ? fence[1].trim() : s);
    if (!obj || obj.format !== "punchev_ai_patch_v1") {
      throw new Error("Invalid patch format");
    }
    const approvedOverrides = [];
    for (const ov of (Array.isArray(obj.formulaOverrides) ? obj.formulaOverrides.slice(0, 30) : [])) {
      const ecu = String(ov?.ecu || "").toUpperCase();
      const did = String(ov?.did || "").toUpperCase();
      const newEq = String(ov?.newEq || "").trim();
      const testHex = String(ov?.testHex || "01020304").replace(/[^0-9A-Fa-f]/g, "");
      if (!VALID_ECUS.has(ecu) || !/^[0-9A-F]{4}$/.test(did)) continue;
      if (SECRET_DIDS.has(did) || BLOCKED_CMDS.has("22" + did)) continue;
      const bytes = hexToBytes(testHex.length % 2 === 0 ? testHex : "0" + testHex);
      if (!bytes.length) continue;
      evalEquationSafe(newEq, bytes);
      approvedOverrides.push({
        ecu,
        did,
        sensorId: Number.isInteger(ov?.sensorId) ? ov.sensorId : undefined,
        newEq,
        testHex: testHex.toUpperCase(),
        reason: String(ov?.reason || "AI suggestion").slice(0, 240)
      });
    }
    const findings = Array.isArray(obj.findings) ? obj.findings.slice(0, 20).map((x) => String(x || "").slice(0, 400)) : [];
    return { format: "punchev_ai_patch_v1", findings, formulaOverrides: approvedOverrides, newDids: [] };
  }

  return {
    SECRET_DIDS,
    BLOCKED_CMDS,
    VALID_ECUS,
    TATA_EV_MODELS,
    KNOWN_CATALOG_BOUNDS,
    getModel,
    scrubDiagnosticText,
    scrubForBackend: scrubDiagnosticText,
    hexToBytes,
    rewriteIfExpressions,
    evalEquationSafe,
    auditReadings,
    validateAiPatchStrict
  };
});
