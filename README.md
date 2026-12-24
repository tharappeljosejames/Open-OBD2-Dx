# Punch.ev Care Pro

Offline EV battery health diagnostics, multi-ECU UDS fault scanner (`2,478` Tata OEM codes + `195` SAE + `109` FTBs), priority-batched live monitor, **Guided Calibration Bundle Recorder**, 102-cell LFP balance map, live sensor inspector, **gated Expert Mode**, and automated self-test suite for the **Tata Punch.ev Empowered+ LR (35 kWh LFP)**.

**Zero cloud · Zero accounts · Zero tracking · Zero `INTERNET` permission.**

## Download (`v5.0.0`)

- **Android APK (`249 KB`, signed v2/v3):** [Download `TataEV_Care_Pro_v5_0_0.apk`](https://github.com/tharappeljosejames/punchev-care-pro/raw/v5.0.0/releases/TataEV_Care_Pro_v5_0_0.apk)
- **SHA-256 checksum:** [`releases/TataEV_Care_Pro_v5_0_0.apk.sha256`](releases/TataEV_Care_Pro_v5_0_0.apk.sha256)  
  `1db0e8627c13de74e06c9c1101a444012f569c318223cf3d90534767b42edb36`
- **Standalone Web App:** [`assets/index.html`](assets/index.html) (also opens directly in desktop/mobile Chrome)
- **Previous Releases:** [GitHub Releases](https://github.com/tharappeljosejames/punchev-care-pro/releases) (superseded APKs are kept under their immutable release tags rather than on `main` to keep the repository lightweight)

## Quick Start

1. Install **`TataEV_Care_Pro_v5_0_0.apk`** on Android 8.0+ (`minSdk 26`, `targetSdk 35`).
2. **Complete the 5-step First-Time Setup Wizard:** pick your Tata.ev model (**12 variants across 6 families**), nickname, tariff & currency (`₹`/`$`/`€`/`£`), units (`km/°C` or `mi/°F`), adapter type, and theme — or tap **Skip** / **Save & Try Demo Car**.
3. **Try offline immediately:** tap **Try Demo Car** to explore every tab (`Health`, `Monitor`, `DTCs`, `Sensors`, `History`, `Tests`, `Tech`), the **Smart Charge & Trip Calculator**, and **Warranty Health Certificate** without an OBD2 adapter.
4. **Connect to your vehicle (parked, `READY` mode recommended):** pair a vLinker MC/FD or ELM327 Bluetooth adapter via **Classic BT SPP** or **BLE GATT** (4 UART profiles + dynamic fallback, MTU 247).
5. **Calibrate or debug with AI safely:** open **Tech → AI Assist Mode** (locked by default; type `AI` to unlock), build a privacy-scrubbed prompt, share to Gemini / ChatGPT / Claude, and paste the JSON reply back into the **Safe AI Patch Importer** (sandbox-validated with one-tap rollback).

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

- **Gated AI Assist Mode (`Tech` tab — Zero-`INTERNET` APK):** Starts locked (`🔒 AI Locked`) on every launch and never persists. Unlocking requires acknowledging privacy rules and typing `AI`. Includes:
  - **Confidential-Data Redactor (`scrubForAi`):** Strips VINs (`F190`), serials (`F18C`), secret-key/stalling DIDs, MAC addresses, emails, phones, GPS coordinates, and API keys/tokens before sharing, with a live redaction count badge.
  - **Share/Copy Handoff + Optional Local Endpoint:** Native Android Share Sheet (`Intent.ACTION_SEND`, zero `INTERNET` permission) to Gemini / ChatGPT / Claude apps. In standalone desktop/mobile Chrome only, includes an opt-in local Ollama / LM Studio / OpenAI-compatible HTTPS endpoint sender (memory-only API key, confirm dialog before every call; strictly disabled inside the APK).
  - **Safe AI Patch Importer (`punchev_ai_patch_v1`):** Validates every proposed formula via `evalEquationSafe()` and every new read-only `0x22` DID against `assertSafeCommand(..., false)` + secret denylist. Stores approved overrides (`punchev_ai_overrides_v1`) and custom DIDs (`punchev_ai_custom_dids_v1`) separately so built-in `SENSORS` (`0..878`) remain immutable, with side-by-side diff preview and **one-tap Rollback**.
- **Multi-Model Battery Physics & Watchdogs:** Dynamically scales usable kWh, projected range, `₹` full-charge/per-km cost, estimated series cell counts (`vAvg = (vmin+vmax)/2` when unverified), LFP resting-voltage ceilings, lifetime kWh, and report headers per selected model.
- **360° Live Tata.ev Exterior View (RHD India):** Drag/spin 3D vector SVG with **6 distinct body silhouettes** (`microsuv`, `suv`, `coupe`, `hatch`, `sedan`, `fullsuv`), true real-world proportions, nose vs rear-left charge flaps, connected LED tailbars, hinged 4 doors, bonnet, tailgate/boot, DRLs, beams, brake lights + center HMSL, blinking amber turn indicators, reverse lamp, dome light, EPB rings, and **`✓ Match` / `✗ Wrong`** naked-eye feedback export.
- **Live Sensor Search & Catalog Explorer:** Real-time search bar on **Health → Live Systems** (`#liveSearch`) and upgraded **Sensors** catalog search (`#qSearch`) with clear (`×`) buttons, Escape-to-clear, multi-word AND matching, and one-tap jumps to the full 879-sensor catalog.
- **Battery Health & Cell Balance Map:** Real-car-calibrated SoH, SoC, pack voltage/current, cell min/max/spread, pack temperatures, insulation resistance, DC-DC efficiency, and clickable cell-balance heatmap.
- **P0–P3 Priority-Batched Live Monitor & Sensor Inspector:** Fast HV safety/power (`P0`), thermal/charging (`P1`), rotating deep/watchlist batches (`P2`), static baselines (`P3`), deadband change feed, tap-to-inspect modal, `Boost to P0` pinning, and 60 s / background auto-pause.
- **Multi-ECU DTC Scanner & Offline Dictionary (`DTCs` tab):** Scans `BMS`, `VECU`, `BCM (19 02 09)`, `DCDC`, `MCU`, `OBC`, `PEPS` (opt-in `IMMO`), Freeze Frames (`19 04`), indexed + `ATH1` ISO-TP reassembly, JSON/CSV export, `2,478` Tata + `195` SAE + `109` FTB codes offline, safe `3E00` Bus Discovery, and Dual-Loop Thermal Comparison.
- **Guided Calibration Bundle Recorder & Gated Expert Mode:** 7 read-only privacy-scrubbed calibration scenarios (`punchev_calibration_bundle_v1` JSON) plus opt-in Expert Mode (defaults to `🔒 Read-Only`, never persists, synced JS+Java allowlists, sticky Emergency Release All).
- **Performance & Android Integration:** Memoized `_eqCache`, `O(1)` `SENSORS_BY_KEY` maps, BLE fail-fast writes, fast Classic SPP drop detection, `MediaStore` exports, `PrintManager`, native `shareText()` chooser, `FLAG_KEEP_SCREEN_ON`, JSON picker, edge-to-edge insets, and Back navigation.

## Documentation

| Document | Contents |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | Release history from `v4.5.1` through `v4.9.0` |
| [`docs/SAFETY.md`](docs/SAFETY.md) | Read-Only / Expert / AI Assist safety matrix, permanent hard-blocks, redaction rules & privacy model |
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

Produces `build/TataEV_Care_Pro_v5_0_0.apk` (or pass a custom output path as `$1`) with **0 `javac` deprecation warnings**. Override signing credentials via `KEYSTORE_PATH`, `KEYSTORE_ALIAS`, and `KEYSTORE_PASS` — never commit your private keystore.

## Verification Status (`v5.0.0`)

- **JS Unit Suite:** `57/57` passed (includes `scrubForAi` redaction, `validateAiPatch` injection/secret/write rejection, immutable-`SENSORS` apply/rollback, `buildAiPrompt`, 12-model catalog, 6 body-style 360° SVGs, `matchesSensorQuery`, `ATH1` DTC reassembly, `_eqCache`)
- **Integration Scenarios:** `10/10` passed
- **Safety Fuzz Suite (JS):** `36/36` passed (256-SID sweep + 16 Expert Mode permanent hard-blocks)
- **v5.0.0 Commercial Feature Suite:** `8/8` passed (unit conversions, Aux Guard warning clamp & hard stop, Full Backup v2 restore keeping locks off, Charge Calc & Certificate renders, safe custom AI DID polling, Onboarding Wizard, Session Telemetry Recorder, Android Back modal closing)
- **JVM `ObdBridge.assertSafeCommand`:** `53/53` passed
- **Static HTML/JS Audit:** `465` IDs (`460` unique), `0` duplicates, `0` missing `$()` refs, `0` duplicate function names
- **APK Audit:** `apksigner verify` (v2 + v3), `versionCode=500`, `versionName=5.0.0`, **zero `INTERNET` permission**, `0` `javac` warnings
- **CI:** Automated check workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- **Visual QA (Headless Chromium):** Mobile (`390×844` dark/light) and Desktop (`1280×800` left-rail) verified with `0` console/page errors
- **Hardware Caveat:** Live Classic BT SPP / BLE testing on physical phones and vehicles (especially non-Punch.ev-LR models) has **not** been performed in this environment. Always validate parked in `READY` mode first.

## Repository Layout

```text
├── AndroidManifest.xml          # Permissions & offline config (zero INTERNET)
├── src/in/punchev/carepro/
│   ├── MainActivity.java        # Hardened WebView shell, insets, exports, shareText, dialogs
│   └── ObdBridge.java           # Classic BT SPP + BLE GATT bridge + command guard
├── assets/index.html            # Single-file Tata.ev / Punch.ev Care Pro v4.9.0 engine
├── res/                         # Dark theme & adaptive vector launcher icon
├── releases/                    # Latest signed APK + SHA-256 only
├── docs/                        # SAFETY.md, CALIBRATION.md, ARCHITECTURE.md
├── .github/workflows/ci.yml     # Automated JS, APK & JVM security CI workflow
├── build.sh                     # Offline SDK build script (zero Gradle)
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```
