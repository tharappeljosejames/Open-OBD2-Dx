// #9 Custom Dashboard, #13 Session Replay, #16 Custom Car Photo + Draggable Markers,
// #17 Climate Efficiency Estimator, #18 Performance Timer, #20 Offline Voice Alerts & SoC Alarms
const LS_V54_DASH_PINS = "punchev_v54_dash_pins";
const LS_V54_CLIMATE   = "punchev_v54_climate_mode";
const LS_V54_VOICE     = "punchev_v54_voice_alerts";
const LS_V54_SOC_TGT   = "punchev_v54_soc_target";

const v54DashState = {
  pins: [
    { key: "SOC", label: "Battery SoC" },
    { key: "PACK_V", label: "Pack Voltage" },
    { key: "AUX_V", label: "12V Aux" },
    { key: "CELL_DV", label: "Cell Spread ΔV" }
  ],
  voiceOn: false,
  socTarget: 80,
  lastSpokenAt: {},
  alertFired: {},
  lastNotifAt: 0,
  climateMode: "city_ac",
  replayTimer: null,
  replayIdx: 0,
  perf: { state: "idle", t0: 0, t60: null, t100: null, regenPeak: 0 },
  customPhotoUrl: null,
  markers: [
    { id: "FL", label: "FL", x: 30, y: 38, key: "door_fl" },
    { id: "FR", label: "FR", x: 70, y: 38, key: "door_fr" },
    { id: "RL", label: "RL", x: 30, y: 62, key: "door_rl" },
    { id: "RR", label: "RR", x: 70, y: 62, key: "door_rr" },
    { id: "BN", label: "B",  x: 50, y: 18, key: "bonnet" },
    { id: "BT", label: "T",  x: 50, y: 84, key: "boot" },
    { id: "CH", label: "⚡", x: 50, y: 8,  key: "chg_plug" }
  ]
};

const CLIMATE_FACTORS = {
  city_no_ac: { name: "City (No A/C)", mult: 0.88 },
  city_ac:    { name: "City (A/C ON)", mult: 1.00 },
  highway_ac: { name: "Highway 90 km/h (A/C)", mult: 1.18 },
  monsoon:    { name: "Monsoon / Heavy Traffic", mult: 1.12 },
  hills:      { name: "Hill Climb / Loaded", mult: 1.32 }
};

function v54SpeakOnce(tag, msg, cooldownMs = 60000) {
  if (!v54DashState.voiceOn) return;
  const now = Date.now();
  if (v54DashState.lastSpokenAt[tag] && now - v54DashState.lastSpokenAt[tag] < cooldownMs) return;
  v54DashState.lastSpokenAt[tag] = now;
  try {
    if (isAndroidBridge() && typeof window.AndroidBridge.speakAlert === "function") {
      window.AndroidBridge.speakAlert(msg);
      return;
    }
    if (typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined") {
      const u = new SpeechSynthesisUtterance(msg);
      u.rate = 1.0;
      speechSynthesis.speak(u);
    }
  } catch (_) {}
}

function v54PostNativeAlert(tag, title, body, active) {
  if (!active) {
    v54DashState.alertFired[tag] = false;
    return false;
  }
  if (v54DashState.alertFired[tag]) return false;
  v54DashState.alertFired[tag] = true;
  try {
    if (isAndroidBridge() && typeof window.AndroidBridge.notifyChargeAlert === "function") {
      window.AndroidBridge.notifyChargeAlert(title, body);
    } else if (typeof showToast === "function") {
      showToast(`${title}: ${body}`, 3500);
    }
  } catch (_) {}
  return true;
}

function v54PushLiveNotif(snap, force = false) {
  if (!snap) return;
  const now = Date.now();
  if (!force && now - v54DashState.lastNotifAt < 5000) return;
  v54DashState.lastNotifAt = now;
  try {
    if (isAndroidBridge() && typeof window.AndroidBridge.updateLiveNotification === "function") {
      const parts = [];
      if (snap.socPct != null) parts.push(`SoC ${Math.round(snap.socPct)}%`);
      if (snap.powerKw != null) parts.push(`${snap.powerKw > 0 ? "+" : ""}${snap.powerKw.toFixed(1)} kW`);
      if (state.atrv != null) parts.push(`12V ${state.atrv.toFixed(2)}V`);
      if (snap.maxTempC != null) parts.push(`${Math.round(snap.maxTempC)}°C`);
      if (parts.length) window.AndroidBridge.updateLiveNotification(parts.join(" · "));
    }
  } catch (_) {}
}

function v54TestChargeAlert() {
  const soc = state.currentSnap?.socPct != null ? Math.round(state.currentSnap.socPct) : v54DashState.socTarget;
  const title = `Target SoC Reached (${soc}%)`;
  const body = `Test alert — Punch.ev Care Pro will notify you when charging hits ${v54DashState.socTarget}%.`;
  try {
    if (isAndroidBridge() && typeof window.AndroidBridge.notifyChargeAlert === "function") {
      window.AndroidBridge.notifyChargeAlert(title, body);
    }
  } catch (_) {}
  v54SpeakOnce("test_chg", body, 0);
  if (typeof showToast === "function") showToast(`${title} (test sent)`, 2800);
}

function v54CheckVoiceAlarms(snap) {
  if (!snap) return;
  v54PushLiveNotif(snap);
  const auxLow = state.atrv != null && state.atrv < (state.auxWarnV || 12.4);
  const tempHi = snap.maxTempC != null && snap.maxTempC > 45;
  const socLow = snap.socPct != null && snap.socPct <= 15 && !(snap.powerKw != null && snap.powerKw < -0.5);
  const charging = snap.powerKw != null && snap.powerKw < -0.5 && (snap.speedKmh == null || snap.speedKmh < 2);
  const tgt = Number(v54DashState.socTarget) || 80;
  const socHit = snap.socPct != null && charging && snap.socPct >= tgt;
  const socReset = !charging || (snap.socPct != null && snap.socPct < tgt - 2);

  if (auxLow) v54SpeakOnce("aux_low", v54T("auxLowWarn"), 90000);
  v54PostNativeAlert("aux_low", "Low 12V Aux Battery", `12V battery reads ${state.atrv != null ? state.atrv.toFixed(2) : "--"} V. Check READY/DC-DC.`, auxLow);

  if (tempHi) v54SpeakOnce("temp_hi", v54T("tempHighWarn"), 90000);
  v54PostNativeAlert("temp_hi", "High Pack Temperature", `Max cell temp reached ${snap.maxTempC != null ? snap.maxTempC.toFixed(1) : "--"} °C.`, tempHi);

  v54PostNativeAlert("soc_low", "Low HV Battery", `SoC is ${snap.socPct != null ? Math.round(snap.socPct) : "--"}%. Plan a charge stop.`, socLow);

  if (socHit) {
    v54SpeakOnce("soc_tgt", `${v54T("socTargetWarn")} ${Math.round(snap.socPct)} percent.`, 180000);
    v54PostNativeAlert("soc_tgt", `Charge Target Reached (${Math.round(snap.socPct)}%)`, `Reached your ${tgt}% target while charging. Stop charging to preserve LFP/NMC longevity.`, true);
  } else if (socReset) {
    v54DashState.alertFired["soc_tgt"] = false;
  }
}

function v54EstimateRealisticRange(socPct) {
  const m = getActiveModel();
  const baseWhKm = m.effWhKm || 115;
  const cf = CLIMATE_FACTORS[v54DashState.climateMode] || CLIMATE_FACTORS.city_ac;
  const effWhKm = Math.round(baseWhKm * cf.mult);
  const availWh = (m.capKwh || 35) * 1000 * ((socPct ?? 78) / 100) * 0.92;
  return { km: Math.round(availWh / effWhKm), effWhKm, modeName: cf.name };
}

function v54ResolvePinValue(pin) {
  const snap = state.currentSnap || {};
  if (pin.key === "SOC") return { val: snap.socPct != null ? `${Math.round(snap.socPct)}%` : "--%", sub: "Battery" };
  if (pin.key === "PACK_V") return { val: snap.packV != null ? `${snap.packV.toFixed(1)} V` : "-- V", sub: "HV Pack" };
  if (pin.key === "AUX_V") return { val: state.atrv != null ? `${state.atrv.toFixed(2)} V` : "-- V", sub: "12V Aux" };
  if (pin.key === "CELL_DV") return { val: snap.cellSpreadMv != null ? `${Math.round(snap.cellSpreadMv)} mV` : "-- mV", sub: "Balance ΔV" };
  if (pin.key === "KW") return { val: snap.powerKw != null ? `${snap.powerKw > 0 ? "+" : ""}${snap.powerKw.toFixed(1)} kW` : "-- kW", sub: "Power/Regen" };
  if (pin.key === "TEMP") return { val: snap.maxTempC != null ? `${snap.maxTempC.toFixed(1)} °C` : "-- °C", sub: "Max Temp" };
  if (pin.key === "SPEED") return { val: snap.speedKmh != null ? `${Math.round(snap.speedKmh)} km/h` : "0 km/h", sub: "Speed" };
  if (pin.key === "SOH") return { val: snap.sohPct != null ? `${snap.sohPct.toFixed(1)}%` : "--%", sub: "Health" };
  if (pin.key === "RANGE") return { val: `~${v54EstimateRealisticRange(snap.socPct).km} km`, sub: "Est. Range" };
  // Direct sensor lookup by ECU:DID
  const s = typeof FIRST_SENSOR_BY_KEY !== "undefined" ? FIRST_SENSOR_BY_KEY.get(pin.key) : null;
  if (s && state.currentDecoded && state.currentDecoded[s[0]]?.status === "OK") {
    const f = formatHumanValue(s, state.currentDecoded[s[0]].val);
    return { val: f.text, sub: `${s[4]}:${s[5]}` };
  }
  return { val: "--", sub: pin.key };
}

function v54UpdatePerfTimer(speedKmh, powerKw) {
  const p = v54DashState.perf;
  if (powerKw != null && powerKw < p.regenPeak) p.regenPeak = powerKw;
  if (p.state !== "armed" && p.state !== "running") return;
  const spd = Number(speedKmh) || 0;
  if (p.state === "armed" && spd >= 2) { p.state = "running"; p.t0 = performance.now(); }
  if (p.state === "running") {
    const dt = (performance.now() - p.t0) / 1000;
    if (p.t60 == null && spd >= 60) p.t60 = Number(dt.toFixed(2));
    if (p.t100 == null && spd >= 100) { p.t100 = Number(dt.toFixed(2)); p.state = "done"; }
  }
}

function v54StopReplay() {
  if (v54DashState.replayTimer) { clearInterval(v54DashState.replayTimer); v54DashState.replayTimer = null; }
}
function v54StartDemoReplay() {
  v54StopReplay();
  const frames = [
    { socPct: 82, sohPct: 93.5, packV: 340.2, powerKw: 18.4, speedKmh: 48, maxTempC: 31.5, cellSpreadMv: 9, auxV: 13.84 },
    { socPct: 81, sohPct: 93.5, packV: 336.8, powerKw: 38.2, speedKmh: 76, maxTempC: 32.8, cellSpreadMv: 14, auxV: 13.81 },
    { socPct: 80, sohPct: 93.5, packV: 342.5, powerKw: -21.6, speedKmh: 52, maxTempC: 33.1, cellSpreadMv: 11, auxV: 13.86 },
    { socPct: 80, sohPct: 93.5, packV: 343.1, powerKw: -6.8, speedKmh: 0, maxTempC: 32.4, cellSpreadMv: 10, auxV: 13.94 },
    { socPct: 81, sohPct: 93.5, packV: 344.8, powerKw: -42.0, speedKmh: 0, maxTempC: 35.6, cellSpreadMv: 12, auxV: 14.08 },
    { socPct: 83, sohPct: 93.5, packV: 345.4, powerKw: -31.2, speedKmh: 0, maxTempC: 37.0, cellSpreadMv: 13, auxV: 14.05 }
  ];
  v54DashState.replayIdx = 0;
  const step = () => {
    const f = frames[v54DashState.replayIdx % frames.length];
    v54DashState.replayIdx++;
    state.atrv = f.auxV;
    state.currentSnap = Object.assign({}, state.currentSnap || {}, f);
    v54RecordRollingSample(state.currentSnap);
    if (typeof renderAaCockpit === "function") renderAaCockpit();
    if (typeof renderV54All === "function") renderV54All();
    const stEl = $("v54ReplayStatus");
    if (stEl) stEl.textContent = `Replaying frame ${((v54DashState.replayIdx - 1) % frames.length) + 1}/${frames.length} · ${f.speedKmh} km/h · ${f.powerKw} kW`;
  };
  step();
  v54DashState.replayTimer = setInterval(step, 1400);
}
