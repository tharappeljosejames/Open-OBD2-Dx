# Architecture Overview

**Punch.ev Care Pro** is a zero-Gradle, lean Android application (`v6.1.0`) wrapping a single-file diagnostic web engine (`assets/index.html`, served over virtual HTTPS `https://appassets.androidplatform.net/`) inside a hardened native WebView with Classic Bluetooth SPP and BLE GATT bridges. All local diagnostics default offline (`Online Direct Connection = OFF`).

```mermaid
flowchart LR
    subgraph UI["assets/index.html (Single-File Engine · src/web/*)"]
      Tabs["Health · Monitor · DTCs · Sensors · History · Tests · Tech"]
      AutoPilot["06-auto-pilot-diagnostics.js\nAuto-Scan -> DTCs -> FW -> Live Poll\nAnomaly Flagging & Manual Fix Guide"]
      PolicyJS["assertSafeCommand(cmd, expert)"]
      Cache["_eqCache + SENSORS_BY_KEY (O(1))"]
      Dict["Offline DTC Dict (2,478 OEM + 195 SAE + 109 FTB)"]
    end

    subgraph Native["Android Shell (in.punchev.carepro)"]
      Main["MainActivity.java\nInsets · Dialogs · File Picker · TTS\nMediaStore · printPage/printHtml · FGS"]
      Obd["ObdBridge.java\nassertSafeCommand(cmd, expertMode)\nRFCOMM SPP + BLE GATT (MTU 247)"]
      Svc["ObdKeepAliveService.java\nconnectedDevice FGS · BigTextStyle\nDisconnect Handler & Alerts"]
      Tile["PunchEvQuickTileService.java\nQuick Settings Cockpit Tile"]
      State["VehicleTelemetryState.java\nThread-safe Non-PII Snapshot"]
    end

    subgraph Car["Tata Punch.ev CAN Bus (11-bit 500k)"]
      ECUs["BMS 785/78D · VECU 7E3/7EB · DCDC 784/78C\nBCM 701/709 · MCU 783/78B · OBC 786/78E\nPEPS 710/718 · IMMO 704/70C"]
    end

    Tabs --> AutoPilot
    AutoPilot --> Svc
    Tabs --> PolicyJS --> Obd
    Tabs --> Cache
    Tabs --> Dict
    Tabs --> Main
    Main --> Svc
    Svc -->|"ACTION_DISCONNECT"| Obd
    Main --> State
    Tile --> State
    Obd --> State
    Obd <-->|"BluetoothSocket SPP\nor BluetoothGatt UART"| ECUs
```

## 1. ECU Routing Table (ISO 15765-4, 11-bit 500 kbps)
| ECU | TX | RX | Default Session | DTC Command | Typical Sleep Behavior |
|---|---|---|---|---|---|
| `BMS` | `785` | `78D` | `10 03` | `19 02 FF` | Awake in `READY` / charging |
| `VECU` | `7E3` | `7EB` | `10 01` | `19 02 FF` | Awake in `READY` / charging |
| `DCDC` | `784` | `78C` | `10 03` | `19 02 FF` | Awake in `READY` / charging |
| `BCM` | `701` | `709` | `10 03` | `19 02 09` | Partial sleep possible when parked |
| `MCU` | `783` | `78B` | `10 03` | `19 02 FF` | Asleep during AC/DC charging |
| `OBC` | `786` | `78E` | `10 01` | `19 02 FF` | Awake only while AC plugged |
| `PEPS` | `710` | `718` | `10 03` | `19 02 FF` | Sleeps quickly when idle |
| `IMMO` | `704` | `70C` | `10 03` | `19 02 FF` | Opt-in in DTC Scanner |

## 2. Native JS ↔ Java Bridge API
- **`window.AndroidObd` ([`ObdBridge.java`](../src/in/punchev/carepro/ObdBridge.java)):**
  `isNativeConnected()`, `getLastDeviceJson()`, `hasBtPermissions()`, `requestBtPermissions()`, `listPairedClassicBt()`, `startBleScan()`, `stopBleScan()`, `connectClassicBt(addr)`, `connectBle(addr)`, `sendCmd(reqId, cmd, timeoutMs)`, `disconnect()`, `setExpertMode(bool)`, `isExpertMode()`. Package-private `disconnectWithReason(reason)` closes BT and notifies JS when triggered from the notification's **Disconnect** action.
  Callbacks: `window.__obdOnResp`, `window.__obdOnConnectResult`, `window.__obdOnBleDevice`, `window.__obdOnPermResult`, `window.__obdOnDisconnect`, `window.__obdOnKeepAliveAtrv`.
- **`window.AndroidBridge` ([`MainActivity.java`](../src/in/punchev/carepro/MainActivity.java)):**
  `saveFile(name, mime, content)` (`MediaStore` → `Downloads/PunchEV/` on API 29+ with leaked-row cleanup, permission-checked file write on API 26–28), `copyText(text)`, `printPage(title)`, `printHtml(title, html)`, `setKeepScreenOn(bool)`, `setTheme(isLight)`, `getAppVersion()`, `speakAlert(text)`, `setKeepAliveService(bool)` (returns `boolean`, checks API 34+ BT permission), `updateLiveNotification(text)`, `updateLiveNotificationRich(title, shortText, bigText)` (uses `ObdKeepAliveService.updateIfRunning()` directly without extra `startService()` IPC), `notifyChargeAlert(title, body)`, `isKeepAliveRunning()`, `updateCarTelemetry(json)`, `getCarTelemetryJson()`, `shareText(title, text)` (zero-permission `Intent.ACTION_SEND` chooser), `openExternalUrl(url)`.
  Hooks: `window.__onNativeBack()`, `window.__v54HandleLaunch(target)`.

## 3. Auto-Pilot Post-Connect Pipeline & Live Sync (`v5.4.1`)
- **Connection trigger (`__v54OnBtConnected`):** Fired after `initAdapter()` succeeds in `connectNativeAndroid()`, `reconnectLastAdapter()`, `connectSerial()`, and `btnBle` (not inside `initAdapter()`, preserving deterministic CI tests).
- **Pipeline (`runAutoConnectPipeline` in [`src/web/06-auto-pilot-diagnostics.js`](../src/web/06-auto-pilot-diagnostics.js)):**
  1. Start `ObdKeepAliveService` persistent notification (`SoC%`, `12V Aux`, `kW`, `Range`, `Temp`, `ΔV`, `Issues`, `Date/Time`, **Disconnect** & **Cockpit** actions).
  2. Run full read-only snapshot (`lab` / `deep` / `everyday`, default `lab` respecting `chkSkipUnsup`).
  3. Run `scanDtcEcus(DTC_SCAN_ECUS)`.
  4. Capture non-PII firmware baseline (`F188`/`F187`).
  5. Evaluate anomalies (`collectDetectedIssues()` — DTCs + watchdogs + `assessReading()`, downgrading unconfirmed `WATCHLIST` scaling mismatches to **Verify Formula**), render `#autoIssuesCard` + `#aaIssueBadge` with parked-safe manual fix steps, and launch `startOrResumeMonitor()`.
- **Live Monitor Tick (`__v54OnMonitorTick`):** Runs every `runMonitorLoop()` cycle to merge `state.mon.lastVals` into `state.currentSnap` / `state.currentDecoded` (in-memory only, keeping earlier full-scan DIDs intact), then updates `syncVeh360FromDecoded()`, `renderAaCockpit()`, `renderV54CockpitPanels()`, `syncCarTelemetryToNative()`, rolling charts (30 s persist throttle), voice/charge alerts, anomaly guide, and the rich persistent notification. Cockpit **Start Live** (`#btnAaLive`) toggles full `startOrResumeMonitor()` polling. **Disconnect** stays enabled during active polling.

## 4. Supported BLE GATT Profiles (Auto-Matched + Dynamic Fallback)
1. `vLinker MC-IOS`: Service `18F0` · TX `2AF1` · RX `2AF0`
2. `vLinker / ELM`: Service `E7810A71-...` · TX/RX `BEF8D6C9-...`
3. `Generic ELM`: Service `FFF0` · TX `FFF2` · RX `FFF1`
4. `Generic ELM`: Service `FFE0` · TX/RX `FFE1`
5. Dynamic fallback matching first service with writable + notifiable/indicatable characteristics.

## 5. Android Build Pipeline (`build.sh`)
Zero Gradle, zero AndroidX/Play Services bloat — compiles in ~10 seconds (`~450 KB` APK):
0. `python3 scripts/bundle_web.py` (syncs `shared/audit-core.js` → `backend/audit-core.js` and bundles `shared/audit-core.js` + `src/web/*` into `assets/index.html`)
1. `aapt2 compile` (`res/`)
2. `aapt2 link` (`AndroidManifest.xml`, `assets/`, `android-35/android.jar`, `versionCode 610`, `versionName "6.1.0"`)
3. `javac --release 11 -Xlint:deprecation` (`src/` + generated `R.java`) — **0 warnings, 0 errors**
4. `d8 --min-api 26` → `classes.dex`
5. Package `classes.dex` via Python `zipfile` + `zipalign -f -p 4`
6. Sign with `apksigner` (v1/v2/v3), print signer SHA-256 (`--release` refuses local dev keystore), & `apksigner verify --verbose`

## 6. Automated Verification Layers
1. **Built-in JS Unit Suite (`57` tests):** ISO-TP `0x22` & `0x19` parsers (incl. `ATH1` & 20-frame wrap-around), read-only & Expert safety allowlists, AI redaction & `punchev_ai_patch_v1` validation/rollback, 879-sensor catalog integrity, 12-model `TATA_EV_MODELS` catalog & 6 body-style 360° SVG checks, `matchesSensorQuery`, 360° read-only safety & feedback bundle checks, equation cache, calibration privacy scrub, real-car `2026-12-23` regressions, watchdogs, Aux Guard, history guards.
2. **Integration Scenarios (`10` scenarios):** Healthy READY, 12V pause/hard-stop, sleeping BMS, fast-frame caching, 2-strike `NRC 0x31`, `NRC 0x21` retry, `1001 → 7F → 1003` escalation, fault injection, 6 demo presets.
3. **Safety Fuzz Suite (`36` vectors):** 256-SID exhaustive sweep + 16 Expert Mode permanent hard-block checks.
4. **Built-in Fixture Self-Tests (`7` checks), SSOT Parity & Capacity/DPDP Regressions:** `tests/test_ssot_parity.js` verifies byte-identical `shared/audit-core.js` ↔ `backend/audit-core.js` and identical 12-model specs, scrubber, `evalEquationSafe`, and audit verdicts between Node and WebView.
5. **JVM Security & Telemetry Tests:** Verifies `ObdBridge.assertSafeCommand(cmd, expert)` (`53` vectors), `ObdBridge.parseAtrvVoltage` (`11` vectors), `MainActivity.resolveSafeAssetPath()`, and `MainActivity.isAllowedExternalUrl()` pinned allowlist directly on JVM.
6. **Security, SSOT & Hygiene Guard (`scripts/check_branch_sync.py`):** Verifies `allowBackup="false"`, `usesCleartextTraffic="false"`, virtual HTTPS origin (no `file://`), no wildcard `*.run.app`/`*.cloud.run`, SSOT byte sync, and no tracked `node_modules/` or keystores.
