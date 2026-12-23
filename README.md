# Punch.ev Care Pro

Offline EV battery health diagnostics, multi-ECU UDS fault scanner (`2,478` Tata OEM codes + `195` SAE + `109` FTBs), priority-batched live monitor, **Guided Calibration Bundle Recorder**, 102-cell LFP balance map, live sensor inspector, **gated Expert Mode**, and automated self-test suite for the **Tata Punch.ev Empowered+ LR (35 kWh LFP)**.

**Zero cloud · Zero accounts · Zero tracking · Zero `INTERNET` permission.**

## Download (`v4.7.3`)

- **Android APK (`213 KB`, signed v2/v3):** [Download `PunchEV_Care_Pro_v4_7_3.apk`](https://github.com/tharappeljosejames/punchev-care-pro/raw/main/releases/PunchEV_Care_Pro_v4_7_3.apk)
- **SHA-256 checksum:** [`releases/PunchEV_Care_Pro_v4_7_3.apk.sha256`](releases/PunchEV_Care_Pro_v4_7_3.apk.sha256)  
  `47d55c77317979772eb35c23cbca83f32be1ddf38bd8052eabd73dab0b4f0cfb`
- **Standalone Web App:** [`assets/index.html`](assets/index.html) (also opens directly in desktop/mobile Chrome)
- **Previous Releases:** [GitHub Releases](https://github.com/tharappeljosejames/punchev-care-pro/releases) (superseded APKs are kept under their immutable release tags rather than on `main` to keep the repository lightweight)

## Quick Start

1. Install **`PunchEV_Care_Pro_v4_7_3.apk`** on Android 8.0+ (`minSdk 26`, `targetSdk 35`).
2. **Try offline immediately:** tap **Demo Car** on the header bar to explore every tab (`Health`, `Monitor`, `DTCs`, `Sensors`, `History`, `Tests`, `Tech`) without an OBD2 adapter.
3. **Connect to your vehicle (parked, `READY` mode recommended):** pair a vLinker MC/FD or ELM327 Bluetooth adapter via **Classic BT SPP** or **BLE GATT** (4 UART profiles + dynamic fallback, MTU 247).
4. **Capture calibration logs:** open **Monitor → Guided Calibration Bundle Recorder** to export a privacy-scrubbed `punchev_calibration_bundle_v1` JSON directly to `Downloads/PunchEV/`.

## Key Features

- **360° Live Tata Punch.ev Exterior View (RHD India):** Drag/spin 3D vector SUV (`Front`, `Driver (R)`, `Rear`, `Pass (L)`, `Top`, `↻ Spin`) reflecting live read-only `BCM`/`VECU` states for 4 doors, bonnet, tailgate, full-width DRLs, low/high beam headlamps, brake lights + center HMSL, blinking amber turn indicators, reverse lamp, front nose charge flap, interior dome light, and EPB rings. Tap any item to focus and log naked-eye **`✓ Match` / `✗ Wrong`** feedback (exported as `punchev_visual_feedback_v1` JSON; includes 4 interactive Demo Car scenes).
- **Live Sensor Search & Catalog Explorer:** Real-time search bar on **Health → Live Systems** (`#liveSearch`) and upgraded **Sensors** catalog search (`#qSearch`) with clear (`×`) buttons, Escape-to-clear, multi-word AND matching (`"bms pack"`, `"223400"`, `"BMS:3400"`), and one-tap jumps to the full 879-sensor catalog.
- **Battery Health & 102-Cell LFP Map:** Real-car-calibrated SoH, SoC, pack voltage/current, cell min/max/spread, pack temperatures, insulation resistance, DC-DC efficiency, and clickable 102-cell heatmap.
- **P0–P3 Priority-Batched Live Monitor:** Fast HV safety/power every cycle (`P0`), thermal/charging (`P1`), rotating deep/watchlist batches (`P2`), static baselines once per session (`P3`), deadband change feed, sparklines, and ECU sleep backoff.
- **Live Sensor Inspector:** Tap any sensor card, All Readings row, or cell-map legend pill for live focus polling, same-ECU companion reads, plain-English guides, `WATCHLIST` / `BMS 3527` caveats, `Boost to P0` pinning, and 60 s / background auto-pause.
- **Multi-ECU DTC Scanner & Offline Dictionary (`DTCs` tab):** Scans `BMS`, `VECU`, `BCM (19 02 09)`, `DCDC`, `MCU`, `OBC`, `PEPS` (opt-in `IMMO`), reads Freeze Frames (`19 04`), reassembles both indexed `0:..F:` and `ATH1` (`10 XX / 21 / 22`) ISO-TP responses, exports JSON/CSV, and searches `2,478` Tata + `195` SAE + `109` FTB codes offline.
- **Safe `3E00` Bus Discovery & Dual-Loop Thermal Comparison:** Sweeps `0x700–0x7F7` using only `3E 00` TesterPresent; compares pack, coolant, and charge-plug loop temperatures side by side with `ΔT` badges.
- **Guided Calibration Bundle Recorder (`Monitor` tab):** 7 read-only scenarios (`brake`, `gear`, `ac`, `wake`, `drive`, `ac_chg`, `all_wl`) with automatic privacy scrubbing and cross-step `diffSummary`.
- **Gated Expert Mode (Read-Only by Default):** Starts in **`🔒 Read-Only`** on every launch and never persists. After confirming parked/handbrake/unplugged state and typing `EXPERT` (synced to native Java `ObdBridge.setExpertMode`), unlocks `0x2F` cooling actuators + 6-step Auto Chiller test (with sticky **Emergency Release All**), `0x14` Clear DTCs (with 12V Aux Guard), `0x31` RoutineControl, and raw hex terminal while keeping all destructive SIDs/DIDs permanently hard-blocked.
- **Performance & Android Integration:** Memoized equation compiler (`_eqCache`), `O(1)` sensor lookup maps (`SENSORS_BY_KEY`, `FIRST_SENSOR_BY_KEY`), BLE fail-fast write error handling, fast Classic SPP disconnect detection, `MediaStore` exports to `Downloads/PunchEV/`, `PrintManager` PDF/print, `FLAG_KEEP_SCREEN_ON`, JSON file picker, Android 15 edge-to-edge insets, and Back-button handling.

## Documentation

| Document | Contents |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | Release history from `v4.5.1` through `v4.7.3` |
| [`docs/SAFETY.md`](docs/SAFETY.md) | Read-Only / Expert Mode allowlist matrix, permanent hard-blocks, 12V Aux Guard & privacy model |
| [`docs/CALIBRATION.md`](docs/CALIBRATION.md) | Verified `2026-12-23` real-car baseline, unconfirmed `WATCHLIST` DIDs, Guided Calibration JSON schema |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Component diagram, ECU routing table (`785/78D`–`704/70C`), JS ↔ Java bridge API, BLE profiles & build pipeline |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Safety invariants, backward-compatibility rules & PR verification checklist |
| [`LICENSE`](LICENSE) | MIT License |

## Build From Source (Offline, No Gradle)

Requires OpenJDK 11+ and Android SDK (`platforms/android-35` + `build-tools/35.0.0`):

```bash
export ANDROID_HOME=/path/to/android-sdk
./build.sh
```

Produces `build/PunchEV_Care_Pro_v4_7_3.apk` (or pass a custom output path as `$1`) with **0 `javac` deprecation warnings**. Override signing credentials via `KEYSTORE_PATH`, `KEYSTORE_ALIAS`, and `KEYSTORE_PASS` — never commit your private keystore.

## Verification Status (`v4.7.3`)

- **JS Unit Suite:** `51/51` passed (includes `matchesSensorQuery`, `360°` read-only safety & SVG/feedback bundle checks, `ATH1` DTC reassembly, `_eqCache`, `SENSORS_BY_KEY`)
- **Integration Scenarios:** `10/10` passed (plus 4-scene 360° E2E & pre/post-scan search checks)
- **Safety Fuzz Suite (JS):** `36/36` passed (256-SID sweep + 16 Expert Mode permanent hard-blocks)
- **JVM `ObdBridge.assertSafeCommand`:** `53/53` passed (Read-Only + Expert Mode)
- **Browser QA:** Sensor search bars & 360° Tata Punch.ev view verified in headless Chromium with **0 console errors**
- **Static HTML/JS Audit:** `308` unique static IDs, `0` duplicates, `0` missing `$()` refs, `0` duplicate function names
- **APK Audit:** `apksigner verify` (v2 + v3), `versionCode=473`, `versionName=4.7.3`, **zero `INTERNET` permission**, `0` `javac` warnings
- **CI:** Automated check workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- **Hardware Caveat:** Live Classic BT SPP / BLE testing against a physical Tata Punch.ev and Android phone has **not** been performed inside this build environment. Always validate parked in `READY` mode first.

## Repository Layout

```text
├── AndroidManifest.xml          # Permissions & offline config (zero INTERNET)
├── src/in/punchev/carepro/
│   ├── MainActivity.java        # Hardened WebView shell, insets, exports, dialogs
│   └── ObdBridge.java           # Classic BT SPP + BLE GATT bridge + command guard
├── assets/index.html            # Single-file Punch.ev Care Pro v4.7.3 engine
├── res/                         # Dark theme & adaptive vector launcher icon
├── releases/                    # Latest signed APK + SHA-256 only
├── docs/                        # SAFETY.md, CALIBRATION.md, ARCHITECTURE.md
├── .github/workflows/ci.yml     # Automated JS, APK & JVM security CI workflow
├── build.sh                     # Offline SDK build script (zero Gradle)
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```
