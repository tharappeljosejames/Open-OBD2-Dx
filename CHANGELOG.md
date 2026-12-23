# Changelog

All notable changes to **Punch.ev Care Pro** are documented here.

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
