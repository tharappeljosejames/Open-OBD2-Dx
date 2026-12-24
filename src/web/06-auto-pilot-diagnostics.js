// ==========================================================================
// v5.4.1 AUTO-PILOT DIAGNOSTICS, LIVE COCKPIT SYNC, RICH NOTIFICATION FORMAT
// AND AUTOMATIC OUT-OF-RANGE ERROR FLAGGING + MANUAL FIX GUIDE
// 100% read-only & offline (never unlocks Expert Mode; guards 12V Aux)
// ==========================================================================

const LS_V54_AUTOPILOT = "punchev_v54_autopilot";
const VALID_AUTO_MODES = new Set(["everyday", "deep", "lab"]);

const v54AutoState = {
  enabled: true,
  scanMode: "lab",
  running: false,
  aborted: false,
  step: 0, // 0=idle, 1=sensors, 2=dtcs, 3=firmware, 4=live
  stepText: "Idle — connect Bluetooth to auto-scan & start live Cockpit polling.",
  lastError: null,
  lastCompletedAt: null,
  lastIssueRenderAt: 0,
  lastRollingPersistAt: 0,
  alertedCritKeys: new Set(),
  lastIssues: {
    crit: [],
    warn: [],
    verify: [],
    dtcs: [],
    all: [],
    counts: { crit: 0, warn: 0, verify: 0, totalAlerts: 0 }
  }
};

function v54LoadAutoPilotPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_V54_AUTOPILOT) || "null");
    if (raw && typeof raw === "object") {
      if (typeof raw.enabled === "boolean") v54AutoState.enabled = raw.enabled;
      if (typeof raw.scanMode === "string" && VALID_AUTO_MODES.has(raw.scanMode)) {
        v54AutoState.scanMode = raw.scanMode;
      }
    }
  } catch (_) {}
}

function v54SaveAutoPilotPrefs() {
  try {
    localStorage.setItem(LS_V54_AUTOPILOT, JSON.stringify({
      enabled: !!v54AutoState.enabled,
      scanMode: VALID_AUTO_MODES.has(v54AutoState.scanMode) ? v54AutoState.scanMode : "lab"
    }));
  } catch (_) {}
}

function v54FormatNotifTimestamp(dateObj) {
  const d = dateObj || new Date();
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const dd = String(d.getDate()).padStart(2, "0");
  const mon = months[d.getMonth()] || "Jan";
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return {
    shortStamp: `${dd} ${mon} ${hh}:${mm}`,
    fullStamp: `${dd} ${mon} ${yyyy} · ${hh}:${mm}:${ss}`
  };
}

function v54BuildNotifPayload(snap, statusOverride) {
  const t = typeof v54ResolveTelemetry === "function" ? v54ResolveTelemetry(snap) : (snap || {});
  const est = typeof v54EstimateRealisticRange === "function" ? v54EstimateRealisticRange(t.socPct) : { km: null };
  const { shortStamp, fullStamp } = v54FormatNotifTimestamp(new Date());
  const counts = v54AutoState.lastIssues?.counts || { crit: 0, warn: 0, verify: 0, totalAlerts: 0 };

  const socTxt = t.socPct != null && Number.isFinite(Number(t.socPct)) ? `${Math.round(Number(t.socPct))}%` : "--%";
  const auxVal = t.auxV ?? state.atrv;
  const auxTxt = auxVal != null && Number.isFinite(Number(auxVal)) ? `${Number(auxVal).toFixed(2)}V` : "--V";
  const kwTxt = t.powerKw != null && Number.isFinite(Number(t.powerKw))
    ? `${Number(t.powerKw) > 0 ? "+" : ""}${Number(t.powerKw).toFixed(1)} kW`
    : "-- kW";
  const rngTxt = est && est.km != null ? `~${est.km} km` : "-- km";
  const tempTxt = t.maxTempC != null && Number.isFinite(Number(t.maxTempC)) ? `${Math.round(Number(t.maxTempC))}°C` : "--°C";
  const dvTxt = t.cellSpreadMv != null && Number.isFinite(Number(t.cellSpreadMv)) ? `${Math.round(Number(t.cellSpreadMv))} mV` : "-- mV";
  const spdTxt = t.speedKmh != null && Number.isFinite(Number(t.speedKmh)) ? `${Math.round(Number(t.speedKmh))} km/h` : "0 km/h";

  const statusTxt = statusOverride
    || (v54AutoState.running ? v54AutoState.stepText
      : (state.mon && state.mon.running && !state.mon.paused) ? `Live Polling · Cycle #${state.mon.cycle}`
      : (state.mon && state.mon.running && state.mon.paused) ? "Polling Paused"
      : transport ? "Connected · Standby"
      : "Disconnected");

  const alertPart = counts.totalAlerts > 0
    ? `${counts.crit > 0 ? `${counts.crit} Crit` : ""}${counts.crit > 0 && counts.warn > 0 ? " · " : ""}${counts.warn > 0 ? `${counts.warn} Warn` : ""}`
    : "0 Issues";

  const title = counts.crit > 0
    ? `Punch.ev · SoC ${socTxt} · ${counts.crit} Critical Alert`
    : `Punch.ev · SoC ${socTxt} · 12V ${auxTxt}`;

  const shortParts = [`SoC ${socTxt}`, `12V ${auxTxt}`, kwTxt];
  if (counts.totalAlerts > 0) shortParts.push(`⚠ ${counts.totalAlerts}`);
  shortParts.push(shortStamp);
  const shortText = shortParts.join(" · ");

  const bigText = [
    `SoC: ${socTxt}  |  Range: ${rngTxt}  |  Power: ${kwTxt} (${spdTxt})`,
    `12V Aux: ${auxTxt}  |  Temp: ${tempTxt}  |  ΔV: ${dvTxt}`,
    `Checks: ${alertPart}${counts.verify > 0 ? ` (${counts.verify} verify)` : ""}  |  ${statusTxt}`,
    `Updated: ${fullStamp}`
  ].join("\n");

  return { title, shortText, bigText };
}
window.v54BuildNotifPayload = v54BuildNotifPayload;

// ==========================================================================
// AUTOMATIC ERROR / ANOMALY FLAGGING & PARKED-SAFE MANUAL FIX GUIDES
// ==========================================================================
function getManualFixGuide(sensor, val, assess, valMap) {
  const [id, fullName, plainTitle, cat, ecu, did, eq, vmin, vmax, unit] = sensor;
  const pfx = fullName.startsWith("[CALC]") ? fullName : fullName.split("]")[0] + "]";
  const num = Number(val);
  const unitStr = unit ? ` ${unit}` : "";

  if (pfx === "[DCDC 1317]" || pfx === "[DCDC 1312]" || pfx === "[BCM 7008]" || pfx === "[BMS 3492]") {
    return {
      why: assess?.note || `12V auxiliary reading (${num.toFixed(2)}${unitStr}) is low.`,
      steps: [
        "Turn the car to green READY mode (Park, foot on brake + Start) for 30–40 minutes so the DC-DC converter recharges the 12V battery.",
        "Temporarily unplug aftermarket dashcams, OBD splitters, or USB chargers to rule out parasitic drain.",
        "With the car OFF, check the 12V battery 10 mm negative terminal clamp for looseness or corrosion.",
        "If READY voltage stays below 13.4 V or resting voltage keeps dropping below 12.2 V overnight, load-test/replace the 12V battery or inspect the DC-DC converter."
      ]
    };
  }
  if (pfx === "[BMS 34D5]") {
    return {
      why: assess?.note || `Cell voltage spread (${Math.round(num)} mV) is elevated.`,
      steps: [
        "Check cell balance at rest (current within ±5 A and SoC between 20–95%). High spread near 99–100% or hard acceleration can be normal for LFP.",
        "Perform 2–3 uninterrupted slow AC charges to 100% (15 A / 3.3 kW or 7.2 kW) so the BMS finishes top-balancing.",
        "If resting spread stays above 75 mV after slow balancing, export JSON/CSV + Freeze Frame logs and book a Tata EV battery pack check."
      ]
    };
  }
  if (pfx === "[BMS 3415]") {
    return {
      why: assess?.note || `Highest cell voltage (${Math.round(num)} mV) approached or exceeded the 3,650 mV LFP ceiling.`,
      steps: [
        "Stop charging immediately if voltage stays ≥3,670 mV.",
        "Let the car rest for 15–20 minutes and re-scan to confirm the charger tapered cleanly.",
        "Try a different AC charger if the fault repeats; persistent >3,670 mV requires BMS inspection at Tata EV SC."
      ]
    };
  }
  if (pfx === "[BMS 3417]") {
    return {
      why: assess?.note || `Lowest cell voltage (${Math.round(num)} mV) is near or below the safe floor.`,
      steps: [
        "Plug into an AC charger immediately if below 2,800 mV (or <3,050 mV at rest).",
        "Avoid hard acceleration or highway speed pushes until SoC recovers above 25%.",
        "Complete one uninterrupted 100% slow AC charge so the BMS recalibrates low-end SoC."
      ]
    };
  }
  if (pfx === "[BMS 3409]" || pfx === "[BMS 3410]" || pfx === "[BMS 3411]") {
    const hot = num >= 40;
    return {
      why: assess?.note || `Battery thermal reading (${num.toFixed(1)}${unitStr}) is outside ideal band.`,
      steps: hot ? [
        "Pause DC fast charging and park in shade to let pack temperature fall below 39 °C.",
        "Leave cabin A/C ON in READY mode so the battery chiller solenoid circulates cooled refrigerant.",
        "When cool and parked, visually inspect front radiator fins for debris and check the BCS coolant reservoir level.",
        "If coolant level is low or fan/pump stays off while hot, have Tata EV SC inspect the cooling loop."
      ] : [
        "Avoid high-power DC fast charging while cells are below 10 °C (regen and charge power will taper naturally).",
        "Use a brief slow AC charge or gentle city driving to warm the pack smoothly."
      ]
    };
  }
  if (pfx === "[BMS 340B]") {
    return {
      why: assess?.note || `Minimum cell temperature (${num.toFixed(1)} °C) is cold.`,
      steps: [
        "Avoid DC fast charging while cell temperature is ≤0 °C; use slow AC charging to gently warm cells.",
        "Expect temporarily reduced regen and acceleration until the pack warms above 10 °C."
      ]
    };
  }
  if (pfx === "[BMS 3413]" || pfx === "[VECU 35A2]") {
    return {
      why: assess?.note || `High-voltage insulation resistance (${Math.round(num)} kΩ) is below the safe margin.`,
      steps: [
        "Do NOT touch orange HV cables or attempt DIY high-voltage disassembly.",
        "Avoid water crossings and pressure-washing the underbody or charging bay.",
        "Safely check passenger footwell dampness / A/C drain flow outside (a choked A/C drain soaking the PTC heater is a known monsoon cause).",
        "Schedule a warranty insulation resistance test (kΩ/MΩ) & PTC/harness inspection at an EV-certified Tata Service Center."
      ]
    };
  }
  if (pfx === "[VECU 34F5]" || pfx === "[VECU 34F6]" || pfx === "[VECU 3470]" || pfx === "[VECU 3471]") {
    const isDc = pfx === "[VECU 3470]" || pfx === "[VECU 3471]";
    return {
      why: assess?.note || `Charging port pin temperature (${Math.round(num)} °C) is too warm.`,
      steps: isDc ? [
        "Stop DC fast charging immediately if pin temp reaches ≥80 °C.",
        "Inspect the CCS2 gun latch and vehicle inlet for dust, moisture, bent pins, or loose locking.",
        "Switch to a different charger station or slow AC charging until inspected."
      ] : [
        "Stop AC charging immediately if pin temp reaches ≥75 °C.",
        "Unplug and inspect the 16 A wall socket/plug for scorch marks, loose contacts, or heat damage — never use undersized extension cords.",
        "Verify proper earthing and switch to a dedicated 16 A socket or lower-amperage EVSE."
      ]
    };
  }
  if (pfx === "[MCU 0515]" || pfx === "[MCU 0516]" || pfx === "[VECU 3472]" || pfx === "[VECU 3473]") {
    return {
      why: assess?.note || `Drive unit / inverter temperature (${Math.round(num)} °C) is elevated.`,
      steps: [
        "Ease off heavy acceleration, switch to Eco mode, and avoid steep climbs until temps drop.",
        "Park safely in READY mode for 5–10 minutes so the traction coolant pump & radiator fan keep circulating.",
        "When cold, visually check the motor/inverter (TCS) coolant tank level and clear leaves/mud from the radiator grille."
      ]
    };
  }
  if (pfx === "[OBC 1106]" || pfx === "[OBC 1100]") {
    return {
      why: assess?.note || `AC mains supply (${num.toFixed(1)}${unitStr}) is outside ideal grid tolerance.`,
      steps: [
        "Pause charging during brownouts, generator surges, or unstable mains frequency (nominal 230 V / 50 Hz).",
        "Have an electrician verify Neutral-to-Earth voltage (<2 V) and dedicated 16 A MCB/RCCB wiring.",
        "Test on a different wall outlet/circuit to rule out site wiring drops."
      ]
    };
  }
  if (pfx === "[BMS 3565]" || pfx === "[VECU 3560]") {
    return {
      why: assess?.note || `Critical HV safety flag reported.`,
      steps: [
        pfx === "[VECU 3560]"
          ? "SAFETY FIRST: If thermal runaway or smoke/odor is present, park safely, exit the vehicle immediately, and move well away."
          : "Do NOT drive while the HVIL safety interlock loop reports open.",
        "Do NOT touch any orange HV components or covers.",
        "Call Tata.ev roadside assistance / EV-certified Service Center and share the exported Snapshot report."
      ]
    };
  }
  if (pfx === "[BMS 340D]" || pfx === "[VECU 34C6]" || pfx === "[DCDC 1326]" || pfx === "[VECU 34F9]") {
    return {
      why: assess?.note || `Active ECU fault or warning flag detected.`,
      steps: [
        "Park safely and capture Freeze Frame / Snapshot logs before clearing any codes.",
        "Check the DTCs tab for exact fault codes (step 2 of Auto-Pilot already scanned core ECUs).",
        "Verify 12V Aux voltage (>12.4 V resting / ~13.8–14.4 V in READY) — weak 12V often triggers phantom EV faults.",
        "Try one clean power cycle (OFF → lock for 5 min → READY). If the warning returns, visit Tata EV SC with the exported report."
      ]
    };
  }
  if (pfx === "[VECU 3468]") {
    return {
      why: assess?.note || `Brake booster vacuum (${Math.round(num)} kPa) is weaker than expected.`,
      steps: [
        "Test brake pedal feel at low speed in a safe area before driving on traffic roads.",
        "Leave car in READY mode parked and listen for the electric vacuum pump cycling.",
        "If pedal feels stiff or vacuum stays weak, avoid driving and book an immediate brake booster inspection."
      ]
    };
  }
  if (pfx === "[PEPS 5296]") {
    return {
      why: assess?.note || "Smart key fob battery is low.",
      steps: [
        "Replace the CR2032 coin cell inside your smart key fob.",
        "Until replaced, hold the fob near the backup start sensor if passive start fails."
      ]
    };
  }
  if (id === 280 || id === 281 || id === 282 || id === 283 || id === 850 || id === 851 || id === 852 || id === 853 || id === 854 || id === 855) {
    return {
      why: `${plainTitle} currently reports OPEN.`,
      steps: [
        "Physically check and firmly re-latch the indicated door, bonnet, or tailgate.",
        "If physically closed yet still showing OPEN, inspect the door latch micro-switch/connector for dirt or moisture."
      ]
    };
  }
  const lowHigh = num < vmin ? `below expected ${vmin}${unitStr}` : num > vmax ? `above expected ${vmax}${unitStr}` : `outside nominal range (${vmin}–${vmax}${unitStr})`;
  return {
    why: assess?.note || `Measured ${num.toFixed(2)}${unitStr}, which is ${lowHigh}.`,
    steps: [
      "Verify the car is parked in green READY mode (weak 12V or sleeping ECU can cause bogus readings) and re-scan once.",
      "Inspect the related subsystem connector, fuse, or fluid level only if safe and non-HV (never touch orange cables).",
      "If the vehicle drives normally with zero DTCs, verify whether your firmware trim uses a different scaling in Sensor Inspector → Override Editor.",
      "If repeatable alongside a warning lamp or DTC, export the Snapshot + DTC log for a Tata EV Service Center check."
    ]
  };
}

function getWatchdogFixSteps(ruleName) {
  const n = String(ruleName || "").toUpperCase();
  if (n.includes("12V") || n.includes("ELECTRICAL")) {
    return [
      "Keep car in READY mode for 30–40 min to top up 12V via DC-DC, and disconnect dashcam/OBD parasitic loads.",
      "Check HV insulation (BMS 3413) for moisture/PTC dampness — do NOT touch orange HV cables."
    ];
  }
  if (n.includes("HEAT") || n.includes("COOL")) {
    return [
      "Pause fast charging, park in shade, run A/C to engage battery chiller, and check BCS/TCS coolant reservoir levels when cold."
    ];
  }
  if (n.includes("OVER-CHARGE")) {
    return ["Stop charging immediately, let pack rest 15–20 min, and verify BMS tapers cleanly below 3,655 mV."];
  }
  if (n.includes("LOW-VOLTAGE") || n.includes("LOW-BATTERY")) {
    return ["Plug into an AC charger soon, avoid hard acceleration, and run a 100% slow AC calibration charge."];
  }
  return [
    "Re-check at rest (current within ±5 A, SoC 20–95%). Perform 2–3 uninterrupted slow AC 100% balance charges.",
    "Export Snapshot JSON/CSV + Freeze Frame if warnings repeat across consecutive drives."
  ];
}

function collectDetectedIssues(valMap, wds, atrv) {
  const crit = [], warn = [], verify = [], dtcs = [];
  const seenKeys = new Set();

  // 1) Active / Pending / Historical DTCs
  const scanned = Array.isArray(state.scannedDtcs) ? state.scannedDtcs : [];
  for (const d of scanned) {
    if (!d || d.isEmpty) continue;
    const isAct = ((Number(d.st) || 0) & 0x05) !== 0;
    const g = typeof buildDtcGuidance === "function"
      ? buildDtcGuidance(d)
      : { severity: isAct ? "Caution" : "Historical", sevCls: isAct ? "dtc-sev-warn" : "dtc-sev-info", causes: [], nextSteps: ["Capture Freeze Frame and inspect live data."], remedies: [], sensorsToCheck: [] };
    const code = `${d.ecu} ${d.base || d.code || ""}${d.ftb ? "(" + d.ftb + ")" : ""}`.trim();
    const issueKey = `dtc:${d.ecu}:${d.base || d.code || ""}:${d.ftb || "00"}`;
    if (seenKeys.has(issueKey)) continue;
    seenKeys.add(issueKey);
    const sev = isAct ? (g.sevCls === "dtc-sev-crit" ? "crit" : "warn") : "verify";
    const item = {
      key: issueKey,
      kind: "dtc",
      sev,
      badge: isAct ? (sev === "crit" ? "CRITICAL DTC" : "ACTIVE DTC") : "HIST DTC",
      title: `${code} · ${d.desc || "Diagnostic Trouble Code"}`,
      valueTxt: `Status 0x${(Number(d.st) || 0).toString(16).toUpperCase().padStart(2, "0")}`,
      rangeTxt: isAct ? "Active / Pending" : "Stored / Historical",
      why: (g.causes && g.causes[0]) || g.ftbDetail || "Reported by ECU fault memory.",
      steps: [...(g.nextSteps || []), ...(g.remedies || []).slice(0, 1)].slice(0, 5),
      sensorId: null,
      ecu: d.ecu
    };
    dtcs.push(item);
    if (sev === "crit") crit.push(item);
    else if (sev === "warn") warn.push(item);
    else verify.push(item);
  }

  // 2) Safety Watchdogs
  const effWds = wds || state.currentSnap?.watchdogs;
  if (effWds && Array.isArray(effWds.rules)) {
    for (const r of effWds.rules) {
      if (!r || (r.level !== "err" && r.level !== "warn")) continue;
      const issueKey = `wd:${r.n}`;
      if (seenKeys.has(issueKey)) continue;
      seenKeys.add(issueKey);
      const sev = r.level === "err" ? "crit" : "warn";
      const item = {
        key: issueKey,
        kind: "watchdog",
        sev,
        badge: sev === "crit" ? "SAFETY ALERT" : "WATCHDOG",
        title: r.n,
        valueTxt: r.label || (sev === "crit" ? "Action Needed" : "Check Soon"),
        rangeTxt: "Safety rule",
        why: r.msg || "Watchdog threshold exceeded.",
        steps: getWatchdogFixSteps(r.n),
        sensorId: null,
        ecu: "BMS"
      };
      if (sev === "crit") crit.push(item);
      else warn.push(item);
    }
  }

  // 3) Out-of-range / assessed Sensor Readings
  const vm = valMap || (state.currentSnap && typeof buildValMapFromSnap === "function" ? buildValMapFromSnap(state.currentSnap) : new Map());
  const sourceValues = (Array.isArray(state.currentSnap?.values) && state.currentSnap.values.length)
    ? state.currentSnap.values
    : [];

  for (const row of sourceValues) {
    if (!row || !Number.isFinite(row.val)) continue;
    const s = typeof sensorMapEntry === "function" ? sensorMapEntry(row.id) : null;
    if (!s) continue;
    const [id, fullName, plainTitle, cat, ecu, did, eq, vmin, vmax, unit] = s;
    const a = typeof assessReading === "function" ? assessReading(s, row.val, vm) : { cls: "ok", badge: "Normal", note: null };
    const isWl = typeof WATCHLIST !== "undefined" && WATCHLIST.has(ecu + ":" + did);

    let sev = null;
    if (a.cls === "err") sev = "crit";
    else if (a.cls === "warn") sev = "warn";
    else if (a.cls === "info" && (a.badge === "Scale Unconfirmed" || a.badge === "Polarity Unverified")) sev = "verify";

    if (!sev) continue;
    if (isWl && a.badge === "Outside Typical") {
      sev = "verify";
    }

    const issueKey = `sensor:${id}`;
    if (seenKeys.has(issueKey)) continue;
    seenKeys.add(issueKey);

    const fmtVal = typeof formatHumanValue === "function"
      ? formatHumanValue(s, row.val).text
      : `${Number(row.val).toFixed(2)}${unit ? " " + unit : ""}`;

    const guide = sev === "verify" && isWl
      ? {
          why: a.note || `Watchlist register ${ecu} 0x${did} decoded outside typical ${vmin}–${vmax}${unit ? " " + unit : ""} — may be firmware scaling rather than a fault.`,
          steps: [
            "Open Sensor Inspector to check raw hex bytes while changing state (e.g., parked vs READY).",
            "Do NOT treat unconfirmed watchlist readings as critical hardware faults unless corroborated by a DTC or dashboard lamp.",
            "Adjust scaling safely in Sensor Inspector → Override Editor if your firmware trim differs."
          ]
        }
      : getManualFixGuide(s, row.val, a, vm);

    const item = {
      key: issueKey,
      kind: "sensor",
      sev,
      badge: sev === "verify" ? "VERIFY FORMULA" : (a.badge || (sev === "crit" ? "CRITICAL" : "OUT OF RANGE")).toUpperCase(),
      title: `${plainTitle || fullName} (${ecu} ${did})`,
      valueTxt: fmtVal,
      rangeTxt: `${vmin}–${vmax}${unit ? " " + unit : ""}`,
      why: guide.why,
      steps: guide.steps,
      sensorId: id,
      ecu
    };
    if (sev === "crit") crit.push(item);
    else if (sev === "warn") warn.push(item);
    else verify.push(item);
  }

  // Also flag low live 12V adapter voltage even if DCDC 1317 wasn't scanned yet
  const liveAtrv = atrv ?? state.atrv;
  if (liveAtrv != null && Number.isFinite(Number(liveAtrv)) && Number(liveAtrv) < (state.auxWarnV || 12.4)) {
    const key = "atrv:low";
    if (!seenKeys.has(key) && !seenKeys.has("sensor:239") && !warn.some(x => /12V/i.test(x.title)) && !crit.some(x => /12V/i.test(x.title))) {
      const sev = Number(liveAtrv) <= 11.4 ? "crit" : "warn";
      const item = {
        key,
        kind: "aux",
        sev,
        badge: sev === "crit" ? "12V CRITICAL" : "12V LOW",
        title: "Adapter 12V Aux Voltage (ATRV)",
        valueTxt: `${Number(liveAtrv).toFixed(2)} V`,
        rangeTxt: `≥ ${(state.auxWarnV || 12.4).toFixed(1)} V`,
        why: "Low 12V battery voltage can cause phantom EV alerts or stop diagnostics to protect starting.",
        steps: [
          "Put the car in green READY mode (Park, brake + Start) for 30–40 min so the DC-DC converter recharges the 12V battery.",
          "Unplug aftermarket dashcams/splitters and check the 10 mm negative terminal bolt when OFF."
        ],
        sensorId: null,
        ecu: "DCDC"
      };
      if (sev === "crit") crit.push(item);
      else warn.push(item);
    }
  }

  const all = [...crit, ...warn, ...verify];
  const counts = {
    crit: crit.length,
    warn: warn.length,
    verify: verify.length,
    totalAlerts: crit.length + warn.length
  };
  return { crit, warn, verify, dtcs, all, counts };
}
window.collectDetectedIssues = collectDetectedIssues;

function formatIssueCopyText(item) {
  return [
    `[${item.badge}] ${item.title}`,
    `Reading: ${item.valueTxt} | Expected: ${item.rangeTxt}`,
    `Why flagged: ${item.why}`,
    "Manual Fix Steps:",
    ...(item.steps || []).map((st, i) => `${i + 1}. ${st}`)
  ].join("\n");
}

function updateCockpitIssueBadge(counts) {
  const badge = $("aaIssueBadge");
  if (!badge) return;
  const c = counts || v54AutoState.lastIssues?.counts || { crit: 0, warn: 0, totalAlerts: 0 };
  if (c.crit > 0) {
    badge.className = "aa-issue-badge crit";
    badge.textContent = `⚠ ${c.crit} Crit${c.warn ? ` · ${c.warn} Warn` : ""}`;
  } else if (c.warn > 0) {
    badge.className = "aa-issue-badge warn";
    badge.textContent = `⚠ ${c.warn} Warn`;
  } else {
    badge.className = "aa-issue-badge";
    badge.textContent = "✓ Healthy";
  }
}

function renderAutoPilotUi() {
  const card = $("autoPilotCard");
  if (!card) return;
  const chk = $("chkAutoPilot");
  if (chk) chk.checked = !!v54AutoState.enabled;
  const sel = $("selAutoMode");
  if (sel) sel.value = v54AutoState.scanMode;

  const pill = $("apStatePill");
  const monLive = !!(state.mon && state.mon.running && !state.mon.paused);
  if (pill) {
    if (v54AutoState.running) {
      pill.textContent = `Running ${v54AutoState.step}/4`;
      pill.className = "pill info";
    } else if (monLive) {
      pill.textContent = `Live · #${state.mon.cycle}`;
      pill.className = "pill ok";
    } else if (v54AutoState.lastError) {
      pill.textContent = "Needs Check";
      pill.className = "pill warn";
    } else {
      pill.textContent = transport ? "Ready" : "Idle";
      pill.className = "pill";
    }
  }
  if ($("apStatusTxt")) $("apStatusTxt").textContent = v54AutoState.stepText;

  const stepsWrap = $("apSteps");
  if (stepsWrap) {
    const defs = [
      [1, "1. All Sensors"],
      [2, "2. DTC Scan"],
      [3, "3. Firmware"],
      [4, "4. Live Poll"]
    ];
    stepsWrap.innerHTML = defs.map(([idx, lbl]) => {
      let cls = "ap-step";
      if (v54AutoState.running && v54AutoState.step === idx) cls += " act";
      else if (v54AutoState.step > idx || (idx === 4 && monLive)) cls += " done";
      else if (!v54AutoState.running && v54AutoState.lastError && v54AutoState.step === idx) cls += " err";
      return `<span class="${cls}">${esc(lbl)}</span>`;
    }).join("");
  }

  if ($("btnApRunNow")) $("btnApRunNow").disabled = !transport || v54AutoState.running;
  if ($("btnApStop")) $("btnApStop").disabled = !v54AutoState.running && !(state.mon && state.mon.running);
}

function renderAutoDiagnosticsCard(allowAlerts = false) {
  const vm = state.currentSnap && typeof buildValMapFromSnap === "function"
    ? buildValMapFromSnap(state.currentSnap)
    : new Map();
  const issues = collectDetectedIssues(vm, state.currentSnap?.watchdogs, state.atrv);
  v54AutoState.lastIssues = issues;
  v54AutoState.lastIssueRenderAt = Date.now();
  updateCockpitIssueBadge(issues.counts);

  // Trigger a single native alert per newly detected critical issue on live connections
  if (allowAlerts && typeof isLiveConn === "function" && isLiveConn() && !state.currentSnap?._isReplay) {
    for (const item of issues.crit) {
      if (!v54AutoState.alertedCritKeys.has(item.key)) {
        v54AutoState.alertedCritKeys.add(item.key);
        if (typeof v54PostNativeAlert === "function") {
          v54PostNativeAlert(
            "auto_crit_" + item.key,
            `${item.badge}: ${item.title}`,
            `${item.valueTxt} (expected ${item.rangeTxt}). ${item.steps?.[0] || item.why}`,
            true
          );
        }
      }
    }
  }

  const body = $("autoIssuesBody");
  const sum = $("autoIssuesSummary");
  if (!body || !sum) return;

  const hasData = !!(state.currentSnap?.values?.length) || (Array.isArray(state.scannedDtcs) && state.scannedDtcs.length > 0);
  if (!hasData) {
    sum.innerHTML = `<span class="pill">Waiting for first scan</span>`;
    body.innerHTML = `<div style="font-size:12px;color:var(--dim);">Connect Bluetooth (or tap <strong>Try Demo Car</strong>) to automatically scan all sensors, DTCs, and highlight out-of-range values with manual fix steps.</div>`;
    return;
  }

  const c = issues.counts;
  sum.innerHTML = [
    `<span class="pill ${c.crit > 0 ? "err" : "ok"}">${c.crit} Critical</span>`,
    `<span class="pill ${c.warn > 0 ? "warn" : ""}">${c.warn} Warning</span>`,
    `<span class="pill info">${c.verify} Verify Formula</span>`
  ].join("");

  if (!issues.all.length) {
    body.innerHTML = `<div class="banner ok" style="margin:0;">All scanned sensors, safety watchdogs, and DTC checks are within normal range.</div>`;
    return;
  }

  const autoOpenCount = issues.all.length <= 5 ? 3 : 2;
  body.innerHTML = `<div class="issue-list">` + issues.all.map((item, idx) => {
    const pillCls = item.sev === "crit" ? "err" : item.sev === "warn" ? "warn" : "info";
    const openAttr = (item.sev !== "verify" && idx < autoOpenCount) ? " open" : "";
    const inspectBtn = item.sensorId != null
      ? `<button type="button" class="btn xs info" data-issue-inspect="${item.sensorId}">Inspect Live ↗</button>`
      : "";
    return `<details class="issue-item ${item.sev}"${openAttr}>` +
      `<summary>` +
        `<div>` +
          `<span>${esc(item.title)}</span>` +
          `<div class="issue-meta">Reading: <strong>${esc(item.valueTxt)}</strong> · Expected: ${esc(item.rangeTxt)}</div>` +
        `</div>` +
        `<span class="pill ${pillCls}">${esc(item.badge)}</span>` +
      `</summary>` +
      `<div class="issue-body">` +
        `<div><strong>Why flagged:</strong> ${esc(item.why)}</div>` +
        `<div style="margin-top:5px;"><strong>Manual Fix Steps (Parked-Safe):</strong></div>` +
        `<ul>${(item.steps || []).map(st => `<li>${esc(st)}</li>`).join("")}</ul>` +
        `<div class="btn-row" style="margin-top:6px;">` +
          inspectBtn +
          `<button type="button" class="btn xs" data-issue-copy="${idx}">Copy Fix Steps</button>` +
        `</div>` +
      `</div>` +
    `</details>`;
  }).join("") + `</div>`;

  body.querySelectorAll("[data-issue-inspect]").forEach(b => b.addEventListener("click", () => {
    const sid = Number(b.dataset.issueInspect);
    if (Number.isInteger(sid) && typeof openSensorInspector === "function") openSensorInspector(sid);
  }));
  body.querySelectorAll("[data-issue-copy]").forEach(b => b.addEventListener("click", () => {
    const item = issues.all[Number(b.dataset.issueCopy)];
    if (item && typeof copyText === "function") {
      copyText(formatIssueCopyText(item));
      if (typeof showToast === "function") showToast("Manual fix steps copied", 1800);
    }
  }));
}
window.renderAutoDiagnosticsCard = renderAutoDiagnosticsCard;

// ==========================================================================
// LIVE MONITOR -> DIGITAL COCKPIT, ANDROID AUTO, NOTIFICATION & ANOMALY SYNC
// ==========================================================================
window.__v54OnMonitorTick = function (valMap, v12, wds) {
  if (!transport) return;
  if (v12 != null && Number.isFinite(Number(v12))) state.atrv = Number(v12);

  const lv = state.mon?.lastVals;
  const lh = state.mon?.lastHex;
  const baseValues = Array.isArray(state.currentSnap?.values) ? state.currentSnap.values : [];
  const byId = new Map();
  for (const row of baseValues) {
    if (row && Number.isInteger(row.id) && Number.isFinite(row.val)) byId.set(row.id, row);
  }
  if (lv && typeof lv.entries === "function") {
    for (const [id, val] of lv.entries()) {
      if (Number.isInteger(id) && Number.isFinite(val)) {
        byId.set(id, { id, val, hex: (lh && lh.get(id)) || byId.get(id)?.hex || "" });
      }
    }
  }

  if (!state.currentSnap) {
    state.currentSnap = {
      id: Date.now(),
      isoTime: new Date().toISOString(),
      localTime: new Date().toLocaleString(),
      mode: state.mode || "live",
      source: state.deviceName || "Live Monitor",
      durS: 0,
      atrv: state.atrv,
      aborted: false,
      health: { score: null, cls: "ok", headline: "Live Polling Active", desc: "" },
      watchdogs: wds || null,
      ecuStates: { ...(state.ecuStates || {}) },
      stats: { okSensors: byId.size, okDids: 0, skipCnt: 0, errCnt: 0 },
      values: [...byId.values()]
    };
  } else {
    state.currentSnap.values = [...byId.values()];
    if (state.atrv != null) state.currentSnap.atrv = state.atrv;
    state.currentSnap.updatedAtMs = Date.now();
    state.currentSnap.localTime = new Date().toLocaleString();
    if (state.currentSnap.stats) state.currentSnap.stats.okSensors = byId.size;
  }

  const fullVm = typeof buildValMapFromSnap === "function" ? buildValMapFromSnap(state.currentSnap) : (valMap || new Map());
  const effWds = (typeof evaluateWatchdogs === "function")
    ? evaluateWatchdogs(fullVm, state.currentSnap.atrv)
    : (wds || state.currentSnap.watchdogs);
  if (effWds) state.currentSnap.watchdogs = effWds;

  if (!Array.isArray(state.currentDecoded) || state.currentDecoded.length < SENSORS.length) {
    state.currentDecoded = new Array(SENSORS.length);
  }
  if (lv && typeof lv.entries === "function") {
    for (const [id, val] of lv.entries()) {
      if (Number.isInteger(id) && id >= 0 && id < state.currentDecoded.length && Number.isFinite(val)) {
        state.currentDecoded[id] = { id, status: "OK", val, hex: (lh && lh.get(id)) || "", nrc: null };
      }
    }
  }

  try { if (typeof syncVeh360FromDecoded === "function") syncVeh360FromDecoded(state.currentDecoded); } catch (_) {}
  try { if (typeof renderAaCockpit === "function") renderAaCockpit(); } catch (_) {}
  try { if (typeof syncCarTelemetryToNative === "function") syncCarTelemetryToNative(); } catch (_) {}

  const now = Date.now();
  const shouldPersistRoll = (now - v54AutoState.lastRollingPersistAt) >= 30000;
  if (shouldPersistRoll) v54AutoState.lastRollingPersistAt = now;
  try {
    if (typeof v54RecordRollingSample === "function") {
      v54RecordRollingSample(state.currentSnap, shouldPersistRoll && typeof isLiveConn === "function" && isLiveConn());
    }
  } catch (_) {}
  try {
    if (typeof v54CheckVoiceAlarms === "function") v54CheckVoiceAlarms(state.currentSnap);
    else if (typeof v54PushLiveNotif === "function") v54PushLiveNotif(state.currentSnap, false);
  } catch (_) {}
  try {
    const t = typeof v54ResolveTelemetry === "function" ? v54ResolveTelemetry(state.currentSnap) : {};
    if (typeof v54UpdatePerfTimer === "function") v54UpdatePerfTimer(t.speedKmh, t.powerKw);
  } catch (_) {}

  if (now - v54AutoState.lastIssueRenderAt >= 1200) {
    renderAutoDiagnosticsCard(true);
  }
  v54AutoState.step = 4;
  v54AutoState.stepText = `Live Polling · Cycle #${state.mon?.cycle || 1} (${byId.size} sensors synced)`;
  renderAutoPilotUi();
};

// ==========================================================================
// AUTOMATIC POST-CONNECT PIPELINE (NOTIF -> ALL SENSORS -> DTCS -> FW -> LIVE)
// ==========================================================================
window.__v54StopAutoPipeline = function (reason) {
  v54AutoState.aborted = true;
  v54AutoState.running = false;
  v54AutoState.step = 0;
  v54AutoState.lastError = null;
  v54AutoState.stepText = reason || (transport ? "Stopped · tap Run Full Auto Now or Start Live." : "Idle — connect Bluetooth to auto-scan & start live Cockpit polling.");
  renderAutoPilotUi();
};

window.__v54OnBtConnected = function () {
  v54AutoState.alertedCritKeys.clear();
  try {
    if (typeof isAndroidBridge === "function" && isAndroidBridge() && typeof window.AndroidBridge.setKeepAliveService === "function") {
      window.AndroidBridge.setKeepAliveService(true);
      if (typeof syncV54FgToggleLabel === "function") setTimeout(syncV54FgToggleLabel, 350);
    }
  } catch (_) {}
  if (typeof v54PushLiveNotif === "function") v54PushLiveNotif(state.currentSnap, true);
  if (v54AutoState.enabled) {
    setTimeout(() => { window.runAutoConnectPipeline({ force: false }); }, 150);
  } else {
    v54AutoState.stepText = "Connected · Auto-Scan is OFF (tap Run Full Auto Now to scan & start Live).";
    renderAutoPilotUi();
  }
};

window.runAutoConnectPipeline = async function (opts = {}) {
  if (!transport) return { started: false, reason: "disconnected" };
  if (v54AutoState.running) return { started: false, reason: "busy" };
  if (!opts.force && !v54AutoState.enabled) return { started: false, reason: "disabled" };

  if (state.mon && state.mon.running && typeof stopMonitor === "function") {
    await stopMonitor(false, "Restarting full auto-diagnostic scan...");
  }
  if (!transport) return { started: false, reason: "disconnected" };

  v54AutoState.running = true;
  v54AutoState.aborted = false;
  v54AutoState.lastError = null;

  const pushStep = (msg) => {
    v54AutoState.stepText = msg;
    renderAutoPilotUi();
    try {
      if (isAndroidBridge() && typeof window.v54BuildNotifPayload === "function" && typeof window.AndroidBridge.updateLiveNotificationRich === "function") {
        const p = window.v54BuildNotifPayload(state.currentSnap, msg);
        window.AndroidBridge.updateLiveNotificationRich(p.title, p.shortText, p.bigText);
      } else if (typeof v54PushLiveNotif === "function") {
        v54PushLiveNotif(state.currentSnap, true);
      }
    } catch (_) {}
  };

  try {
    // Ensure persistent notification is running on Android APK
    try {
      if (typeof isAndroidBridge === "function" && isAndroidBridge() && typeof window.AndroidBridge.setKeepAliveService === "function") {
        window.AndroidBridge.setKeepAliveService(true);
        if (typeof syncV54FgToggleLabel === "function") setTimeout(syncV54FgToggleLabel, 350);
      }
    } catch (_) {}

    // Wait briefly if adapter init just finished clearing busy flag
    if (state.busy && !v54AutoState.aborted) await sleep(120);

    const checkStop = () => {
      if (!transport) return "Bluetooth disconnected.";
      if (v54AutoState.aborted || state.abort) return "Auto-scan stopped by user.";
      if (typeof isLiveConn === "function" && isLiveConn() && state.atrv != null && typeof checkAuxGuard === "function") {
        const g = checkAuxGuard(state.atrv, "Auto-Pilot");
        if (!g.ok && g.hard) return g.msg;
      }
      return null;
    };

    // STEP 1: Full / configured sensor snapshot
    v54AutoState.step = 1;
    const mode = VALID_AUTO_MODES.has(opts.scanMode) ? opts.scanMode : (VALID_AUTO_MODES.has(v54AutoState.scanMode) ? v54AutoState.scanMode : "lab");
    state.mode = mode;
    document.querySelectorAll?.(".mcard")?.forEach(el => el.classList?.toggle("sel", el.dataset?.mode === mode));
    pushStep(`Step 1/4 · Reading ${mode === "lab" ? "all sensors" : mode === "deep" ? "deep EV sensors" : "core sensors"}...`);
    if (typeof runSnapshot === "function") await runSnapshot();
    let stopReason = checkStop();
    if (stopReason) { v54AutoState.lastError = stopReason; pushStep(stopReason); return { started: true, stoppedAt: 1, reason: stopReason }; }
    renderAutoDiagnosticsCard(true);

    // STEP 2: DTC scan across all 7 core ECUs
    v54AutoState.step = 2;
    pushStep("Step 2/4 · Scanning DTCs across 7 ECUs...");
    if (typeof scanDtcEcus === "function" && typeof DTC_SCAN_ECUS !== "undefined") {
      await scanDtcEcus([...DTC_SCAN_ECUS]);
    }
    stopReason = checkStop();
    if (stopReason) { v54AutoState.lastError = stopReason; pushStep(stopReason); return { started: true, stoppedAt: 2, reason: stopReason }; }
    renderAutoDiagnosticsCard(true);

    // STEP 3: Non-PII Firmware IDs baseline (F188/F187)
    v54AutoState.step = 3;
    pushStep("Step 3/4 · Capturing ECU firmware IDs...");
    if (typeof v54CaptureFirmwareSnapshot === "function") {
      await v54CaptureFirmwareSnapshot();
    }
    stopReason = checkStop();
    if (stopReason) { v54AutoState.lastError = stopReason; pushStep(stopReason); return { started: true, stoppedAt: 3, reason: stopReason }; }

    // STEP 4: Final anomaly pass + start continuous background polling for Cockpit & Notification
    v54AutoState.step = 4;
    v54AutoState.lastCompletedAt = Date.now();
    renderAutoDiagnosticsCard(true);
    pushStep("Step 4/4 · Starting live background polling...");
    if (typeof startOrResumeMonitor === "function" && !state.mon?.running && !state.busy) {
      await startOrResumeMonitor();
    }
    if (state.mon?.running) {
      pushStep("Live Polling · Cockpit, Auto & notification synced");
    } else {
      pushStep("Auto-scan complete · tap Start Live for continuous polling");
    }
    return { started: true, completed: true };
  } catch (err) {
    v54AutoState.lastError = err?.message || String(err);
    pushStep(`Auto-scan paused: ${v54AutoState.lastError}`);
    return { started: true, error: v54AutoState.lastError };
  } finally {
    v54AutoState.running = false;
    renderAutoPilotUi();
  }
};

// ==========================================================================
// UI MOUNTING (AUTO-PILOT STRIP, AUTO-ISSUES CARD, COCKPIT BADGE & LIVE BTN)
// ==========================================================================
function mountAutoPilotUi() {
  const home = $("tabHome");
  if (home && !$("autoPilotCard")) {
    const apCard = document.createElement("div");
    apCard.className = "card no-print";
    apCard.id = "autoPilotCard";
    apCard.innerHTML =
      `<div class="chead">` +
        `<h2 class="ctitle">Auto-Pilot Diagnostics &amp; Live Cockpit Sync</h2>` +
        `<span id="apStatePill" class="pill">Idle</span>` +
      `</div>` +
      `<div id="apStatusTxt" style="font-size:12px;color:var(--dim);">Idle — connect Bluetooth to auto-scan &amp; start live Cockpit polling.</div>` +
      `<div id="apSteps" class="ap-steps"></div>` +
      `<div class="btn-row" style="margin-top:6px;align-items:center;">` +
        `<label style="display:inline-flex;align-items:center;gap:5px;font-size:11.6px;font-weight:700;cursor:pointer;">` +
          `<input id="chkAutoPilot" type="checkbox" checked /> Auto-Scan on Connect` +
        `</label>` +
        `<select id="selAutoMode" aria-label="Auto-scan depth" style="font-size:11.2px;padding:4px 8px;">` +
          `<option value="lab">All Sensors (734)</option>` +
          `<option value="deep">Deep EV (142)</option>` +
          `<option value="everyday">Fast Core (54)</option>` +
        `</select>` +
        `<button id="btnApRunNow" type="button" class="btn sm ok" disabled>Run Full Auto</button>` +
        `<button id="btnApStop" type="button" class="btn xs err" disabled>Stop</button>` +
        `<button id="btnApCockpit" type="button" class="btn sm primary">Open Cockpit</button>` +
      `</div>`;

    const scanCard = $("scanCard");
    if (scanCard && scanCard.parentNode) scanCard.parentNode.insertBefore(apCard, scanCard);
    else home.insertBefore(apCard, home.firstChild || null);

    $("chkAutoPilot")?.addEventListener("change", (e) => {
      v54AutoState.enabled = !!e.target.checked;
      v54SaveAutoPilotPrefs();
      renderAutoPilotUi();
    });
    $("selAutoMode")?.addEventListener("change", (e) => {
      if (VALID_AUTO_MODES.has(e.target.value)) {
        v54AutoState.scanMode = e.target.value;
        v54SaveAutoPilotPrefs();
      }
    });
    $("btnApRunNow")?.addEventListener("click", () => {
      window.runAutoConnectPipeline({ force: true });
    });
    $("btnApStop")?.addEventListener("click", () => {
      state.abort = true;
      state.dtcAbort = true;
      window.__v54StopAutoPipeline("Stopped by user · tap Run Full Auto or Start Live.");
      if (state.mon?.running && typeof stopMonitor === "function") {
        stopMonitor(false, "Live Monitor stopped by user.");
      }
    });
    $("btnApCockpit")?.addEventListener("click", () => {
      if (typeof window.openCockpit === "function") window.openCockpit();
    });
  }

  if (home && !$("autoIssuesCard")) {
    const issCard = document.createElement("div");
    issCard.className = "card";
    issCard.id = "autoIssuesCard";
    issCard.innerHTML =
      `<div class="chead">` +
        `<h2 class="ctitle">Detected Issues &amp; Manual Fix Guide</h2>` +
        `<button id="btnIssuesRescan" type="button" class="btn xs">Refresh</button>` +
      `</div>` +
      `<div id="autoIssuesSummary" class="issue-summary-row"></div>` +
      `<div id="autoIssuesBody"></div>`;

    const v360 = $("veh360Card");
    if (v360 && v360.parentNode) v360.parentNode.insertBefore(issCard, v360);
    else home.appendChild(issCard);

    $("btnIssuesRescan")?.addEventListener("click", () => renderAutoDiagnosticsCard(false));
  }

  // Add live issue badge inside Cockpit topbar
  const modal = $("aaCockpitModal");
  const topbar = modal?.querySelector(".aa-topbar");
  if (topbar && !$("aaIssueBadge")) {
    const badge = document.createElement("button");
    badge.id = "aaIssueBadge";
    badge.type = "button";
    badge.className = "aa-issue-badge";
    badge.textContent = "✓ Healthy";
    badge.title = "View detected sensor warnings & manual fix steps";
    badge.addEventListener("click", () => {
      modal.classList.remove("open");
      if (typeof switchTab === "function") switchTab("tabHome");
      $("autoIssuesCard")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    });
    topbar.insertBefore(badge, topbar.lastElementChild || null);
  }

  // Rebind btnAaLive so Cockpit "Start Live" actually runs full Live Monitor polling!
  const oldLiveBtn = $("btnAaLive");
  if (oldLiveBtn && !oldLiveBtn._v54AutoRebound && oldLiveBtn.parentNode) {
    const newBtn = oldLiveBtn.cloneNode(true);
    newBtn._v54AutoRebound = true;
    oldLiveBtn.parentNode.replaceChild(newBtn, oldLiveBtn);
    newBtn.addEventListener("click", async () => {
      if (!transport) {
        if (typeof showToast === "function") showToast("Connect to car or tap Demo Car first.", 2200);
        return;
      }
      if (state.mon && state.mon.running && !state.mon.paused) {
        if (typeof stopMonitor === "function") await stopMonitor(false, "Live polling stopped from Cockpit.");
        if (state.veh360?.live && typeof stopVeh360Timers === "function") stopVeh360Timers();
      } else {
        if (state.busy && !state.mon?.running) {
          if (typeof showToast === "function") showToast("Scan in progress — live polling starts automatically when done.", 2600);
          return;
        }
        if (typeof startOrResumeMonitor === "function") await startOrResumeMonitor();
      }
      if (typeof renderV54CockpitPanels === "function") renderV54CockpitPanels();
    });
  }
}

window.v54ResetAutoPilotState = function () {
  v54AutoState.enabled = true;
  v54AutoState.scanMode = "lab";
  v54AutoState.running = false;
  v54AutoState.aborted = false;
  v54AutoState.step = 0;
  v54AutoState.lastError = null;
  v54AutoState.lastCompletedAt = null;
  v54AutoState.alertedCritKeys.clear();
  v54AutoState.stepText = "Idle — connect Bluetooth to auto-scan & start live Cockpit polling.";
  v54AutoState.lastIssues = { crit: [], warn: [], verify: [], dtcs: [], all: [], counts: { crit: 0, warn: 0, verify: 0, totalAlerts: 0 } };
  try { localStorage.removeItem(LS_V54_AUTOPILOT); } catch (_) {}
  renderAutoPilotUi();
  renderAutoDiagnosticsCard(false);
};

window.initAutoPilotSuite = function () {
  v54LoadAutoPilotPrefs();
  mountAutoPilotUi();
  renderAutoPilotUi();
  renderAutoDiagnosticsCard(false);

  // Hook renderAllViews so Demo Car / manual scans also auto-flag anomalies & update Cockpit badge
  if (typeof renderAllViews === "function" && !renderAllViews._v54AutoWrapped) {
    const orig = renderAllViews;
    const prevV54Wrapped = !!orig._v54Wrapped;
    renderAllViews = function () {
      const res = orig.apply(this, arguments);
      try { renderAutoDiagnosticsCard(true); } catch (_) {}
      try { if (typeof v54PushLiveNotif === "function") v54PushLiveNotif(state.currentSnap, false); } catch (_) {}
      return res;
    };
    if (prevV54Wrapped) renderAllViews._v54Wrapped = true;
    renderAllViews._v54AutoWrapped = true;
  }
  // Hook renderDtcs so manual DTC scans immediately refresh the issues card
  if (typeof renderDtcs === "function" && !renderDtcs._v54AutoWrapped) {
    const origDtc = renderDtcs;
    renderDtcs = function () {
      const res = origDtc.apply(this, arguments);
      try { renderAutoDiagnosticsCard(false); } catch (_) {}
      return res;
    };
    renderDtcs._v54AutoWrapped = true;
  }
};
