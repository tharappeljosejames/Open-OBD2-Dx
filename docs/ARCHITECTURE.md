# Architecture Overview

**Punch.ev Care Pro** is a zero-dependency, offline Android application wrapping a single-file diagnostic web engine (`assets/index.html`) inside a hardened native WebView with Classic Bluetooth SPP and BLE GATT bridges.

```mermaid
flowchart LR
    subgraph UI["assets/index.html (Single-File Engine)"]
      Tabs["Health · Monitor · DTCs · Sensors · History · Tests · Tech"]
      PolicyJS["assertSafeCommand(cmd, expert)"]
      Cache["_eqCache + SENSORS_BY_KEY (O(1))"]
      Dict["Offline DTC Dict (2,478 OEM + 195 SAE + 109 FTB)"]
    end

    subgraph Native["Android Shell (in.punchev.carepro)"]
      Main["MainActivity.java\nInsets · Dialogs · File Picker\nMediaStore · PrintManager · KeepScreenOn"]
      Obd["ObdBridge.java\nassertSafeCommand(cmd, expertMode)\nRFCOMM SPP + BLE GATT (MTU 247)"]
    end

    subgraph Car["Tata Punch.ev CAN Bus (11-bit 500k)"]
      ECUs["BMS 785/78D · VECU 7E3/7EB · DCDC 784/78C\nBCM 701/709 · MCU 783/78B · OBC 786/78E\nPEPS 710/718 · IMMO 704/70C"]
    end

    Tabs --> PolicyJS --> Obd
    Tabs --> Cache
    Tabs --> Dict
    Tabs --> Main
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
  `hasBtPermissions()`, `requestBtPermissions()`, `listPairedClassicBt()`, `startBleScan()`, `stopBleScan()`, `connectClassicBt(addr)`, `connectBle(addr)`, `sendCmd(reqId, cmd, timeoutMs)`, `disconnect()`, `setExpertMode(bool)`, `isExpertMode()`.
  Callbacks: `window.__obdOnResp`, `window.__obdOnConnectResult`, `window.__obdOnBleDevice`, `window.__obdOnPermResult`, `window.__obdOnDisconnect`.
- **`window.AndroidBridge` ([`MainActivity.java`](../src/in/punchev/carepro/MainActivity.java)):**
  `saveFile(name, mime, content)` (`MediaStore` → `Downloads/PunchEV/` on API 29+, direct file on API 26–28), `copyText(text)`, `printPage(title)`, `setKeepScreenOn(bool)`, `shareText(title, text)` (zero-permission `Intent.ACTION_SEND` chooser for AI Assist handoff).
  Back navigation: `window.__onNativeBack()`.

## 3. Supported BLE GATT Profiles (Auto-Matched + Dynamic Fallback)
1. `vLinker MC-IOS`: Service `18F0` · TX `2AF1` · RX `2AF0`
2. `vLinker / ELM`: Service `E7810A71-...` · TX/RX `BEF8D6C9-...`
3. `Generic ELM`: Service `FFF0` · TX `FFF2` · RX `FFF1`
4. `Generic ELM`: Service `FFE0` · TX/RX `FFE1`
5. Dynamic fallback matching first service with writable + notifiable/indicatable characteristics.

## 4. Offline Android Build Pipeline (`build.sh`)
Zero Gradle, zero Maven, zero third-party dependencies — compiles in ~8 seconds:
1. `aapt2 compile` (`res/`)
2. `aapt2 link` (`AndroidManifest.xml`, `assets/index.html`, `android-35/android.jar`)
3. `javac --release 11` (`src/` + generated `R.java`) — **0 warnings, 0 errors**
4. `d8 --min-api 26` → `classes.dex`
5. Package `classes.dex` via Python `zipfile` + `zipalign -f -p 4`
6. Sign with `apksigner` (v1/v2/v3) & `apksigner verify --verbose`

## 5. Automated Verification Layers
1. **Built-in JS Unit Suite (`57` tests):** ISO-TP `0x22` & `0x19` parsers (incl. `ATH1` & 20-frame wrap-around), read-only & Expert safety allowlists, AI redaction & `punchev_ai_patch_v1` validation/rollback, 879-sensor catalog integrity, 12-model `TATA_EV_MODELS` catalog & 6 body-style 360° SVG checks, `matchesSensorQuery`, 360° read-only safety & feedback bundle checks, equation cache, calibration privacy scrub, real-car `2026-12-23` regressions, watchdogs, Aux Guard, history guards.
2. **Integration Scenarios (`10` scenarios):** Healthy READY, 12V pause/hard-stop, sleeping BMS, fast-frame caching, 2-strike `NRC 0x31`, `NRC 0x21` retry, `1001 → 7F → 1003` escalation, fault injection, 6 demo presets.
3. **Safety Fuzz Suite (`36` vectors):** 256-SID exhaustive sweep + 16 Expert Mode permanent hard-block checks.
4. **JVM Security Test (`53` vectors):** Verifies `ObdBridge.assertSafeCommand(cmd, expert)` directly on JVM.
