# Punch.ev Care Pro

Offline EV battery health diagnostics, multi-ECU UDS fault scanner (`2,478` Tata OEM codes + `195` SAE + `109` FTBs), priority-batched live monitor, **Guided Calibration Bundle Recorder**, 102-cell LFP balance map, live sensor inspector, **gated Expert Mode**, and automated self-test suite for the **Tata Punch.ev Empowered+ LR (35 kWh LFP)**.

**Zero cloud · Zero accounts · Zero tracking · Zero `INTERNET` permission.**

## Download (`v4.8.0`)

- **Android APK (`221 KB`, signed v2/v3):** [Download `TataEV_Care_Pro_v4_8_0.apk`](https://github.com/tharappeljosejames/punchev-care-pro/raw/v4.8.0/releases/TataEV_Care_Pro_v4_8_0.apk)
- **SHA-256 checksum:** [`releases/TataEV_Care_Pro_v4_8_0.apk.sha256`](releases/TataEV_Care_Pro_v4_8_0.apk.sha256)  
  `0abed926a1db68db63e8d8ea558c9ad33e4e38c9db49f69cf2b3078ce5c10328`
- **Standalone Web App:** [`assets/index.html`](assets/index.html) (also opens directly in desktop/mobile Chrome)
- **Previous Releases:** [GitHub Releases](https://github.com/tharappeljosejames/punchev-care-pro/releases) (superseded APKs are kept under their immutable release tags rather than on `main` to keep the repository lightweight)

## Quick Start

1. Install **`TataEV_Care_Pro_v4_8_0.apk`** on Android 8.0+ (`minSdk 26`, `targetSdk 35`).
2. **Choose your Tata.ev model** on the **Health** tab (**12 variants across 6 families** — defaults to `Punch.ev Empowered+ LR 35 kWh`, the real-car-verified baseline).
3. **Try offline immediately:** tap **Demo Car** on the header bar to explore every tab (`Health`, `Monitor`, `DTCs`, `Sensors`, `History`, `Tests`, `Tech`) without an OBD2 adapter.
4. **Connect to your vehicle (parked, `READY` mode recommended):** pair a vLinker MC/FD or ELM327 Bluetooth adapter via **Classic BT SPP** or **BLE GATT** (4 UART profiles + dynamic fallback, MTU 247).
5. **Calibrate other Tata.ev models:** open **Monitor → Guided Calibration Bundle Recorder** or tap **`✓ Match` / `✗ Wrong`** in the **360° Exterior View** to export model-tagged JSON (`vehicleId`, `platform`, `verificationStatus`).

## Supported Tata.ev Models (India RHD)

| Family | Variants | Platform | Charge Port | Status |
|---|---|---|---|---|
| **Punch.ev** | `35 kWh` LR (`102S`), `25 kWh` MR | `acti.ev` | Front nose | **LR ✅ Real-Car Verified** · MR inherited |
| **Nexon.ev** | `45 kWh`, `40.5 kWh` Max/LR, `30 kWh` Prime/MR | `acti.ev` / `Ziptron` | Rear-left fender | Experimental (verify DIDs) |
| **Curvv.ev** | `55 kWh`, `45 kWh` | `acti.ev` | Front nose | Experimental (verify DIDs) |
| **Tiago.ev** | `24 kWh` LR, `19.2 kWh` MR | `Ziptron` | Rear-left *(nose on 2026 facelift)* | Experimental (verify DIDs) |
| **Tigor.ev / Xpres-T** | `26 kWh` | `Ziptron` | Rear-left fender | Experimental (verify DIDs) |
| **Harrier.ev** | `75 kWh` RWD/QWD, `65 kWh` | `acti.ev+` | Rear-left *(unconfirmed)* | Experimental (verify DIDs) |

## Key Features

- **Multi-Model Battery Physics & Watchdogs:** Dynamically scales usable kWh, projected range, `₹` full-charge/per-km cost, estimated series cell counts (`vAvg = (vmin+vmax)/2` when unverified so zero false faults occur), LFP resting-voltage ceilings, lifetime kWh, and report headers per selected model.
- **360° Live Tata.ev Exterior View (RHD India):** Drag/spin 3D vector SVG with **6 distinct body silhouettes** (`microsuv`, `suv`, `coupe`, `hatch`, `sedan`, `fullsuv`), true real-world length/width/height ratios, nose vs rear-left charge flaps, connected LED tailbars (`Nexon.ev`/`Curvv.ev`/`Harrier.ev`), hinged 4 doors, bonnet, tailgate/boot, DRLs, low/high beams, brake lights + center HMSL, blinking amber turn indicators, reverse lamp, dome light, EPB rings, and **`✓ Match` / `✗ Wrong`** naked-eye feedback export (`punchev_visual_feedback_v1` JSON).
- **Live Sensor Search & Catalog Explorer:** Real-time search bar on **Health → Live Systems** (`#liveSearch`) and upgraded **Sensors** catalog search (`#qSearch`) with clear (`×`) buttons, Escape-to-clear, multi-word AND matching (`"bms pack"`, `"223400"`, `"BMS:3400"`), and one-tap jumps to the full 879-sensor catalog.
- **Battery Health & Cell Balance Map:** Real-car-calibrated SoH, SoC, pack voltage/current, cell min/max/spread, pack temperatures, insulation resistance, DC-DC efficiency, and clickable cell-balance heatmap.
- **P0–P3 Priority-Batched Live Monitor & Sensor Inspector:** Fast HV safety/power (`P0`), thermal/charging (`P1`), rotating deep/watchlist batches (`P2`), static baselines (`P3`), deadband change feed, tap-to-inspect modal, `Boost to P0` pinning, and 60 s / background auto-pause.
- **Multi-ECU DTC Scanner & Offline Dictionary (`DTCs` tab):** Scans `BMS`, `VECU`, `BCM (19 02 09)`, `DCDC`, `MCU`, `OBC`, `PEPS` (opt-in `IMMO`), Freeze Frames (`19 04`), indexed + `ATH1` ISO-TP reassembly, JSON/CSV export, `2,478` Tata + `195` SAE + `109` FTB codes offline, safe `3E00` Bus Discovery, and Dual-Loop Thermal Comparison.
- **Guided Calibration Bundle Recorder & Gated Expert Mode:** 7 read-only privacy-scrubbed calibration scenarios (`punchev_calibration_bundle_v1` JSON) plus opt-in Expert Mode (defaults to `🔒 Read-Only`, never persists, synced JS+Java allowlists, sticky Emergency Release All).
- **Performance & Android Integration:** Memoized `_eqCache`, `O(1)` `SENSORS_BY_KEY` maps, BLE fail-fast writes, fast Classic SPP drop detection, `MediaStore` exports, `PrintManager`, `FLAG_KEEP_SCREEN_ON`, JSON picker, edge-to-edge insets, and Back navigation.

## Documentation

| Document | Contents |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | Release history from `v4.5.1` through `v4.8.0` |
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

Produces `build/TataEV_Care_Pro_v4_8_0.apk` (or pass a custom output path as `$1`) with **0 `javac` deprecation warnings**. Override signing credentials via `KEYSTORE_PATH`, `KEYSTORE_ALIAS`, and `KEYSTORE_PASS` — never commit your private keystore.

## Verification Status (`v4.8.0`)

- **JS Unit Suite:** `53/53` passed (includes 12-model catalog integrity, 6 body-style 360° SVG renders, dynamic kWh/cell-avg math, `matchesSensorQuery`, `ATH1` DTC reassembly, `_eqCache`)
- **Integration Scenarios:** `10/10` passed (plus multi-model switching & bundle metadata checks)
- **Safety Fuzz Suite (JS):** `36/36` passed (256-SID sweep + 16 Expert Mode permanent hard-blocks)
- **JVM `ObdBridge.assertSafeCommand`:** `53/53` passed (Java unchanged since `v4.7.2`)
- **Static HTML/JS Audit:** `315` unique static IDs, `0` duplicates, `0` missing `$()` refs, `0` duplicate function names
- **APK Audit:** `apksigner verify` (v2 + v3), `versionCode=480`, `versionName=4.8.0`, **zero `INTERNET` permission**, `0` `javac` warnings
- **CI:** Automated check workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- **Hardware Caveat:** Live Classic BT SPP / BLE testing on physical phones and vehicles (especially non-Punch.ev-LR models) has **not** been performed in this environment. Always validate parked in `READY` mode first.

## Repository Layout

```text
├── AndroidManifest.xml          # Permissions & offline config (zero INTERNET)
├── src/in/punchev/carepro/
│   ├── MainActivity.java        # Hardened WebView shell, insets, exports, dialogs
│   └── ObdBridge.java           # Classic BT SPP + BLE GATT bridge + command guard
├── assets/index.html            # Single-file Punch.ev Care Pro v4.8.0 engine
├── res/                         # Dark theme & adaptive vector launcher icon
├── releases/                    # Latest signed APK + SHA-256 only
├── docs/                        # SAFETY.md, CALIBRATION.md, ARCHITECTURE.md
├── .github/workflows/ci.yml     # Automated JS, APK & JVM security CI workflow
├── build.sh                     # Offline SDK build script (zero Gradle)
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```
