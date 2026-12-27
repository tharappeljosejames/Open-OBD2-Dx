"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const sharedSrc = fs.readFileSync(path.join(ROOT, "shared", "audit-core.js"), "utf8");
const backendCopy = fs.readFileSync(path.join(ROOT, "backend", "audit-core.js"), "utf8");
assert.strictEqual(sharedSrc, backendCopy, "backend/audit-core.js must match shared/audit-core.js byte-for-byte");

const nodeCore = require(path.join(ROOT, "backend", "audit-engine.js"));

// Execute assets/index.html JS bundle inside a clean browser-like VM sandbox
const html = fs.readFileSync(path.join(ROOT, "assets", "index.html"), "utf8");
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
const els = new Map();
const makeEl = (id = "") => {
  const c = new Set();
  return {
    id, value: "", checked: false, textContent: "", innerHTML: "", style: {}, dataset: {},
    disabled: false, options: [], selectedIndex: 0, childNodes: [], firstChild: null,
    className: "",
    classList: { add: (x) => c.add(x), remove: (x) => c.delete(x), toggle: () => {}, contains: (x) => c.has(x) },
    addEventListener() {}, appendChild(x) { this.childNodes.push(x); }, removeChild() {}, remove() {},
    insertBefore(x) { this.childNodes.push(x); }, replaceChild() {}, cloneNode() { return makeEl(id); },
    querySelector() { return makeEl("qs"); }, querySelectorAll() { return []; }, add(o) { this.options.push(o); },
    click() {}, setAttribute() {}, getAttribute() { return ""; }
  };
};
const store = new Map();
const sb = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, performance: { now: () => Date.now() },
  TextDecoder, TextEncoder, Uint8Array, Array, Map, Set, Math, Date, JSON, Number, String, Boolean, RegExp, Error, Promise,
  parseInt, parseFloat, isNaN, isFinite,
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  navigator: { clipboard: { writeText: async () => {} } },
  location: { protocol: "https:", href: "https://appassets.androidplatform.net/" },
  requestAnimationFrame: (cb) => cb(), Option: function (t, v) { return { text: t, value: v }; },
  alert: () => {}, confirm: () => true, prompt: () => null,
  document: {
    hidden: false, addEventListener() {},
    documentElement: { setAttribute() {}, getAttribute: () => "dark" },
    body: { classList: { add() {}, remove() {}, toggle() {} } },
    getElementById: (id) => { if (!els.has(id)) els.set(id, makeEl(id)); return els.get(id); },
    createElement: (t) => makeEl(t),
    createDocumentFragment: () => ({ childNodes: [], appendChild(x) { this.childNodes.push(x); } }),
    querySelector: () => null, querySelectorAll: () => []
  }
};
sb.window = sb; sb.self = sb; sb.globalThis = sb; sb.isSecureContext = true;
vm.createContext(sb);
vm.runInContext(js.replace(/\ninit\(\);\s*$/, "\n"), sb);
sb.init();

const webCore = sb.PunchEvAuditCore;
assert.ok(webCore, "PunchEvAuditCore must be exposed inside assets/index.html");

// 1. Model table parity (all 12 models vs assets/index.html TATA_EV_MODELS)
const htmlModels = vm.runInContext("TATA_EV_MODELS", sb);
assert.strictEqual(nodeCore.TATA_EV_MODELS.length, 12, "Expected 12 models in SSOT");
assert.strictEqual(webCore.TATA_EV_MODELS.length, 12, "Expected 12 models in web bundle");
assert.strictEqual(htmlModels.length, 12, "Expected 12 models in assets/index.html");
for (let i = 0; i < 12; i++) {
  const nm = nodeCore.TATA_EV_MODELS[i];
  const wm = webCore.TATA_EV_MODELS[i];
  const hm = htmlModels[i];
  for (const field of ["id", "capKwh", "cells", "packVNom", "packVMin", "packVMax", "acKw", "dcKw", "verified", "calibrationStatus"]) {
    assert.strictEqual(nm[field], wm[field], `Node vs Web mismatch on ${nm.id}.${field}`);
    assert.strictEqual(nm[field], hm[field], `SSOT vs HTML mismatch on ${nm.id}.${field}`);
  }
}

const norm = (v) => JSON.parse(JSON.stringify(v));

// 2. Scrubber parity (quoted, unquoted, VIN, email, MAC, phone, API key, GPS)
const dirtyPayload = 'VIN MAT63123456789012 email user@example.com phone +91 9876543210 mac AA:BB:CC:DD:EE:FF gps 12.9716,77.5946 key sk-abcdefghijklmnop {"did":"F190","hex":"1234"} F18C: ABCD1234';
const ns = nodeCore.scrubDiagnosticText(dirtyPayload);
const ws = webCore.scrubDiagnosticText(dirtyPayload);
assert.deepStrictEqual(norm(ws), norm(ns), "Scrubber output must match identically between Node and WebView");
assert.strictEqual(ns.counts.secretDids, 2, "Expected both quoted and unquoted secret DIDs scrubbed");
assert.strictEqual(ns.counts.vin, 1);
assert.strictEqual(ns.counts.email, 1);
assert.strictEqual(ns.counts.phone, 1);
assert.strictEqual(ns.counts.mac, 1);
assert.strictEqual(ns.counts.gps, 1);
assert.strictEqual(ns.counts.key, 1);

// 3. Equation validator parity (incl. VECU:34AD zero-guard & injection fuzzing)
const eqCases = [
  ["A", "01", 1],
  ["A==0?0:A+256", "00", 0],
  ["A==0?0:A+256", "4E", 334],
  ["if(A==0;0;A+256)", "00", 0],
  ["if(A==0;0;A+256)", "4F", 335],
  ["(A*256+B)/10000", "BC4A", 4.8202],
  ["(A*256+B)/10-320", "0C89", 0.9]
];
for (const [eq, hex, expected] of eqCases) {
  const nVal = nodeCore.evalEquationSafe(eq, nodeCore.hexToBytes(hex));
  const wVal = webCore.evalEquationSafe(eq, webCore.hexToBytes(hex));
  assert.ok(Math.abs(nVal - expected) < 1e-6, `Node eq mismatch ${eq}`);
  assert.strictEqual(wVal, nVal, `Node vs Web eq mismatch ${eq}`);
}
for (const badExpr of [
  "process.exit(1)", "window.alert(1)", "A;B", "A==0?0:A;B", "A=99",
  "A++", "A--", "A.toString()", "(() => 1)()", "Function('return 1')()",
  "A[0]", "Math.pow(2,3)", "this.A", "globalThis"
]) {
  assert.throws(() => nodeCore.evalEquationSafe(badExpr, [1, 2, 3, 4]), `Node failed to block: ${badExpr}`);
  assert.throws(() => webCore.evalEquationSafe(badExpr, [1, 2, 3, 4]), `Web failed to block: ${badExpr}`);
}

// 4. Audit verdict parity across all 12 Tata.ev models
const sampleReadings = [
  { key: "BMS:3414", name: "BMS Insulation", eq: "GetBit(A,2)", val: 0, hex: "01" },
  { key: "VECU:3422", name: "HV SoH", eq: "A-6.5", val: 93.5, hex: "64" },
  { key: "VECU:34AD", name: "HV Busbar V", eq: "A", val: 78, hex: "4E" },
  { key: "VECU:34FD", name: "Brake 2", eq: "(A*256+B)*0.01", val: 482.02, hex: "BC4A" },
  { key: "VECU:34FF", name: "Brake 1", eq: "(A*256+B)*0.01", val: 499.11, hex: "C2F7" },
  { key: "BMS:3400", name: "Pack V", eq: "x", val: 339.5, hex: "0D43" },
  { key: "BMS:3415", name: "Max Cell", eq: "x", val: 3328, hex: "0D00" },
  { key: "BMS:3417", name: "Min Cell", eq: "x", val: 3325, hex: "0CFD" },
  { key: "BMS:3527", name: "Crash", eq: "A", val: 1, hex: "01" },
  { key: "VECU:3489", name: "Crash", eq: "A", val: 0, hex: "00" },
  { key: "VECU:3563", name: "Crash", eq: "A", val: 0, hex: "00" },
  { key: "BMS:353E", name: "Charge", eq: "x", val: 20386, hex: "00004FA2" },
  { key: "BMS:353F", name: "Discharge", eq: "x", val: 30463, hex: "000076FF" },
  { key: "BMS:3567", name: "Mapped Ah", eq: "x", val: 80691, hex: "00013B33" },
  { key: "MCU:0506", name: "Max Torque", eq: "(A*256+B)-510", val: 214, hex: "02D4" }
];
for (const m of nodeCore.TATA_EV_MODELS) {
  const nRes = nodeCore.auditReadings(sampleReadings, m.id);
  const wRes = webCore.auditReadings(sampleReadings, m.id);
  assert.deepStrictEqual(norm(wRes.counts), norm(nRes.counts), `Count mismatch for ${m.id}`);
  assert.deepStrictEqual(norm(wRes.patch), norm(nRes.patch), `Patch mismatch for ${m.id}`);
}

// 5. Phase 3 VECU:34AD 0x00 contactor-open guard check
const openUnguarded = nodeCore.auditReadings([
  { key: "BMS:3400", name: "Pack V", eq: "x", val: 335, hex: "0D16" },
  { key: "VECU:34AD", name: "HV Busbar V", eq: "A+256", val: 256, hex: "00" }
], "punch_ev_lr");
assert.ok(openUnguarded.issues.some((i) => i.key === "VECU:34AD" && i.severity === "crit"), "Unguarded 0x00->256V must alert crit");
assert.strictEqual(openUnguarded.patch.formulaOverrides[0]?.newEq, "A==0?0:A+256");

const openGuarded = nodeCore.auditReadings([
  { key: "BMS:3400", name: "Pack V", eq: "x", val: 335, hex: "0D16" },
  { key: "VECU:34AD", name: "HV Busbar V", eq: "A==0?0:A+256", val: 0, hex: "00" }
], "punch_ev_lr");
assert.ok(openGuarded.issues.some((i) => i.key === "VECU:34AD" && i.severity === "info" && /Contactor Open/i.test(i.reason)));
assert.ok(!openGuarded.issues.some((i) => i.key === "VECU:34AD" && i.severity === "crit"));

// 6. Phase 3 calibrationStatus strict (verified) vs informational (provisional) alerts
const mismatchReadings = [
  { key: "BMS:3400", name: "Pack V", eq: "x", val: 265, hex: "0A5A" },
  { key: "BMS:3415", name: "Max Cell", eq: "x", val: 3330, hex: "0D02" },
  { key: "BMS:3417", name: "Min Cell", eq: "x", val: 3320, hex: "0CF8" }
];
const verRes = nodeCore.auditReadings(mismatchReadings, "punch_ev_lr");
assert.ok(verRes.issues.some((i) => i.key === "BMS:3400" && i.severity === "warn" && /disagrees/.test(i.reason)));
const provModel = { ...nodeCore.getModel("nexon_ev_mr"), cells: 102 };
const provRes = nodeCore.auditReadings(mismatchReadings, provModel);
const provPackMismatch = provRes.issues.find((i) => i.key === "BMS:3400" && /disagrees/.test(i.reason));
assert.ok(provPackMismatch && provPackMismatch.severity === "info", "Provisional model mismatch must downgrade to info");

console.log("SSOT PARITY PASSED: 12 models (calibrationStatus), scrubber, evalEquationSafe (zero-guard + 14 fuzz blocks), 34AD contactor-open & auditReadings identical across Node and WebView.");
