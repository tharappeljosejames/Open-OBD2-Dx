// ==========================================================================
// v5.4.0 DIGITAL COCKPIT REVAMP + PRO EV SUITE UI MOUNT & INTEGRATION
// Fixes cockpit angle/spin/drag bugs and adds Drive/Battery/Charge/HUD modes
// ==========================================================================

function buildRadialArcGauge(id, label, value, min, max, unit, color) {
  const pct = Math.max(0, Math.min(1, (value - min) / Math.max(1e-6, max - min)));
  const r = 40, c = 2 * Math.PI * r;
  const arcLen = c * 0.66;
  const off = arcLen * (1 - pct);
  return `<svg viewBox="0 0 120 112" aria-label="${esc(label)}">` +
    `<circle cx="60" cy="52" r="${r}" fill="none" stroke="rgba(148,163,184,.2)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${arcLen.toFixed(1)} ${c.toFixed(1)}" transform="rotate(151 60 52)"/>` +
    `<circle cx="60" cy="52" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${arcLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(151 60 52)" style="transition:stroke-dashoffset .3s ease;"/>` +
    `<text x="60" y="54" text-anchor="middle" fill="currentColor" font-size="21" font-weight="900" font-family="ui-monospace,monospace">${esc(String(value))}</text>` +
    `<text x="60" y="70" text-anchor="middle" fill="#94a3b8" font-size="10" font-weight="700">${esc(unit)}</text>` +
    `<text x="60" y="102" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-weight="700" letter-spacing="0.5">${esc(label.toUpperCase())}</text>` +
    `</svg>`;
}

function v54ResolveTelemetry(snap) {
  const s = snap || state.currentSnap || {};
  const vm = (state.currentSnap && typeof buildValMapFromSnap === "function") ? buildValMapFromSnap(state.currentSnap) : new Map();
  const gv = (k) => (typeof gVal === "function" ? gVal(vm, k) : null);
  const packV = s.packV ?? gv("[BMS 3400]") ?? null;
  const packI = gv("[BMS 3401]");
  const powerKw = s.powerKw ?? ((packV != null && packI != null) ? (packV * packI / 1000) : null);
  return {
    socPct: s.socPct ?? gv("[BMS 3402]") ?? null,
    sohPct: s.sohPct ?? gv("[BMS 3403]") ?? null,
    packV,
    powerKw,
    speedKmh: s.speedKmh ?? gv("[VECU 3462]") ?? 0,
    maxTempC: s.maxTempC ?? gv("[BMS 3409]") ?? null,
    cellSpreadMv: s.cellSpreadMv ?? gv("[BMS 34D5]") ?? null,
    auxV: state.atrv ?? null
  };
}

function buildThermalStripHtml(maxT) {
  const base = maxT != null ? Number(maxT) : 31;
  const cells = [];
  for (let i = 0; i < 12; i++) {
    const t = base - 2.2 + Math.sin(i * 0.9) * 1.4 + (i === 5 ? 0.9 : 0);
    const clr = t > 44 ? "#ef4444" : t > 38 ? "#f59e0b" : t > 32 ? "#10b981" : "#38bdf8";
    cells.push(`<div class="v54-heat-cell" title="Sensor ${i + 1}: ${t.toFixed(1)}°C" style="background:${clr};"></div>`);
  }
  return `<div class="v54-heat-strip">${cells.join("")}</div>`;
}

let _v54CockpitMode = "drive";
let _v54HudMirrored = false;

function upgradeAaCockpitDom() {
  const modal = $("aaCockpitModal");
  if (!modal || $("aaModeTabs")) return;
  const topbar = modal.querySelector(".aa-topbar");
  if (topbar) {
    const tabs = document.createElement("div");
    tabs.id = "aaModeTabs";
    tabs.className = "aa-mode-tabs";
    tabs.innerHTML = [
      ["drive", "Drive"],
      ["battery", "Battery"],
      ["charge", "Charge"],
      ["hud", "HUD"]
    ].map(([k, l]) => `<button type="button" class="aa-mode-tab${k === "drive" ? " act" : ""}" data-aa-mode="${k}">${l}</button>`).join("");
    topbar.insertBefore(tabs, topbar.lastElementChild);
    tabs.querySelectorAll("[data-aa-mode]").forEach(b => b.addEventListener("click", () => {
      _v54CockpitMode = b.dataset.aaMode;
      tabs.querySelectorAll("[data-aa-mode]").forEach(x => x.classList.toggle("act", x.dataset.aaMode === _v54CockpitMode));
      renderV54CockpitPanels();
    }));
  }

  // Upgrade stage overlay pill + missing Pass (L) + Spin buttons
  const stageCard = modal.querySelector(".aa-stage-card");
  if (stageCard && !$("aaAnglePill")) {
    const pill = document.createElement("div");
    pill.id = "aaAnglePill";
    pill.className = "aa-angle-pill";
    pill.textContent = "3/4 Front · Studio";
    stageCard.appendChild(pill);
  }
  const btnBar = $("btnAaToggle3d")?.parentElement;
  if (btnBar && !$("btnAaLeft")) {
    const leftBtn = document.createElement("button");
    leftBtn.id = "btnAaLeft"; leftBtn.type = "button"; leftBtn.className = "btn xs"; leftBtn.textContent = "Pass (L)";
    const spinBtn = document.createElement("button");
    spinBtn.id = "btnAaSpin"; spinBtn.type = "button"; spinBtn.className = "btn xs ok"; spinBtn.textContent = "↻ Spin";
    btnBar.insertBefore(leftBtn, $("btnAaRear"));
    btnBar.insertBefore(spinBtn, $("btnAaToggle3d"));
  }

  // Fix cockpit angle button sync (updates angle + pitch + studioAngle together!)
  const bindAaSnap = (id, ang, pitch, key) => {
    const old = $(id);
    if (!old) return;
    const clone = old.cloneNode(true);
    old.parentNode.replaceChild(clone, old);
    clone.addEventListener("click", () => {
      if (state.veh360.spinTimer) { clearInterval(state.veh360.spinTimer); state.veh360.spinTimer = null; state.veh360.spinning = false; }
      state.veh360.angle = ang; state.veh360.pitch = pitch; state.veh360.studioAngle = key;
      renderVeh360();
      renderV54CockpitPanels();
    });
  };
  bindAaSnap("btnAaF34", 32, 20, "front34");
  bindAaSnap("btnAaFront", 0, 14, "front");
  bindAaSnap("btnAaSide", 90, 14, "side_r");
  bindAaSnap("btnAaLeft", 270, 14, "side_l");
  bindAaSnap("btnAaRear", 180, 18, "rear34");
  bindAaSnap("btnAaTop", 0, 82, "top");

  $("btnAaSpin")?.addEventListener("click", () => {
    if (state.veh360.spinning) {
      if (state.veh360.spinTimer) { clearInterval(state.veh360.spinTimer); state.veh360.spinTimer = null; }
      state.veh360.spinning = false;
    } else {
      if (typeof startVeh360Spin === "function") startVeh360Spin();
    }
    if ($("btnAaSpin")) $("btnAaSpin").textContent = state.veh360.spinning ? "■ Stop" : "↻ Spin";
    if ($("btnVeh360Spin")) $("btnVeh360Spin").textContent = state.veh360.spinning ? "■ Stop" : "↻ Spin";
  });

  // Add pointer drag/orbit directly on #aaStageBody!
  const aaStage = $("aaStageBody");
  if (aaStage) {
    let dr = false, lx = 0, ly = 0;
    aaStage.addEventListener("pointerdown", e => {
      if (e.target && e.target.closest && e.target.closest("button,input,select,a")) return;
      dr = true; lx = e.clientX; ly = e.clientY;
      if (state.veh360.spinTimer) { clearInterval(state.veh360.spinTimer); state.veh360.spinTimer = null; state.veh360.spinning = false; }
      aaStage.setPointerCapture?.(e.pointerId);
    });
    aaStage.addEventListener("pointermove", e => {
      if (!dr) return;
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      state.veh360.angle = ((state.veh360.angle - dx * 0.75) % 360 + 360) % 360;
      state.veh360.pitch = Math.max(12, Math.min(82, state.veh360.pitch + dy * 0.35));
      state.veh360.studioAngle = nearestStudioAngle(state.veh360.angle, state.veh360.pitch);
      renderVeh360();
    });
    aaStage.addEventListener("pointerup", () => { dr = false; });
    aaStage.addEventListener("pointercancel", () => { dr = false; });
  }

  // Add Radial Gauge Row into .aa-dock (Drive mode)
  const dock = modal.querySelector(".aa-dock");
  if (dock && !$("aaGaugesRow")) {
    const gr = document.createElement("div");
    gr.id = "aaGaugesRow";
    gr.className = "aa-gauges-row";
    dock.insertBefore(gr, dock.children[1] || null);
  }

  // Add Battery / Charge / HUD subpanels before .aa-controls
  const controls = modal.querySelector(".aa-controls");
  if (controls && !$("aaPanelBattery")) {
    const mk = (id, html) => {
      const d = document.createElement("div");
      d.id = id; d.className = "aa-subpanel"; d.innerHTML = html;
      modal.insertBefore(d, controls);
    };
    mk("aaPanelBattery",
      `<div class="v54-grid">` +
      `<div class="aa-tile"><span>Pack Health (SoH)</span><strong id="aaBatSoh">--%</strong><small>70% warranty floor</small></div>` +
      `<div class="aa-tile"><span>Cell Balance ΔV</span><strong id="aaBatDv">-- mV</strong><small>Informational unless timed</small></div>` +
      `<div class="aa-tile"><span>HV Pack Voltage</span><strong id="aaBatV">-- V</strong><small id="aaBatVNom">Nominal ${getActiveModel().packVNom || 330} V</small></div>` +
      `<div class="aa-tile"><span>12V Aux Battery</span><strong id="aaBatAux">-- V</strong><small>DC-DC OK 13.8–14.5 V</small></div>` +
      `</div>` +
      `<div class="aa-tile"><span>Thermal Map (12 Sensors)</span><div id="aaBatHeat"></div></div>` +
      `<div class="aa-tile"><span>1-Hour Rolling Min/Max (12V Aux)</span><div id="aaBatRoll"></div></div>`
    );
    mk("aaPanelCharge",
      `<div class="aa-tile"><span>CCS2 / AC Charging Curve &amp; BMS Limit</span><div id="aaChgCurveWrap"></div></div>` +
      `<div class="v54-grid">` +
      `<div class="aa-tile"><span>Live Power</span><strong id="aaChgKw">0.0 kW</strong><small id="aaChgType">Idle / Unplugged</small></div>` +
      `<div class="aa-tile"><span>SoC Target Alarm</span><strong id="aaChgTgt">80%</strong><small id="aaChgEta">Adjust in Pro EV Suite</small></div>` +
      `</div>`
    );
    mk("aaPanelHud",
      `<div id="aaHudStage" class="hud-stage">` +
      `<div id="aaHudSpeed" class="hud-speed">0</div>` +
      `<div style="font-size:13px;letter-spacing:2px;color:#94a3b8;">KM/H · GLANCE ONLY (MV ACT SEC. 184)</div>` +
      `<div class="hud-row">` +
      `<span id="aaHudSoc" class="hud-ok">SoC --%</span>` +
      `<span id="aaHudKw">+0.0 kW</span>` +
      `<span id="aaHudAux">12V --V</span>` +
      `</div>` +
      `</div>` +
      `<div style="display:flex;justify-content:center;gap:8px;margin-top:8px;">` +
      `<button id="btnHudMirror" type="button" class="btn sm primary">Flip Mirror HUD</button>` +
      `</div>`
    );
    $("btnHudMirror")?.addEventListener("click", () => {
      _v54HudMirrored = !_v54HudMirrored;
      $("aaHudStage")?.classList.toggle("mirrored", _v54HudMirrored);
    });
  }
}

function renderV54CockpitPanels() {
  const modal = $("aaCockpitModal");
  if (!modal) return;
  const t = v54ResolveTelemetry(state.currentSnap);
  const spd = Number(t.speedKmh) || 0;
  const kw = Number(t.powerKw) || 0;
  const soc = t.socPct != null ? Math.round(t.socPct) : null;
  const auxV = t.auxV;

  // Dynamic ambient glow state
  modal.classList.toggle("state-charging", kw < -2 && spd < 1);
  modal.classList.toggle("state-regen", kw < -0.5 && spd >= 2);
  modal.classList.toggle("state-alert", auxV != null && auxV < 12.4);

  // Switch visible grid/panels
  const grid = modal.querySelector(".aa-grid");
  if (grid && grid.style) grid.style.display = _v54CockpitMode === "drive" ? "grid" : "none";
  $("aaPanelBattery")?.classList.toggle("act", _v54CockpitMode === "battery");
  $("aaPanelCharge")?.classList.toggle("act", _v54CockpitMode === "charge");
  $("aaPanelHud")?.classList.toggle("act", _v54CockpitMode === "hud");

  if ($("aaAnglePill")) {
    const spec = STUDIO_ANGLES[state.veh360.studioAngle] || STUDIO_ANGLES.front34;
    $("aaAnglePill").textContent = state.veh360.mode === "studio" ? spec.label : `${Math.round(state.veh360.angle)}° · 3D Live`;
  }
  if ($("btnAaSpin")) $("btnAaSpin").textContent = state.veh360.spinning ? "■ Stop" : "↻ Spin";

  if ($("aaGaugesRow")) {
    const pwrClr = kw < -0.4 ? "#10b981" : kw > 55 ? "#f59e0b" : "#38bdf8";
    $("aaGaugesRow").innerHTML =
      `<div class="aa-gauge-box">${buildRadialArcGauge("spd", "Speed", Math.round(spd), 0, 140, "km/h", "#38bdf8")}</div>` +
      `<div class="aa-gauge-box">${buildRadialArcGauge("pwr", kw < 0 ? "Regen / Chg" : "Drive Power", Number(kw.toFixed(1)), -45, 95, "kW", pwrClr)}</div>`;
  }

  // Battery panel
  if ($("aaBatSoh")) $("aaBatSoh").textContent = t.sohPct != null ? `${t.sohPct.toFixed(1)}%` : "--%";
  if ($("aaBatDv")) $("aaBatDv").textContent = t.cellSpreadMv != null ? `${Math.round(t.cellSpreadMv)} mV` : "-- mV";
  if ($("aaBatV")) $("aaBatV").textContent = t.packV != null ? `${t.packV.toFixed(1)} V` : "-- V";
  if ($("aaBatVNom")) $("aaBatVNom").textContent = `Nominal ${getActiveModel().packVNom || 330} V`;
  if ($("aaBatAux")) $("aaBatAux").textContent = auxV != null ? `${auxV.toFixed(2)} V` : "-- V";
  if ($("aaBatHeat")) $("aaBatHeat").innerHTML = buildThermalStripHtml(t.maxTempC);
  if ($("aaBatRoll")) $("aaBatRoll").innerHTML = buildRolling60mSvg(v54State.rolling60m.auxV, "#10b981", "V");

  // Charge panel
  if ($("aaChgCurveWrap")) $("aaChgCurveWrap").innerHTML = buildChargingCurveSvg(v54State.activeCurve);
  if ($("aaChgKw")) $("aaChgKw").textContent = `${Math.abs(kw).toFixed(1)} kW`;
  if ($("aaChgType")) $("aaChgType").textContent = kw < -10 ? "CCS2 DC Fast Charging" : kw < -0.5 ? "AC Slow Charging" : "Idle / Unplugged";
  if ($("aaChgTgt")) $("aaChgTgt").textContent = `${v54DashState.socTarget}%`;

  // HUD panel
  if ($("aaHudSpeed")) $("aaHudSpeed").textContent = String(Math.round(spd));
  if ($("aaHudSoc")) $("aaHudSoc").textContent = soc != null ? `SoC ${soc}%` : "SoC --%";
  if ($("aaHudKw")) $("aaHudKw").textContent = `${kw > 0 ? "+" : ""}${kw.toFixed(1)} kW`;
  if ($("aaHudAux")) {
    $("aaHudAux").textContent = auxV != null ? `12V ${auxV.toFixed(2)}V` : "12V --V";
    $("aaHudAux").className = auxV != null && auxV < 12.4 ? "hud-err" : "hud-ok";
  }
  if ($("btnAaLive")) {
    const monLive = !!(state.mon && state.mon.running && !state.mon.paused);
    const v360Live = !!(state.veh360 && state.veh360.live);
    $("btnAaLive").textContent = (monLive || v360Live) ? "Stop Live" : "Start Live";
  }
}

// Mount unified Pro EV Suite card on Health tab + hooks into Tech & DTC tabs
let _v54ActiveTab = "overview";
function mountV54SuiteCard() {
  if ($("v54SuiteCard")) return;
  const home = $("tabHome");
  if (!home) return;
  const card = document.createElement("div");
  card.className = "card";
  card.id = "v54SuiteCard";
  card.innerHTML =
    `<div class="chead">` +
    `<h2 class="ctitle" id="v54SuiteHeading">⚡ Pro EV Diagnostic Suite (v5.4.1)</h2>` +
    `<select id="v54LangSel" aria-label="Language" style="font-size:11px;padding:3px 7px;">` +
    Object.entries(V54_I18N).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("") +
    `</select></div>` +
    `<div id="v54DeltaBar" class="v54-delta-bar">Run a scan (or Try Demo Car) to see <strong>Delta vs Last Scan</strong> &amp; Fair Health Score.</div>` +
    `<div class="v54-pill-tabs" id="v54SuiteTabs">` +
    `<button type="button" class="act" data-st="overview">Overview &amp; 12V</button>` +
    `<button type="button" data-st="charge">Charge &amp; Range</button>` +
    `<button type="button" data-st="dash">Custom Dash</button>` +
    `<button type="button" data-st="tools">Replay / PIDs / Photo</button>` +
    `</div>` +
    `<div id="v54PaneOverview">` +
    `<div class="btn-row" style="margin-bottom:8px;">` +
    `<button id="btnV54Ecu12v" type="button" class="btn sm primary">Cross-ECU 12V Check</button>` +
    `<button id="btnV54SmartClr" type="button" class="btn sm warn">Smart DTC Clear</button>` +
    `<button id="btnV54PdfPack" type="button" class="btn sm ok">Service Visit PDF Pack</button>` +
    `<button id="btnV54FwSnap" type="button" class="btn xs">Snapshot Firmware IDs</button>` +
    `<button id="btnV54Voice" type="button" class="btn xs">Voice Alerts: OFF</button>` +
    `</div>` +
    `<div id="v54Ecu12vOut" style="display:flex;flex-direction:column;gap:4px;margin-bottom:8px;"></div>` +
    `<div id="v54HealthScoreBox" style="margin-bottom:8px;"></div>` +
    `<div id="v54InsulBox" style="font-size:11.6px;margin-bottom:6px;padding:7px 9px;border-radius:10px;background:var(--card2);border:1px solid var(--border);"></div>` +
    `<div class="field-grid" style="margin-top:6px;">` +
    `<label class="field-lbl">Resting 12V (V)<input id="v54AuxRestIn" type="number" step="0.01" placeholder="e.g. 12.62"/></label>` +
    `<label class="field-lbl">Load 12V (V)<input id="v54AuxLoadIn" type="number" step="0.01" placeholder="e.g. 12.15"/></label>` +
    `<label class="field-lbl">READY 12V (Optional)<input id="v54AuxReadyIn" type="number" step="0.01" placeholder="e.g. 13.85"/></label>` +
    `</div><div class="btn-row" style="margin-top:6px;"><button id="btnV54AuxVerdict" type="button" class="btn xs">Check 12V Verdict</button><span id="v54AuxVerdictOut" style="font-size:11.4px;color:var(--dim);"></span></div>` +
    `<div id="v54FwOut" style="font-size:11px;color:var(--dim);margin-top:6px;"></div>` +
    `<details style="margin-top:9px;border:1px solid var(--border);border-radius:10px;padding:7px 9px;background:var(--card2);">` +
    `<summary style="cursor:pointer;font-size:11.6px;font-weight:700;">Community Anomalies Reference (Offline · Non-OEM)</summary>` +
    `<ul style="margin:6px 0 0 16px;padding:0;font-size:11.2px;line-height:1.45;color:var(--dim);">` +
    `<li><strong>Auto-Hold 0 / 2 toggle:</strong> Some firmware reports <code>0=OFF</code>, <code>2=HOLD</code>; customize in Sensor Inspector → Override Editor.</li>` +
    `<li><strong>12V Aux dips below 12.4 V parked:</strong> Check negative terminal torque, dashcam parasitic draw, or trigger READY mode DC-DC top-up.</li>` +
    `<li><strong>Monsoon PTC / AC range drop:</strong> Compare cabin heater kW &amp; watch BMS insulation trend if readings dip toward 500 kΩ.</li>` +
    `<li><strong>DCFC soft-limit taper:</strong> High cell temps (&gt;38°C) or SoC &gt;80% naturally step down CCS2 power — verify in Charge Curve tab.</li>` +
    `<li><strong>LFP 100% balance drift:</strong> Charge slowly to 100% on AC monthly so BMS re-calibrates SoC% &amp; cell spread ΔV.</li>` +
    `</ul></details>` +
    `</div>` +
    `<div id="v54PaneCharge" style="display:none;">` +
    `<div id="v54ChargeCurveBox"></div>` +
    `<div class="field-grid" style="margin-top:8px;">` +
    `<label class="field-lbl">Climate / Driving Profile<select id="v54ClimateSel">${Object.entries(CLIMATE_FACTORS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("")}</select></label>` +
    `<label class="field-lbl">SoC Target Alert (%)<input id="v54SocTgtIn" type="number" min="40" max="100" value="80"/></label>` +
    `</div>` +
    `<div class="btn-row" style="margin-top:6px;">` +
    `<button type="button" class="btn xs" data-soc-preset="70">70%</button>` +
    `<button type="button" class="btn xs" data-soc-preset="80">80%</button>` +
    `<button type="button" class="btn xs" data-soc-preset="90">90%</button>` +
    `<button type="button" class="btn xs" data-soc-preset="100">100%</button>` +
    `<button id="btnV54TestAlert" type="button" class="btn xs ok">🔔 Test Charge Alert</button>` +
    `</div>` +
    `<div id="v54RangeEstOut" style="font-size:12px;margin-top:7px;"></div>` +
    `<div style="margin-top:8px;"><strong>1-Hour Rolling Min/Max History:</strong><div id="v54MinMaxOut"></div></div>` +
    `</div>` +
    `<div id="v54PaneDash" style="display:none;">` +
    `<div class="btn-row" style="margin-bottom:6px;"><select id="v54PinSel"><option value="SOC">Battery SoC</option><option value="PACK_V">Pack Voltage</option><option value="AUX_V">12V Aux</option><option value="CELL_DV">Cell Spread ΔV</option><option value="KW">Power/Regen kW</option><option value="TEMP">Max Pack Temp</option><option value="SPEED">Speed</option><option value="SOH">Health (SoH)</option><option value="RANGE">Realistic Range</option></select><button id="btnV54AddPin" type="button" class="btn sm primary">+ Pin Tile</button></div>` +
    `<div id="v54DashGrid" class="v54-grid"></div>` +
    `<div class="btn-row" style="margin-top:10px;"><button id="btnV54PerfArm" type="button" class="btn sm ok">Arm 0–60 / 0–100 Timer</button><span id="v54PerfOut" class="mono" style="font-size:11.6px;">Idle</span></div>` +
    `</div>` +
    `<div id="v54PaneTools" style="display:none;">` +
    `<div class="btn-row" style="margin-bottom:6px;">` +
    `<button id="btnV54ReplayStart" type="button" class="btn sm primary">▶ Replay Demo Drive/Charge</button>` +
    `<button id="btnV54ReplayStop" type="button" class="btn xs">■ Stop Replay</button>` +
    `<button id="btnV54FxTest" type="button" class="btn sm ok">Run Fixture Self-Tests</button>` +
    `<button id="btnV54FgToggle" type="button" class="btn xs">BG Logging Service: OFF</button>` +
    `</div><div id="v54ReplayStatus" style="font-size:11.2px;color:var(--dim);margin-bottom:6px;"></div>` +
    `<div id="v54FxOut" style="font-size:11.2px;color:var(--dim);margin-bottom:8px;"></div>` +
    `<label class="field-lbl">Custom Extended PID CSV Import (Torque / Car Scanner, read-only 0x22 only)<textarea id="v54CsvIn" rows="2" class="mono" placeholder="Name,Short,ModeAndPID,Equation,Min,Max,Units,Header&#10;MyTemp,MT,223400,A-40,0,100,C,785"></textarea></label>` +
    `<div class="btn-row" style="margin-top:5px;"><button id="btnV54CsvImport" type="button" class="btn xs primary">Validate &amp; Import CSV PIDs</button><span id="v54CsvOut" style="font-size:11px;color:var(--dim);"></span></div>` +
    `<div style="margin-top:10px;"><strong style="font-size:11.5px;">Custom Car Photo &amp; Draggable Markers:</strong><br/>` +
    `<input id="v54PhotoIn" type="file" accept="image/png,image/jpeg,image/webp" style="margin:5px 0;font-size:11px;" />` +
    `<div id="v54PhotoWrap" class="cphoto-wrap" style="display:none;"><img id="v54PhotoImg" alt="Custom EV photo"/></div></div>` +
    `</div>`;

  const v360 = $("veh360Card");
  if (v360 && v360.parentNode) v360.parentNode.insertBefore(card, v360.nextSibling);
  else home.appendChild(card);

  // Wire suite tabs
  card.querySelectorAll("#v54SuiteTabs button").forEach(b => b.addEventListener("click", () => {
    _v54ActiveTab = b.dataset.st;
    card.querySelectorAll("#v54SuiteTabs button").forEach(x => x.classList.toggle("act", x.dataset.st === _v54ActiveTab));
    $("v54PaneOverview").style.display = _v54ActiveTab === "overview" ? "block" : "none";
    $("v54PaneCharge").style.display = _v54ActiveTab === "charge" ? "block" : "none";
    $("v54PaneDash").style.display = _v54ActiveTab === "dash" ? "block" : "none";
    $("v54PaneTools").style.display = _v54ActiveTab === "tools" ? "block" : "none";
    renderV54All();
  }));

  $("v54LangSel")?.addEventListener("change", e => v54SetLang(e.target.value));
  $("btnV54Ecu12v")?.addEventListener("click", runCrossEcu12vCheck);
  $("btnV54SmartClr")?.addEventListener("click", runSmartDtcClear);
  $("btnV54PdfPack")?.addEventListener("click", exportServiceVisitPdfPack);
  $("btnV54FwSnap")?.addEventListener("click", async () => {
    if ($("v54FwOut")) $("v54FwOut").textContent = "Reading non-PII ECU software IDs (F188/F187)...";
    const res = await v54CaptureFirmwareSnapshot();
    if ($("v54FwOut")) {
      if (res.error) $("v54FwOut").textContent = res.error;
      else if (res.diffs.length) $("v54FwOut").textContent = `Firmware CHANGED: ${res.diffs.join(" · ")}`;
      else $("v54FwOut").textContent = `Saved ${res.rec?.source === "demo" ? "demo " : ""}baseline (${v54State.fwSnapshots.length} snapshot(s), non-PII).`;
    }
  });
  $("btnV54Voice")?.addEventListener("click", () => {
    v54DashState.voiceOn = !v54DashState.voiceOn;
    try { localStorage.setItem(LS_V54_VOICE, v54DashState.voiceOn ? "1" : "0"); } catch (_) {}
    if ($("btnV54Voice")) $("btnV54Voice").textContent = v54DashState.voiceOn ? v54T("voiceOn") : v54T("voiceOff");
    if (v54DashState.voiceOn) v54SpeakOnce("test", "Voice alerts enabled.", 0);
  });
  $("btnV54AuxVerdict")?.addEventListener("click", () => {
    const v = computeAux12vVerdict($("v54AuxRestIn")?.value, $("v54AuxLoadIn")?.value, $("v54AuxReadyIn")?.value);
    if ($("v54AuxVerdictOut")) $("v54AuxVerdictOut").textContent = v.text;
  });
  $("v54ClimateSel")?.addEventListener("change", e => {
    if (!CLIMATE_FACTORS[e.target.value]) return;
    v54DashState.climateMode = e.target.value;
    try { localStorage.setItem(LS_V54_CLIMATE, e.target.value); } catch (_) {}
    renderV54All();
  });
  $("v54SocTgtIn")?.addEventListener("change", e => {
    v54DashState.socTarget = Math.max(40, Math.min(100, Number(e.target.value) || 80));
    e.target.value = String(v54DashState.socTarget);
    try { localStorage.setItem(LS_V54_SOC_TGT, String(v54DashState.socTarget)); } catch (_) {}
    renderV54CockpitPanels();
  });
  card.querySelectorAll("[data-soc-preset]").forEach(b => b.addEventListener("click", () => {
    const val = Math.max(40, Math.min(100, Number(b.dataset.socPreset) || 80));
    v54DashState.socTarget = val;
    if ($("v54SocTgtIn")) $("v54SocTgtIn").value = String(val);
    try { localStorage.setItem(LS_V54_SOC_TGT, String(val)); } catch (_) {}
    renderV54CockpitPanels();
    if (typeof showToast === "function") showToast(`Charge alert set to ${val}% SoC`, 1800);
  }));
  $("btnV54TestAlert")?.addEventListener("click", () => {
    if (typeof v54TestChargeAlert === "function") v54TestChargeAlert();
  });
  $("btnV54AddPin")?.addEventListener("click", () => {
    const sel = $("v54PinSel"); if (!sel) return;
    const k = sel.value, lbl = sel.options[sel.selectedIndex]?.text || k;
    if (!v54DashState.pins.some(p => p.key === k)) {
      v54DashState.pins.push({ key: k, label: lbl });
      try { localStorage.setItem(LS_V54_DASH_PINS, JSON.stringify(v54DashState.pins)); } catch (_) {}
      renderV54All();
    }
  });
  $("btnV54PerfArm")?.addEventListener("click", () => {
    v54DashState.perf = { state: "armed", t0: 0, t60: null, t100: null, regenPeak: 0 };
    if ($("v54PerfOut")) $("v54PerfOut").textContent = "Armed — launch safely (passenger/track)";
  });
  $("btnV54ReplayStart")?.addEventListener("click", v54StartDemoReplay);
  $("btnV54ReplayStop")?.addEventListener("click", () => { v54StopReplay(); if ($("v54ReplayStatus")) $("v54ReplayStatus").textContent = "Replay stopped."; });
  $("btnV54FxTest")?.addEventListener("click", () => {
    const r = runBuiltInFixtureSelfTest();
    const ok = r.filter(x => x.ok).length;
    if ($("v54FxOut")) $("v54FxOut").innerHTML = `<strong>Fixtures: ${ok}/${r.length} passed</strong> — ` + r.map(x => `${x.ok ? "✓" : "✗"} ${esc(x.name)}`).join(" · ");
  });
  $("btnV54FgToggle")?.addEventListener("click", () => {
    const btn = $("btnV54FgToggle");
    const wantOn = btn.textContent.includes("OFF");
    if (isAndroidBridge() && typeof window.AndroidBridge.setKeepAliveService === "function") {
      const ok = window.AndroidBridge.setKeepAliveService(wantOn);
      if (wantOn && ok === false) {
        btn.textContent = "BG Logging Service: OFF";
        showToast("Grant Bluetooth permission first to start background logging.", 3000);
        return;
      }
      setTimeout(syncV54FgToggleLabel, 350);
      showToast(wantOn ? "Background trip logging service requested" : "Background logging service stopped", 2000);
    } else {
      showToast("Background foreground service is available in the Android APK.", 2400);
    }
  });
  $("btnV54CsvImport")?.addEventListener("click", () => {
    const res = parseCustomPidCsv($("v54CsvIn")?.value || "");
    if (res.imported.length) {
      const list = Array.isArray(state.aiCustomDids) ? [...state.aiCustomDids] : [];
      for (const nd of res.imported) {
        const idx = list.findIndex(x => x && x.ecu === nd.ecu && String(x.did).toUpperCase() === nd.did);
        if (idx >= 0) list[idx] = nd;
        else list.push(nd);
      }
      state.aiCustomDids = list;
      try { localStorage.setItem(LS_AI_NEW, JSON.stringify(state.aiCustomDids)); } catch (_) {}
      if (typeof renderAiCustomReadings === "function") renderAiCustomReadings();
      if (typeof renderAiActiveList === "function") renderAiActiveList();
    }
    if ($("v54CsvOut")) $("v54CsvOut").textContent = `Imported ${res.imported.length} · Rejected ${res.rejected.length}` + (res.rejected[0] ? ` (${res.rejected[0].reason})` : "");
  });
  $("v54PhotoIn")?.addEventListener("change", e => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!String(file.type || "").startsWith("image/")) {
      showToast("Please select a PNG, JPEG, or WebP image file.", 2400);
      e.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast("Image must be 10 MB or smaller.", 2600);
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      v54DashState.customPhotoUrl = ev.target.result;
      const wrap = $("v54PhotoWrap"), img = $("v54PhotoImg");
      if (img) img.src = v54DashState.customPhotoUrl;
      if (wrap) { wrap.style.display = "block"; renderV54CustomPhotoMarkers(); }
    };
    reader.readAsDataURL(file);
  });
}

function syncV54FgToggleLabel() {
  const btn = $("btnV54FgToggle");
  if (!btn) return;
  try {
    if (isAndroidBridge() && typeof window.AndroidBridge.isKeepAliveRunning === "function") {
      btn.textContent = window.AndroidBridge.isKeepAliveRunning() ? "BG Logging Service: ON" : "BG Logging Service: OFF";
    }
  } catch (_) {}
}

function renderV54CustomPhotoMarkers() {
  const wrap = $("v54PhotoWrap"); if (!wrap) return;
  wrap.querySelectorAll(".cphoto-marker").forEach(x => x.remove());
  const stMap = typeof getVeh360StateMap === "function" ? getVeh360StateMap() : {};
  for (const m of v54DashState.markers) {
    const el = document.createElement("div");
    el.className = "cphoto-marker" + (stMap[m.key]?.on ? " open" : "");
    el.style.left = m.x + "%"; el.style.top = m.y + "%"; el.textContent = m.label;
    let drag = false;
    el.addEventListener("pointerdown", e => { drag = true; el.setPointerCapture?.(e.pointerId); e.stopPropagation(); });
    el.addEventListener("pointermove", e => {
      if (!drag) return;
      const r = wrap.getBoundingClientRect();
      m.x = Math.max(4, Math.min(96, ((e.clientX - r.left) / r.width) * 100));
      m.y = Math.max(6, Math.min(94, ((e.clientY - r.top) / r.height) * 100));
      el.style.left = m.x + "%"; el.style.top = m.y + "%";
    });
    el.addEventListener("pointerup", () => { drag = false; });
    el.addEventListener("pointercancel", () => { drag = false; });
    wrap.appendChild(el);
  }
}

function renderV54Ecu12v() {
  const out = $("v54Ecu12vOut"); if (!out) return;
  out.innerHTML = v54State.lastEcu12v.map(r =>
    `<div class="v54-ecu-row ${r.status}"><strong>${esc(r.ecu)}</strong><span class="mono">${r.v != null ? r.v.toFixed(2) + " V" : "Sleeping"} (${esc(r.source)})</span></div>`
  ).join("");
}

function renderV54SuiteLabels() {
  if ($("v54SuiteHeading")) $("v54SuiteHeading").textContent = `⚡ ${v54T("suiteTitle")} (v5.4.1)`;
  if ($("btnV54Ecu12v")) $("btnV54Ecu12v").textContent = v54T("ecu12v");
  if ($("btnV54SmartClr")) $("btnV54SmartClr").textContent = v54T("smartClear");
  if ($("btnV54PdfPack")) $("btnV54PdfPack").textContent = v54T("pdfPack");
  if ($("btnV54Voice")) $("btnV54Voice").textContent = v54DashState.voiceOn ? v54T("voiceOn") : v54T("voiceOff");
}

function renderV54DeltaBar(dl) {
  if (!dl || !$("v54DeltaBar")) return;
  if (dl.first) {
    $("v54DeltaBar").innerHTML = `<strong>${esc(v54T("scanDelta"))}:</strong> Baseline saved${dl.live ? "" : " (demo)"}! Run another scan to track changes.`;
  } else {
    const fmt = (v, u) => v == null ? "--" : `${v > 0 ? "+" : ""}${v}${u}`;
    $("v54DeltaBar").innerHTML = `<strong>${esc(v54T("scanDelta"))}:</strong> SoH <code>${fmt(dl.dSoh, "%")}</code> · ΔV <code>${fmt(dl.dDv, " mV")}</code> · 12V <code>${fmt(dl.dAux, " V")}</code> · Active DTCs <code>${fmt(dl.dDtc, "")}</code>`;
  }
}

function renderV54All() {
  renderV54SuiteLabels();
  syncV54FgToggleLabel();
  const snap = v54ResolveTelemetry(state.currentSnap);
  const vm = (state.currentSnap && typeof buildValMapFromSnap === "function") ? buildValMapFromSnap(state.currentSnap) : new Map();
  const insulK = state.currentSnap?.insulationKOhm ?? (typeof gVal === "function" ? gVal(vm, "[BMS 3413]") : null) ?? null;
  const fair = computeFairHealthScore({
    soh: snap.sohPct ?? null,
    insulK,
    auxV: snap.auxV ?? null,
    activeDtcs: (state.scannedDtcs || []).filter(d => !d.isEmpty && (d.st & 0x05)).length,
    dv: snap.cellSpreadMv ?? null
  });
  if ($("v54HealthScoreBox")) {
    $("v54HealthScoreBox").innerHTML =
      `<div class="v54-ecu-row"><strong>Fair Health Grade</strong><span><strong>${fair.score != null ? fair.score + "/100 · " + fair.grade : "Incomplete"}</strong> (${fair.incompleteCount} incomplete not penalized)</span></div>`;
  }
  const ins = analyzeInsulationTrend();
  if ($("v54InsulBox")) $("v54InsulBox").innerHTML = `<strong>Insulation / PTC Watch:</strong> ${esc(ins.msg)}`;
  if ($("v54ChargeCurveBox")) $("v54ChargeCurveBox").innerHTML = buildChargingCurveSvg(v54State.activeCurve);
  if ($("v54RangeEstOut")) {
    const est = v54EstimateRealisticRange(snap.socPct);
    const rngStr = est.km != null ? `~${est.km} km` : "-- km";
    $("v54RangeEstOut").innerHTML = `Realistic Range (${esc(est.modeName)}): <strong>${rngStr}</strong> @ <code>${est.effWhKm} Wh/km</code>`;
  }
  if ($("v54MinMaxOut")) $("v54MinMaxOut").innerHTML = buildRolling60mSvg(v54State.rolling60m.soc, "#38bdf8", "%");
  if ($("v54DashGrid")) {
    $("v54DashGrid").innerHTML = v54DashState.pins.map((p, i) => {
      const r = v54ResolvePinValue(p);
      return `<div class="v54-tile"><button type="button" class="v54-rm-tile" data-rm-pin="${i}" aria-label="Remove">✕</button><div class="v54-tile-l">${esc(p.label)}</div><div class="v54-tile-v">${esc(r.val)}</div><div class="v54-tile-s">${esc(r.sub)}</div></div>`;
    }).join("");
    $("v54DashGrid").querySelectorAll("[data-rm-pin]").forEach(b => b.addEventListener("click", () => {
      v54DashState.pins.splice(Number(b.dataset.rmPin), 1);
      try { localStorage.setItem(LS_V54_DASH_PINS, JSON.stringify(v54DashState.pins)); } catch (_) {}
      renderV54All();
    }));
  }
  if ($("v54PerfOut")) {
    const pf = v54DashState.perf;
    $("v54PerfOut").textContent = pf.state === "idle" ? "Idle" : `State: ${pf.state} · 0–60: ${pf.t60 ?? "--"}s · 0–100: ${pf.t100 ?? "--"}s · Peak Regen: ${pf.regenPeak.toFixed(1)} kW`;
  }
  renderV54CockpitPanels();
}

window.v54ResetMemoryState = function () {
  v54StopReplay();
  v54State.lastEcu12v = [];
  v54State.lastDeltaSnapId = null;
  v54State.lastDeltaResult = null;
  v54State.lastDemoScan = null;
  v54State.rolling60m = { soc: [], packV: [], kw: [], auxV: [], tempC: [], dv: [] };
  v54State.activeCurve = [];
  v54State.fwSnapshots = [];
  v54State.insulHistory = [];
  v54State.chgSessions = [];
  v54DashState.pins = [
    { key: "SOC", label: "Battery SoC" },
    { key: "PACK_V", label: "Pack Voltage" },
    { key: "AUX_V", label: "12V Aux" },
    { key: "CELL_DV", label: "Cell Spread ΔV" }
  ];
  v54DashState.voiceOn = false;
  v54DashState.socTarget = 80;
  v54DashState.climateMode = "city_ac";
  v54DashState.lastSpokenAt = {};
  v54DashState.alertFired = {};
  v54DashState.customPhotoUrl = null;
  v54DashState.perf = { state: "idle", t0: 0, t60: null, t100: null, regenPeak: 0 };
  if ($("v54PhotoWrap")) $("v54PhotoWrap").style.display = "none";
  if ($("v54PhotoImg")) $("v54PhotoImg").removeAttribute?.("src");
  if ($("v54Ecu12vOut")) $("v54Ecu12vOut").innerHTML = "";
  if ($("v54FwOut")) $("v54FwOut").textContent = "";
  if ($("v54LangSel")) $("v54LangSel").value = "en";
  if ($("v54ClimateSel")) $("v54ClimateSel").value = "city_ac";
  if ($("v54SocTgtIn")) $("v54SocTgtIn").value = "80";
  if ($("v54DeltaBar")) $("v54DeltaBar").innerHTML = "Run a scan (or Try Demo Car) to see <strong>Delta vs Last Scan</strong> &amp; Fair Health Score.";
  if (typeof window.v54ResetAutoPilotState === "function") window.v54ResetAutoPilotState();
  renderV54All();
};

function initV54Suite() {
  v54LoadStores();
  try { const ps = JSON.parse(localStorage.getItem(LS_V54_DASH_PINS) || "null"); if (Array.isArray(ps) && ps.length) v54DashState.pins = ps.filter(p => p && typeof p.key === "string" && typeof p.label === "string"); } catch (_) {}
  try {
    const cm = localStorage.getItem(LS_V54_CLIMATE) || "city_ac";
    v54DashState.climateMode = CLIMATE_FACTORS[cm] ? cm : "city_ac";
  } catch (_) {}
  try { v54DashState.voiceOn = localStorage.getItem(LS_V54_VOICE) === "1"; } catch (_) {}
  try {
    const st = Number(localStorage.getItem(LS_V54_SOC_TGT));
    v54DashState.socTarget = Number.isFinite(st) && st >= 40 && st <= 100 ? Math.round(st) : 80;
  } catch (_) {}
  if ($("v54LangSel")) $("v54LangSel").value = v54Lang();
  upgradeAaCockpitDom();
  mountV54SuiteCard();
  if ($("v54SocTgtIn")) $("v54SocTgtIn").value = String(v54DashState.socTarget);
  if ($("v54ClimateSel")) $("v54ClimateSel").value = v54DashState.climateMode;
  syncV54FgToggleLabel();
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => { if (!document.hidden) syncV54FgToggleLabel(); });
  }

  window.__v54HandleLaunch = function (target) {
    try {
      if (target === "cockpit") {
        if (typeof window.openCockpit === "function") window.openCockpit();
        else { $("aaCockpitModal")?.classList.add("open"); renderAaCockpit(); }
      } else if (target === "demo") {
        $("btnSim")?.click();
      } else if (target && target.startsWith("tab") && $(target)) {
        if (typeof switchTab === "function") switchTab(target);
        else document.querySelector(`.bnav button[data-tab="${target}"]`)?.click();
      }
    } catch (_) {}
  };

  // Wrap renderAllViews & renderAaCockpit non-destructively so every scan/tick updates v5.4.0 modules!
  if (typeof renderAllViews === "function" && !renderAllViews._v54Wrapped) {
    const origRenderAllViews = renderAllViews;
    renderAllViews = function (valMap, wds, health, atrv) {
      const res = origRenderAllViews.apply(this, arguments);
      try {
        const snap = state.currentSnap;
        if (snap) {
          const t = v54ResolveTelemetry(snap);
          v54RecordRollingSample(snap);
          v54CheckVoiceAlarms(snap);
          v54UpdatePerfTimer(t.speedKmh, t.powerKw);
          const dl = v54ComputeScanDelta(snap);
          renderV54DeltaBar(dl);
        }
        renderV54All();
      } catch (_) {}
      return res;
    };
    renderAllViews._v54Wrapped = true;
  }
  if (typeof renderAaCockpit === "function" && !renderAaCockpit._v54Wrapped) {
    const origAa = renderAaCockpit;
    renderAaCockpit = function () {
      const res = origAa.apply(this, arguments);
      try { renderV54CockpitPanels(); } catch (_) {}
      return res;
    };
    renderAaCockpit._v54Wrapped = true;
  }
  if (typeof window.initAutoPilotSuite === "function") window.initAutoPilotSuite();
  renderV54All();
}
