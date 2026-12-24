// #5 Adapter Fingerprinting & Clone Guard + #7 Fixture Runner + #19 Custom PID CSV Importer
function fingerprintAdapter(atiResp, at1Resp) {
  const txt = `${atiResp || ""} ${at1Resp || ""}`.toUpperCase();
  if (/VLINKER|VGATE|STN2|STN1/.test(txt)) {
    return { tier: "pro", name: "vLinker / STN Chipset", delayMs: 25, mtu: 247, cloneRepair: false, warn: "" };
  }
  if (/OBDLINK|STN11/.test(txt)) {
    return { tier: "pro", name: "OBDLink (STN)", delayMs: 20, mtu: 247, cloneRepair: false, warn: "" };
  }
  if (/ELM327 V1\.5|PIC18F25K80/.test(txt)) {
    return { tier: "ok", name: "ELM327 v1.5 (Compatible)", delayMs: 55, mtu: 128, cloneRepair: false, warn: "" };
  }
  if (/ELM327 V1\.4/.test(txt)) {
    return { tier: "warn", name: "ELM327 v1.4 (Legacy/Clone Repair ON)", delayMs: 85, mtu: 64, cloneRepair: true, warn: "Enabled ELM327 v1.4 clone frame repair & extra delay." };
  }
  if (/ELM327 V2\.1/.test(txt) && !/STN|VGATE|OBDLINK/.test(txt)) {
    return { tier: "bad", name: "Suspected ELM327 v2.1 Clone", delayMs: 120, mtu: 64, cloneRepair: true, warn: "Low-cost v2.1 clones often drop ISO-TP multi-frames and misreport commands. vLinker MC/FD recommended." };
  }
  return { tier: "ok", name: txt.trim().slice(0, 40) || "Generic ELM327", delayMs: 65, mtu: 128, cloneRepair: false, warn: "" };
}

function repairCloneFrame(raw) {
  // Normalizes odd spacing, stray echo prompts, and SEARCHING... noise from v1.4/v2.1 clones
  return String(raw || "")
    .replace(/SEARCHING\.\.\./gi, "")
    .replace(/BUS INIT:\s*OK/gi, "")
    .replace(/STOPPED/gi, "")
    .replace(/\r/g, "\n")
    .split("\n")
    .map(l => l.trim())
    .filter(l => l && l !== ">")
    .join("\n");
}

function parseCustomPidCsv(csvText) {
  // Torque Pro / Car Scanner CSV format: Name,ShortName,ModeAndPID,Equation,Min,Max,Units,Header
  const lines = String(csvText || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const imported = [];
  const rejected = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && (/mode.?and.?pid|shortname|equation/i.test(line) || /\bpid\b.*\beq\b/i.test(line))) continue;
    const cols = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.replace(/^"|"$/g, "").trim());
    if (cols.length < 4) { rejected.push({ line: i + 1, reason: "Expected >=4 CSV columns" }); continue; }
    const [name, shortName, modePidRaw, eqRaw, minS, maxS, unit, header] = cols;
    const cmd = modePidRaw.replace(/\s+/g, "").toUpperCase();
    try {
      assertSafeCommand(cmd, false);
    } catch (e) {
      rejected.push({ line: i + 1, name, cmd, reason: `Safety block: ${e.message}` });
      continue;
    }
    if (!/^22[0-9A-F]{4}$/.test(cmd)) {
      rejected.push({ line: i + 1, name, cmd, reason: "Only read-only 0x22XXXX DIDs accepted" });
      continue;
    }
    const did = cmd.slice(2);
    if (typeof CAL_PRIVACY_EXCLUDE_DIDS !== "undefined" && CAL_PRIVACY_EXCLUDE_DIDS.has(did)) {
      rejected.push({ line: i + 1, name, cmd, reason: `Secret/privacy DID ${did} blocked` });
      continue;
    }
    const eqClean = String(eqRaw || "A").trim();
    try {
      const testVal = evalEquationSafe(eqClean, [10, 20, 30, 40]);
      if (typeof testVal !== "number" || !Number.isFinite(testVal)) throw new Error("Non-finite output");
    } catch (e) {
      rejected.push({ line: i + 1, name, cmd, reason: `Invalid equation: ${e.message}` });
      continue;
    }
    const ecuKey = Object.keys(ECUS).find(k => String(ECUS[k].tx || "").toUpperCase() === String(header || "").toUpperCase()) || "BMS";
    const parsedMin = minS !== undefined && minS !== "" && Number.isFinite(Number(minS)) ? Number(minS) : 0;
    const parsedMax = maxS !== undefined && maxS !== "" && Number.isFinite(Number(maxS)) ? Number(maxS) : 100;
    imported.push({
      ecu: ecuKey,
      did,
      name: name || shortName || `DID ${cmd}`,
      eq: eqClean,
      unit: unit || "",
      min: parsedMin,
      max: parsedMax,
      source: "csv_import"
    });
  }
  return { imported, rejected };
}

function runBuiltInFixtureSelfTest() {
  const results = [];
  const assertFx = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
  // 1. READY ATRV & noise rejection
  assertFx("ATRV READY 13.82V", parseAtrvVoltage("13.82V") === 13.82, "strict parse");
  const noiseOk = ["7F 22 31", "41 0C 1A F8", "NO DATA", "ERROR", "3.5V", "24.0V"].every(x => parseAtrvVoltage(x) === null);
  assertFx("ATRV NRC/CAN Noise Reject", noiseOk, "6/6 rejected");
  // 2. Auto-Hold 0/2 valueMap fixture
  const tmpId = "__fx_ah__";
  const fakeS = [tmpId, "Auto Hold", "Auto Hold", "Brake", "BCM", "4208", "A", 0, 2, "state"];
  state.userOverrides[tmpId] = { valueMap: { "0": "Inactive (Off)", "2": "Active (Hold)" } };
  const ahOk = formatHumanValue(fakeS, 0).text === "Inactive (Off)" && formatHumanValue(fakeS, 2).text === "Active (Hold)";
  delete state.userOverrides[tmpId];
  assertFx("Auto-Hold 0→2 ValueMap", ahOk, "0=Inactive, 2=Active");
  // 3. Adapter fingerprint
  assertFx("Adapter vLinker Detect", fingerprintAdapter("ELM327 v2.3", "vLinker MC-Android").tier === "pro", "25ms/MTU247");
  assertFx("Adapter Clone v2.1 Warn", fingerprintAdapter("ELM327 v2.1", "").tier === "bad", "flagged");
  // 4. Clone frame repair
  assertFx("Clone Frame Repair", repairCloneFrame("SEARCHING...\r\n41 0C 1A F8\r\n>").includes("41 0C 1A F8"), "cleaned");
  // 5. Custom CSV importer safety gate
  const csvRes = parseCustomPidCsv('Name,Short,PID,Eq,Min,Max,Unit,Header\nGood,G,223400,A*2,0,100,%,785\nBadWrite,B,2E340001,A,0,1,x,785');
  assertFx("CSV PID Safe Gate", csvRes.imported.length === 1 && csvRes.rejected.length === 1, "allowed 0x22, blocked 0x2E");
  return results;
}
