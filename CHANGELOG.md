# Changelog

All notable changes to **Punch.ev Care Pro** are documented here.

## v6.0.0 — Consolidated Fully Offline Edition: Every Feature on `main` (2026-12-24)
Single consolidated offline branch (`versionCode 600`, `versionName "6.0.0"`, **zero `INTERNET`**, **`allowBackup="false"`**, original keystore `f79ff7b8…`):
### Added
- **Local Auto-Improve & Formula Solver Lab (`#autoLabCard`, `src/web/07-local-auto-improve.js`, `docs/AUTO_IMPROVE.md`):** 100% on-device scaling/offset/byte-width formula solver (`solveFormulaFromSamples`), cross-ECU `BMS` ↔ `VECU` validation, calibration bit-mask XOR finder, reversible overlay audit log with 1-tap Undo, opt-in high-confidence Auto-Apply (`>= 92%`, `>= 3` samples, default Review Only), and offline **Copy AI Review Prompt** handoff (zero network sockets).
- **Trend & Degradation Forecast (`#autoTrendCard`):** Local OLS linear regression (`fitLinearOLS`) over saved health snapshots, charging sessions, and top-of-charge drift.
- **Included Everything Already on `main`:** `v5.4.1`/`v5.4.2` Auto-Pilot post-connect pipeline, rich `BigTextStyle` persistent notification with working **Disconnect** & **Cockpit** actions, live Digital Cockpit / Android Auto sync, automatic out-of-range error flagging & manual fix guides, `cad9d52` audit hardening, revamped 4-mode Cockpit (`Drive`/`Battery`/`Charge`/`HUD` mirrored), charge-target alerts & offline TTS, Quick Settings Tile, app shortcuts, Wear OS scaffold, and Tier 1/2/4 suite.
### Changed
- Dropped direct HTTPS AI endpoints, ABRP relay, and Home Assistant/MQTT webhooks from active development — **`main` is now the single strictly offline branch.**

## v5.4.2 — Restored Original Keystore Signature for Seamless In-Place Upgrades (2026-12-24)
### Fixed
- **APK Signing Key Alignment (`versionCode 542`):** Rebuilt all **`v5.4.1`** upgrades (Auto-Pilot diagnostics, rich `BigTextStyle` notification with working **Disconnect**, live Cockpit/Android Auto sync, manual fix guides, and `cad9d52` audit hardening) using the repository's original signing certificate (`f79ff7b8…`, matching `v5.2.0` / `v5.3.0` / `v5.4.0` / `v5.5.0-auto` / `v5.5.1-auto`) so existing installs upgrade cleanly **in place** with **zero `INTERNET`** and **`allowBackup="false"`**.

## v5.4.1 — Auto-Pilot Diagnostics, Live Cockpit Sync, Rich Disconnect Notification & Manual Fix Guides (2026-12-24)
### Added
- **Auto-Start Persistent Notification with Rich EV Info & Working Disconnect (`ObdKeepAliveService.java`, `MainActivity.java`, `ObdBridge.java`):** Automatically starts on Bluetooth connect (Classic BT, BLE, Web BT/Serial, and auto-reconnect) and stops cleanly on disconnect. Uses `BigTextStyle` + `updateLiveNotificationRich()` to show **SoC%**, **12V Aux V**, **kW / Speed**, **Est. Range**, **Max Pack Temp**, **Cell Spread ΔV**, **Active Issue Count**, and **Date + Time** (`dd MMM yyyy · HH:mm:ss`), with **Disconnect** (`ACTION_DISCONNECT` → actually closes Bluetooth socket and notifies JS) and **Cockpit** (`extra_open_cockpit = true`) actions.
- **Auto-Pilot Post-Connect Pipeline (`src/web/06-auto-pilot-diagnostics.js`):** Connecting Bluetooth now automatically runs **1. All Sensors Snapshot** (configurable `All Sensors` / `Deep EV` / `Fast Core`, respects learned unsupported DIDs) → **2. Multi-ECU DTC Scan (`DTC_SCAN_ECUS`)** → **3. Non-PII Firmware IDs (`F188`/`F187`)** → **4. Live Background Polling**, guarded strictly by Read-Only defaults and the 12V Aux Guard. Includes **Auto-Scan on Connect** toggle, step pills, **Run Full Auto**, **Stop**, and **Open Cockpit** buttons; `Disconnect` stays enabled even while background polling is active.
- **Automatic Out-of-Range Error Flagging & Parked-Safe Manual Fix Guide (`#autoIssuesCard`):** Automatically aggregates active/pending/historical DTCs (`buildDtcGuidance()`), safety watchdogs, and every out-of-range sensor reading (`assessReading()`), downgrading unconfirmed `WATCHLIST` scaling mismatches to **Verify Formula** to prevent false criticals. Displays collapsible manual fix steps (12V Aux, Cell Balance, Over/Under Voltage, Pack Temp, HV Insulation/PTC, AC/DC Port Pin Heat, Motor/Inverter, AC Mains, HVIL/Brake/Key Fob, generic ranges) with **Inspect Live ↗**, **Copy Fix Steps**, live Cockpit `#aaIssueBadge`, and single-shot native critical alerts.

### Fixed
- **Live Digital Cockpit & Android Auto Polling Sync:** Wired `window.__v54OnMonitorTick()` inside `runMonitorLoop()` to merge live `state.mon.lastVals` into `state.currentSnap` / `state.currentDecoded` (preserving earlier full-scan DIDs without spamming `localStorage` history), refresh `syncVeh360FromDecoded()`, `renderAaCockpit()`, `renderV54CockpitPanels()`, `syncCarTelemetryToNative()`, rolling charts, voice/charge alarms, performance timer, anomaly guide, and rich persistent notification every cycle. Rebound Cockpit **Start Live** (`#btnAaLive`) to run full `startOrResumeMonitor()` polling instead of exterior-only 360° DIDs.

## v5.4.0 — Revamped Digital Cockpit, Persistent Service, Charge Alerts & Pro EV Suite (2026-12-24)
### Fixed
- **Codebase Audit & Hardening Fixes:**
  - Restored CI pass by adding `style: {}` to `.github/workflows/ci.yml`'s `querySelector()` mock and guarding `grid.style` in `renderV54CockpitPanels()`; added regression checks to CI.
  - Added missing `copyTextSafe()` and `copyText()` helpers (previously throwing `ReferenceError` across 8 call sites) and `AndroidBridge.printHtml()` for Service Visit PDF Packs.
  - Re-wired `initV54Suite()` to wrap `renderAllViews` (instead of nonexistent `renderAll`), fixed `refreshCurrentRender()` calls in the Sensor Inspector editor, exposed `window.openCockpit` globally, and fixed `__v54HandleLaunch()` tab switching (`switchTab`).
  - Fixed `scrubForAi()` template regex escaping (`\\s`) for pretty-printed JSON secret DIDs, fixed DPDP `eraseAllLocalData()` to remove `punchev_care_v54_lang` and reset v5.4 in-memory state, and restricted `openExternalSafe` browser fallbacks to `https://` / `mailto:`.
  - Guarded `ObdKeepAliveService` and `MainActivity.setKeepAliveService()` against Android 14+ `connectedDevice` foreground-service `SecurityException` crashes (`START_NOT_STICKY`), added `HostValidator` allowlisting for non-debuggable `PunchEvCarAppService` builds, hardened `ObdBridge` (`AtomicLong` epoch, BLE scan throttling, 64 KB buffer caps, BLE write-timeout detection, MAC validation, synchronous GATT close on shutdown), and fixed `VehicleTelemetryState` null/race handling.
  - Isolated Demo/Replay from real `localStorage` histories and push alerts, deduplicated `v54ComputeScanDelta` by snapshot ID, hardened `runSmartDtcClear()` and `clearEcuDtcs()` positive `0x54` checks, wired live non-PII `F188`/`F187` firmware reads, added optional `READY 12V` input to prevent false DC-DC warnings when parked, fixed `v54EstimateRealisticRange()` (`defaultWhKm` & `null` SoC), fixed `parseCustomPidCsv()` (`max=0` & secret DID block), hardened `parseUds19()`, capped `_eqCache`, fixed `buildDevFeedbackPayload.redactions`, fixed light-theme `aaSocNum` contrast, fixed `btnPrefsSave` zero-tariff coercion, and synced embedded `assets/index.html` version tags to `5.4.0`.
- **Digital Cockpit Angle/Spin/Drag Bugs (`#aaCockpitModal`):** Added missing `Pass (L)` and `↻ Spin` controls, pointer drag/orbit directly on `#aaStageBody`, live `#aaAnglePill` badge, and synchronized `angle`, `pitch`, and `studioAngle` updates across every preset so toggling Studio ↔ 3D never jumps angles.
- **CSV Custom PID Importer & Shortcut Launch:** Fixed `evalEquationSafe()` raw `A/B/C/D` validation, added abbreviated `Short,PID,Eq` header handling, and wired `extra_start_demo` shortcut directly to `#btnSim`.

### Added
- **Revamped Digital Cockpit & Glassmorphic UI:** Added `Drive`, `Battery`, `Charge`, and `HUD` mode tabs, SVG radial Speed & Power/Regen arc gauges, 12-sensor thermal map strip, dynamic ambient state glow (charging / regen / 12V alert), mirrored windshield HUD (`#btnHudMirror`), and Dark/Light refinements.
- **Opt-In Persistent Foreground Service & Smart Alerts (`ObdKeepAliveService.java`):** `connectedDevice` foreground service (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CONNECTED_DEVICE`, `POST_NOTIFICATIONS`; still **zero `INTERNET`**) keeps live OBD2 polling/logging alive with ongoing status + 1-tap **Stop** action. High-priority alert channel fires on user-set charging SoC target (`70%`/`80%`/`90%`/`100%` chips or custom %, with hysteresis reset + **Test Charge Alert** button), low SoC (`<= 15%`), high temp (`> 45 °C`), and low 12V aux, plus opt-in offline Android `TextToSpeech` voice alerts.
- **Tier 1 Diagnostics:** Cross-ECU 12V voltage check, Smart DTC Clear (archives pre-clear JSON + clears only dirty ECUs), Fair Health Score (`Incomplete ≠ Failed`, ΔV info-only), Post-Scan Delta tracker, adapter fingerprinting & ELM327 v1.4/v2.1 clone frame repair, 1-hour rolling min/max sparklines, built-in real-car hex fixtures (`tests/fixtures/`), and GitHub YAML issue templates (`.github/ISSUE_TEMPLATE/`).
- **Tier 2 Ownership Tools:** Custom pinned dashboard tiles, CCS2/AC charging curve & BMS limit analyzer, monsoon insulation/PTC drift watch, non-PII ECU firmware diff tracker, Demo Drive/Charge replay mode, 12V resting/load verdict calculator, Service Visit PDF Pack exporter, custom car photo uploader with draggable markers, climate/driving profile range estimator, 0–60/0–100 & peak-regen timer, Torque/Car Scanner read-only `0x22` CSV PID importer, and 6-language offline i18n pack (`EN`, `ML`, `TA`, `HI`, `KN`, `MR`).
- **Tier 3 Offline & Tier 4 Engineering:** Android Quick Settings Tile (`PunchEvQuickTileService`), launcher app shortcuts (`res/xml/shortcuts.xml`), Gradle-ready Wear OS tile scaffold (`wear-os/`), offline Community Anomalies Reference card, modular `src/web/` bundler (`scripts/bundle_web.py`), dual-branch leak & drift guard (`scripts/check_branch_sync.py`), and CI-secret keystore signing support in `.github/workflows/ci.yml`.
- **Zero-`INTERNET` Kept Intact:** Networked relays (ABRP, Home Assistant/MQTT) live strictly on the private AI/Auto repository (`v5.5.0-auto`).

## v5.2.0 — Aux Guard Precision Fix, Bluetooth Keep-Alive, Studio 360° Renders & Android Auto (2026-12-24)
### Fixed
- **12V Aux Guard False Cutoffs (> 12.5 V):**
  - Replaced loose `r.match(/(\d+(?:\.\d+)?)/)` parsing with strict `parseAtrvVoltage()` in **both** JS (`assets/index.html`) and native Java (`ObdBridge.parseAtrvVoltage`), rejecting hex/NRC frames (e.g., `"7F 22 31"` no longer parses as `7.0 V <= 12.3 V`).
  - Added 2-sample confirmation retry on transient low `ATRV` readings (compressor/fan dips), configurable adapter ADC offset calibration (`#prefAuxOffsetIn`, `-0.50` to `+0.80 V`), dynamic threshold display on `#auxGuardPill`, and automatic Live Monitor resume after soft-pause once voltage recovers (`>= warnV + 0.08 V`).
  - Removed the arbitrary 60 s auto-pause on `btnVeh360Live` and raised `INSP_IDLE_MS` from `60 s` to `15 min` (`900 s`) so monitoring runs continuously until hard/soft Aux Guard limits or user stop.
- **Bluetooth Idle Disconnects (`ObdBridge.java`):**
  - Added a `ScheduledExecutorService` 15 s idle `ATRV` heartbeat pushing `window.__obdOnKeepAliveAtrv` back to the WebView whenever no OBD traffic is active.
  - Acquired a bounded `PARTIAL_WAKE_LOCK` (`PunchEV:BtKeepAlive`, 60 min max; normal `WAKE_LOCK` permission in `AndroidManifest.xml`), requested `BluetoothGatt.CONNECTION_PRIORITY_HIGH` for BLE adapters, exposed `isNativeConnected()` + `getLastDeviceJson()`, and added 1-tap / 3-retry backoff reconnect (`#btnHdrReconnect`, `#btnAaReconnect`, `reconnectLastAdapter()`).
- **Mobile Header & Cockpit Overlay Polish:** Tightened `@media(max-width:430px)` header spacing (`45 px` clearance for `"v5.2"` badge at `390px`), moved `.v360-hint` below the stage viewport, wrapped cockpit studio image + SVG in shared 16:9 `.aa-media-box` for pixel-exact registration, widened `callout()` pills with right-edge auto-flip, and pixel-calibrated EPB rings/panel callouts across `front34`, `side_r`, `top`, and `rear34`.

### Added
- **5 Original Photorealistic Studio 360° Renders (`assets/car360/*.webp`, `95.6 KB` total):** Custom generated, watermark/logo-free Empowered Oxide dual-tone RHD micro-SUV renders (`front34`, `front`, `side_r`, `top`, `rear34`) with **Studio / 3D Live** toggle, 8 paint swatches + Black Roof toggle, and live glowing DRL/beam/indicator/door/bonnet/tailgate/CCS2/EPB overlays.
- **Full-Screen Landscape Coolwalk Car Cockpit (`#aaCockpitModal`):** Built right into the offline APK (`#btnOpenCockpit`, `#btnVeh360Cockpit`, `window.__onNativeBack` close support) with live SoC ring, range, kW/speed, 12V aux, cell temp/ΔV, status chips, 5-angle Studio/3D stage, and MV Act Sec. 184 driving-mode badge (`> 2 km/h`).
- **Gradle-Ready Android Auto `IOT` Module (`android-auto/`):** Standalone `androidx.car.app` module (`PunchEvCarAppService`, `PunchEvCarSession`, `PunchEvHomeScreen` `GridTemplate`, `PunchEvStatus360Screen` `ListTemplate`) wired to thread-safe `VehicleTelemetryState.java` (kept separate from zero-Gradle `build.sh` so offline APK builds stay fast and dependency-free).

## v5.1.0 — Legal & Regulatory Compliance Hardening (2026-12-24)
### Added
- **Compliance Guide & Templates (`docs/LEGAL.md`):** India-primary legal matrix covering **DPDP Act 2023 & DPDP Rules 2025** (incl. Phase III 13 May 2027 deadline), **Motor Vehicles Act 1988 Sec. 184**, **CMVR / AIS-156**, **IT Act 2000 Sec. 43/66**, **Trade Marks Act 1999 Sec. 30** nominative fair use, **Consumer Protection Act 2019**, **Copyright Act 1957**, and Google Play Data Safety checklist, plus editable DPDP Grievance Officer & Privacy Notice templates.
- **In-App Legal, Privacy & Data Rights Card (`#legalCard` in `Tech` tab):** Displays non-affiliation & trademark notices, itemized local-storage disclosures (`zero INTERNET` + `allowBackup="false"`), road-safety/anti-tampering summary, MIT "AS IS" disclaimer, and **Erase All Local Data** (`eraseAllLocalData()` wiping all 17 `localStorage` keys + resetting in-memory state).
- **Live Motion Caution Banner (`#motionGuardBar`):** Triggers automatically when live vehicle speed exceeds `2 km/h`, citing **MV Act, 1988 Sec. 184** handheld-use restrictions, with a session-only **Passenger View** dismiss (resets on disconnect/session reset).
- **Mandatory Setup Legal & Safety Acknowledgment (`#obChkLegal`):** Step 1 of the First-Time Setup Wizard now requires confirming 18+ age, parked/passenger use, non-OEM independent disclaimer, and local-only storage before continuing (`Skip` remains read-only safe).

### Changed
- **Zero Cloud Backup (`AndroidManifest.xml`):** Set `android:allowBackup="false"` on the offline APK so Android Auto Backup cannot silently sync local diagnostic snapshots or caches to cloud storage.
- **Non-OEM Diagnostic Summary Wording:** Reworded `#btnOpenCert`, `#certModal`, `buildCertSummaryText()`, command palette, share title, and print job name to **"Diagnostic Summary (Non-OEM)"** to prevent misleading warranty/statutory certification impressions.
- **Expert Mode Legal Notice (`#expertModal`):** Added explicit **warranty/service-history erasure** and **IT Act Sec. 43/66 & CMVR lawful-use** bullets alongside existing permanent command hard-blocks.
- **Version Bump:** Updated metadata, `MainActivity.getAppVersion()`, `ObdBridge` javadoc, `build.sh` (`versionCode 510`, `versionName "5.1.0"`), exports, and demo `ATZ` string to `v5.1.0`.

## v5.0.0 — Modern Commercial UI, First-Time Setup Wizard & EV Ownership Suite (2026-12-23)
### Added
- **Modern Commercial UI Design System:** Obsidian Dark Cockpit (`#070b14`) & Crisp Light Daylight (`#f4f6fa`) themes, `color-scheme` sync, compact 2-zone sticky header, monoline SVG bottom navigation (and vertical left rail on desktop `≥ 960px`), mobile bottom-sheet modals, `focus-visible` outlines, and `prefers-reduced-motion` support.
- **Native Android Theme Bar Sync (`MainActivity.setTheme` & `getAppVersion`):** Dynamically syncs Android status bar and navigation bar colors/icons across API 26–35 with zero `javac` deprecation warnings.
- **5-Step First-Time User Configuration Wizard (`#onboardModal`):** Auto-launches on first run (and re-openable anytime from **Tech → Run Setup Wizard** or **Quick Search**). Configures Tata.ev model, nickname, home tariff & currency (`₹`/`$`/`€`/`£`), driving efficiency, units (`km/°C` vs `mi/°F`), OBD2 adapter type + Android BT permission prompt, theme, Simple/Pro mode, alert chime, and Road-Safe (`10 01`) session preference.
- **Multi-Vehicle Garage Manager (`#garageModal`):** Save, switch, and delete local EV profiles with independent nicknames, models, tariffs, and efficiency baselines.
- **Smart Charge Time, LFP Taper & Trip Cost Calculator (`#chargeCalcModal`):** Estimates real-world AC/DC charging duration (including LFP 80–100% taper and vehicle max kW caps), wall energy loss, session cost, and City/Balanced/Highway/90% buffer range.
- **Commercial Used-EV & Warranty Health Certificate (`#certModal`):** Printable/shareable offline diagnostic summary with `A+`–`D` grade, 70% Tata warranty headroom visual bar, cell balance, thermal uniformity, insulation resistance, 12V aux, and DTC count.
- **EV Service & Maintenance Reminder Tracker (`History` tab):** Tracks monthly 100% LFP balance charges, tyre rotation, cabin A/C filter, brake/coolant inspection, 12V load test, and gearbox oil using scanned odometer with friendly baseline logging.
- **Live Session Telemetry Recorder (`Monitor` tab) & Saved Sessions (`History` tab):** Tracks peak power, peak regen, max speed, min 12V, max cell spread, and net kWh per session with one-tap save.
- **Quick Search & Command Palette (`Ctrl+K` / header search):** Jump across tabs, 879 sensors, DTC codes, 12 EV models, and commercial tools.
- **Full Offline App Backup & Restore (`punchev_care_full_backup_v2`):** Exports/imports history, garage profiles, maintenance logs, saved sessions, model, and preferences while keeping Expert Mode and AI Assist permanently locked on restore.

### Fixed
- **Live Monitor & Sensor Inspector AI Override Bugs:** Updated `runMonitorLoop()` and `readInspectorOnce()` to use `getEffectiveEquation(s)` and `getModelEquation(s, vm)` instead of raw `s[6]`.
- **Custom AI Read-Only DIDs Polling:** `buildPlan()` now includes sandbox-validated `state.aiCustomDids` in Deep/Lab modes (re-checked via read-only `assertSafeCommand`), decoded safely in `doSnapshot()` and displayed in `#aiCustomReadingsCard` without mutating `SENSORS`.
- **Android Hardware Back Button:** Updated `window.__onNativeBack` to close `aiModal` and all v5.0.0 modals cleanly.
- **Calibration Diff Table & Branding:** Added `.tbl` / `.tbl-wrap` styling on `#calDiffWrap`, replaced remaining hardcoded `Punch.ev` / `330V` references with active model values, raised tariff cap from `40` to `150`, and attached active model metadata inside `dlJson()`.

## v4.9.0 — Gated AI Assist Mode & Safe Patch Importer (2026-12-23)
### Added
- **Gated AI Assist Mode (`Tech` tab `#aiAssistCard`, locked by default):** Mirrors Expert Mode — always starts **`🔒 AI Locked`**, never persists across restarts, and unlocks only after privacy acknowledgment + typing `AI`.
- **Native Zero-Permission Share Bridge (`MainActivity.shareText`):** Uses `Intent.ACTION_SEND` (`text/plain`) so Android users can hand scrubbed prompts directly to Gemini, ChatGPT, Claude, etc. while keeping **zero `INTERNET` permission** in `AndroidManifest.xml`.
- **Confidential-Data Redaction Engine (`scrubForAi`):** Automatically removes VINs (`F190`), serials (`F18C`), secret/stalling DIDs, 17-char VIN strings, MAC addresses, emails, phone numbers, GPS coordinates, and API keys/tokens with live redaction count preview before handoff.
- **Agent-Aware Prompt Builder:** Presets for Gemini, ChatGPT, Claude, Ollama/Local OpenAI-Compat, and Generic JSON across 4 tasks (`formula`, `new_dids`, `debug`, `custom`), attaching active Tata.ev model context, Calibration diffs, DTCs, or 360° mismatches.
- **Optional Local/OpenAI-Compatible Endpoint (Chrome/Web Only):** Disabled inside the zero-`INTERNET` APK; in standalone Chrome allows opt-in `localhost`/`127.0.0.1`/LAN (`192.168.*`/`10.*`) or HTTPS calls with memory-only API key and explicit confirm dialog before every send.
- **Safe AI Patch Validator, Separate Overlay & Rollback (`punchev_ai_patch_v1`):** Extracts JSON from plain text or code fences, tests every formula via `evalEquationSafe()`, enforces `assertSafeCommand(..., false)` + secret denylist on new `0x22` DIDs, stores overrides (`punchev_ai_overrides_v1`) and custom DIDs (`punchev_ai_custom_dids_v1`) separately without mutating built-in `SENSORS` (`0..878`), previews side-by-side diffs, and supports **one-tap Rollback** (`punchev_ai_rollback_v1`).
- **Tests:** Added 4 unit tests (`57/57` unit tests) plus `sendToAiLocalEndpoint` security guard verification.

## v4.8.0 — Multi-Model Tata.ev Platform Support (2026-12-23)
### Added
- **12-variant Tata.ev Model Catalog (`TATA_EV_MODELS`) across 6 India RHD families:** Punch.ev (`35 kWh` LR verified `102S` + `25 kWh` MR), Nexon.ev (`45`, `40.5`, `30 kWh`), Curvv.ev (`55`, `45 kWh`), Tiago.ev (`24`, `19.2 kWh`), Tigor.ev / Xpres-T (`26 kWh`), and Harrier.ev (`75`, `65 kWh`).
- **Model Selector (`#evModelSel`)** in the Connection card (persisted in `punchev_care_v4_model`, defaults to `punch_ev_lr`) with transparent **Verified vs Inherited/Experimental** status pills and a quick **`📋 Calibrate`** button.
- **Dynamic Battery Physics & Safe Watchdogs:** Scales usable kWh (`CALC 875`), projected range, `₹` charge cost, lifetime kWh (`packVNom`), estimated series cell counts (`vAvg = (vmin+vmax)/2` when cell count is unknown so non-102S packs never trigger false `atomicOk` errors), LFP rest-voltage ceilings, and report/header branding.
- **6 Distinct 360° Body Silhouettes (`renderPunch360Svg`):** Real-world length/width/height ratios for `microsuv` (Punch.ev), `suv` (Nexon.ev), `coupe` (Curvv.ev fastback), `hatch` (Tiago.ev), `sedan` (Tigor.ev 3-box notchback), and `fullsuv` (Harrier.ev), with **front nose vs rear-left fender charge flaps**, connected rear LED tailbars, and roof-rail toggles.
- **Model-Tagged Exports & Tests:** Stamps `vehicleId`, `vehicleName`, `platform`, and `verificationStatus` into `punchev_calibration_bundle_v1` and `punchev_visual_feedback_v1` JSON; added 2 unit tests (`53/53` unit tests).

## v4.7.3 — Live Sensor Search & 360° Tata Punch.ev Exterior View (2026-12-23)
### Added
- **Live Sensor Search bar (`#liveSearch`) on `Health` tab:** Real-time filtering across all categories and tiers, clear (`×`) button, Escape-to-clear, and one-tap jump (`Open in Sensors Tab ↗`) when searching pre-scan or with 0 working matches.
- **Upgraded `Sensors` catalog search (`#qSearch`):** Shared multi-word AND matcher (`matchesSensorQuery()` supporting plain English, `22XXXX`, and `ECU:DID`), clear (`×`) button, Escape-to-clear, and inline **"Search all 879 catalog sensors"** fallback row.
- **Interactive 360° Live Tata Punch.ev Exterior View (`Health` tab, RHD India):** Offline perspective-projected 3D SVG turntable (drag/spin, `0°–359°` slider, `Front` / `Driver (R)` / `Rear` / `Pass (L)` / `Top` / `↻ Spin`) with hinged 4 doors (`FL`, `FR Driver`, `RL`, `RR`), bonnet, tailgate, full-width LED DRL lightbar, low/high beams, brake lights + high-mount center stop lamp, blinking amber turn indicators, reverse lamp, nose charge flap, interior dome light, and rear EPB rings.
- **Read-Only Exterior Polling & Naked-Eye Feedback Loop:** Polls 15 `BCM`/`VECU` status DIDs strictly read-only with 12V Aux Guard (plus `Live 1.5s` with 60 s/background auto-pause and 4 interactive Demo Car scenes). Highlights `BCM` vs `VECU` cross-check mismatches, persists **`✓ Match` / `✗ Wrong`** marks + notes in `punchev_veh360_fb_v1`, and exports privacy-scrubbed `punchev_visual_feedback_v1` JSON.
- **Tests & Fixes:** Fixed `refreshVeh360()` to decode `parseUds22()`'s `hex` field into bytes (`hexToBytes`), polished rear lamp/HMSL z-ordering & compass label radius, and added 3 unit tests (`51/51` unit tests).

## v4.7.2 — Reliability, Speed & Repository Cleanup (2026-12-23)
### Performance
- **Memoized equation compiler (`_eqCache`)** and hoisted bit/signed helper functions in `evalEquation()` — eliminates repeated `new Function(...)` compilation and GC churn during snapshots and 400 ms Live Monitor loops.
- **`O(1)` sensor lookup maps (`SENSORS_BY_KEY`, `FIRST_SENSOR_BY_KEY`)** replacing linear 879-element `.find`/`.filter` scans in `sensorsForKey()`, `openSensorInspectorByKey()`, `getCompanionDids()`, and `getCalScenarioKeys()`.

### Reliability & Safety Fixes
- **Android BLE fail-fast write error handling:** `ObdBridge.java` now tracks `bleWriteStatus` in `onCharacteristicWrite()` and fails fast on non-`GATT_SUCCESS` instead of timing out silently.
- **Cleaner Android BLE GATT release:** Delays `gatt.close()` by `80 ms` after `gatt.disconnect()` (unless shutting down) to avoid dropping disconnect handshakes on Android 10–14.
- **Faster Classic BT SPP drop detection:** Checks `classicSocket.isConnected()` inside `sendClassicCmd()`'s wait loop so abrupt adapter disconnects fire `onDisconnected` immediately.
- **Zero `javac` deprecation warnings:** Isolated legacy API `<30` `WindowInsets` and API `<33` BLE characteristic/descriptor writes behind tight `@SuppressWarnings("deprecation")` helpers.
- **`parseUds19()` `ATH1` FF/CF reassembly:** Added support for CAN-header-prefixed `10 XX / 21 / 22` multi-frame DTC responses alongside indexed `0:..F:` frames.
- **Aux 12V Guard before `0x14` Clear DTCs:** `clearEcuDtcs()` now verifies `ATRV` (`<12.40 V` pause / `≤12.30 V` hard stop) before issuing `14 FF FF FF`.
- **VECU-scoped Expert keep-alive:** `startExpertKeepAlive()` only transmits `3E00` while `state.activeEcu === "VECU"`, preventing wrong-ECU pings while cooling actuators are held.
- **Chiller abort guard:** `runAutoChiller()` checks `state.chillerAbort` right before commanding `2F 344D 0301` so Emergency Release never races an in-flight solenoid open.
- **Clean actuator readbacks:** `holdSingleActuator()` and `releaseSingleActuator()` now parse replies with `parseUds22()`.
- **Metadata & test polish:** Aligned `<meta description>`, manifest name, demo `ATZ` version, `#httpsWarn`, Tech tab guide, and added an Expert Mode 16-vector permanent hard-block sweep inside the UI Safety Fuzzer plus unit tests for `ATH1` DTC reassembly and equation/sensor caches (`48/48` unit tests).

### Repository & Docs
- Removed untracked `v4.6.0` build leftovers and superseded APKs from `main` (past release links re-pointed to immutable git tags so zero links break).
- Added [docs/SAFETY.md](docs/SAFETY.md), [docs/CALIBRATION.md](docs/CALIBRATION.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [CONTRIBUTING.md](CONTRIBUTING.md), `CHANGELOG.md`, and `.github/workflows/ci.yml`.

## v4.7.1 — Guided Calibration Bundle Recorder (2026-12-23)
- Added 7-scenario **One-Tap Calibration Bundle Recorder** in the `Monitor` tab (`brake`, `gear`, `ac`, `wake`, `drive`, `ac_chg`, `all_wl`).
- Always enforces `assertSafeCommand(..., false)` (strictly read-only) and excludes VIN (`F190`), `F18C`, and secret/stalling DIDs (`125B`, `4222`, `4428`, `5246`, `349A`, `354B`, `3590`, `7283`, `722D`).
- Generates `punchev_calibration_bundle_v1` JSON with optional dash/wall-meter ground truth, `12V` context, and an automatic `diffSummary` highlighting `MOVED` registers across steps.

## v4.7.0 — DTC Suite & Gated Expert Mode (2026-12-23)
- Added **DTCs** tab: multi-ECU UDS `0x19` scanner (`BMS`, `VECU`, `BCM 190209`, `DCDC`, `MCU`, `OBC`, `PEPS`, optional `IMMO`), Freeze Frame (`19 04`), JSON/CSV export, modulo-16 ISO-TP parser (`parseUds19`), offline 2,478-code Tata + 195 SAE + 109 FTB dictionary, and safe `3E00`-only Bus Discovery (`0x700–0x7F7`).
- Added **Dual-Loop Thermal Comparison** card on the `Monitor` tab and **Diagnostic Terminal** on the `Tech` tab.
- Added **gated Expert Mode** (defaults to `Read-Only` on launch, auto-disarms on disconnect/E-Stop, requires parked acknowledgment + typing `EXPERT`, synced to Java `ObdBridge.setExpertMode(boolean)`): unlocks `0x2F` cooling actuators + 6-step Auto Chiller test, `0x14` Clear DTCs, `0x31` RoutineControl, and raw diagnostic hex while keeping permanent hard-blocks on `34–37`, `11`, `2E`, `28`, `27`, `04`, `2F 3436`, secret keys, and `31 4Fxx/2002/FF00/200A`.
- Fixed `#expertBar` (Emergency Release All) to sit inside the sticky `<header class="hdr">` so it never scrolls off-screen.
- Fixed `"converter converter"` duplicate-word typo in `U132908`.

## v4.5.2 — Live Sensor Inspector (2026-12-23)
- Made every **Live Systems** card, **All Readings** row, and **102-Cell Pack Map** legend button open a live focus modal with industry-standard **P0–P3** refresh cadence, same-ECU companion reads, plain-English guides, `WATCHLIST` / `BMS 3527` caveats, `Boost to P0` pinning during Live Monitor, `60 s` & background auto-pause, and Android Back-button handling.

## v4.5.1 — Hardened Web App & Offline Native Android APK (2026-12-23)
- Wrapped the single-file app in a zero-dependency offline Android APK (`minSdk 26`, `targetSdk 35`, zero `INTERNET` permission) with native Classic BT SPP RFCOMM + BLE GATT bridges, `MediaStore` export, `PrintManager`, clipboard, `FLAG_KEEP_SCREEN_ON`, JSON file chooser, and adaptive launcher icon.
- Fixed `AudioContext` leak in `playAlertBeep()`, added `state.mon.runId` race/error guards, throttled `LS_CHG` writes, hardened `loadStorage()` & `validateAndNormalizeSnap()`, aligned 12V display to `.toFixed(2)`, added `12.3 V` trend line, removed the 32-card watchlist truncation, and added a change-feed footer notice.
