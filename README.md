# Punch.ev Care Pro

Offline EV battery health diagnostics, multi-ECU UDS fault scanner (`2,478` Tata OEM codes + `195` SAE + `109` FTBs), priority-batched live monitor, **Guided Calibration Bundle Recorder**, 102-cell LFP balance map, live sensor inspector, **gated Expert Mode**, and automated self-test suite for the **Tata Punch.ev Empowered+ LR (35 kWh LFP)**.

**Offline-first by default · Opt-in user-authenticated online mode (`OFF` by default, HTTPS-only) · Zero Android cloud backup (`allowBackup="false"`) · Lean zero-Gradle APK (`~450 KB`).**

> **Independent Community Project (Non-Affiliation Notice):** Not affiliated with, endorsed by, or authorized by Tata Motors Limited, Tata Passenger Electric Mobility Limited, or any adapter vendor. Brand names are used strictly in plain text for compatibility identification under nominative fair use (Trade Marks Act, 1999 Sec. 30). See [`docs/LEGAL.md`](docs/LEGAL.md) for full DPDP Act 2023/Rules 2025, MV Act Sec. 184, CMVR, IT Act Sec. 43/66, and Consumer Protection disclosures.

## Download & Repository (`Open-OBD2-Dx`)

- **Latest Published Release (`v6.0.0`, `442 KB`):** [`releases/TataEV_Care_Pro_v6_0_0.apk`](releases/TataEV_Care_Pro_v6_0_0.apk) — see [GitHub Releases](https://github.com/tharappeljosejames/Open-OBD2-Dx/releases) *(upcoming `v6.1.0` adds opt-in authenticated online audits, virtual HTTPS WebView origin, and SSOT capacity/industry checks)*
- **SHA-256 checksum (`v6.0.0`):** [`releases/TataEV_Care_Pro_v6_0_0.apk.sha256`](releases/TataEV_Care_Pro_v6_0_0.apk.sha256)  
  `ce70f3be720c0b92d7eafb01a5427acf94cda2f8a7e880e625ed79ae9bbf09c7`
- **Standalone Web App (`v6.1.0`):** [`assets/index.html`](assets/index.html) (modular sources under [`shared/audit-core.js`](shared/audit-core.js) and [`src/web/`](src/web/))
- **Previous Releases:** [GitHub Releases](https://github.com/tharappeljosejames/Open-OBD2-Dx/releases) (superseded APKs are kept under their immutable release tags rather than on `main` to keep the repository lightweight)

## Quick Start

1. Install **`TataEV_Care_Pro_v6_0_0.apk`** on Android 8.0+ (`minSdk 26`, `targetSdk 35`). *(If upgrading from `v5.4.0`, uninstall the old app first because the signing certificate changed.)*
2. **Complete the 5-step First-Time Setup Wizard:** accept the 18+ parked/passenger safety & non-OEM acknowledgment (MV Act Sec. 184), then pick your Tata.ev model (**12 variants across 6 families**), nickname, tariff & currency (`₹`/`$`/`€`/`£`), units (`km/°C` or `mi/°F`), adapter type, and theme — or tap **Skip** (stays read-only locked).
3. **Try offline immediately:** tap **Try Demo Car** to explore every tab (`Health`, `Monitor`, `DTCs`, `Sensors`, `History`, `Tests`, `Tech`), the **Pro EV Diagnostic Suite (`#v54SuiteCard`)**, **Studio 360° Render Deck**, revamped 4-mode **Digital Cockpit** (`Drive`/`Battery`/`Charge`/`HUD`), **Smart Charge & Trip Calculator**, and **Diagnostic Summary (Non-OEM)** without an OBD2 adapter.
4. **Connect to your vehicle (parked, `READY` mode recommended):** pair a vLinker MC/FD or ELM327 Bluetooth adapter via **Classic BT SPP** or **BLE GATT** (4 UART profiles + dynamic fallback, MTU 247, BLE `CONNECTION_PRIORITY_HIGH`, and 15 s idle `ATRV` keep-alive heartbeat). On connect, **Auto-Pilot** automatically starts the rich persistent notification (**SoC%**, **12V Aux**, **kW**, **Range**, **Temp**, **Issues**, **Date/Time**, **Disconnect** & **Cockpit** buttons), runs **All Sensors → 7-ECU DTC Scan → Firmware IDs**, flags any out-of-range readings with parked-safe manual fix steps, and starts **live background polling** for the Digital Cockpit & Android Auto (configurable or pausable via the Auto-Pilot card; `Disconnect` stays enabled anytime).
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

- **Auto-Pilot Diagnostics, Live Cockpit Polling & Anomaly Fix Guide (`v6.0.0`):** Automatically starts the rich `BigTextStyle` persistent notification (`SoC%`, `12V Aux`, `kW`, `Range`, `Temp`, `ΔV`, `Issues`, `Date/Time`, working **Disconnect** & **Cockpit** buttons) on Bluetooth connect, runs **All Sensors (`lab` 734 / `deep` 142 / `everyday` 54) → 7-ECU DTC Scan → Non-PII Firmware IDs (`F188`/`F187`)**, automatically flags out-of-range readings, watchdogs, and DTCs with parked-safe manual fix steps (downgrading unconfirmed `WATCHLIST` DIDs to **Verify Formula**), and feeds live `runMonitorLoop()` updates straight into the Digital Cockpit, Android Auto telemetry, Quick Tile, and notification.
- **Hardened 12V Aux Guard & Bluetooth Keep-Alive (`v5.2.0`+):** Strict `parseAtrvVoltage()` in JS & Java rejects hex/NRC noise (`"7F 22 31"`), adds 2-sample transient confirmation + adapter ADC offset calibration (`#prefAuxOffsetIn`), auto-resumes Live Monitor after soft-pause recovery, removes the 60 s 360° live auto-pause, runs a 15 s idle `ATRV` keep-alive heartbeat with bounded `PARTIAL_WAKE_LOCK` (`WAKE_LOCK`), requests BLE `CONNECTION_PRIORITY_HIGH`, and adds 1-tap backoff reconnect (`#btnHdrReconnect`).
- **Studio 360° Render Deck & Revamped Digital Cockpit (`v5.2.0`–`v6.0.0`):** 5 original, logo/copyright-free photorealistic WebP studio renders (`front34`, `front`, `side_r`, `top`, `rear34` — `95.6 KB` total) with **Studio / 3D Live** toggle, 8 paint swatches + Black Roof toggle, pixel-calibrated live lamp/door/bonnet/tailgate/CCS2/EPB overlays, and a landscape Coolwalk-style **Digital Cockpit** (`#aaCockpitModal`) with `Drive` / `Battery` / `Charge` / `HUD` tabs, radial SVG gauges, mirrored windshield HUD, drag-to-orbit stage, live `#aaIssueBadge`, full-polling **Start Live**, plus a separate Gradle-ready **`android-auto/`** `androidx.car.app` `IOT` template module (see [`android-auto/README.md`](android-auto/README.md)).
- **Pro EV Diagnostic Suite & Persistent Service (`v5.4.0`–`v6.0.0`):** Cross-ECU 12V check, Smart DTC Clear, Fair Health Score (`Incomplete ≠ Failed`), Post-Scan Delta tracker, CCS2/AC charging curve, monsoon insulation watch, non-PII `F188`/`F187` firmware diff tracker, 12V resting/load/READY verdict, Service Visit PDF Pack (`printHtml`), custom dashboard tiles, 6-language offline i18n (`EN`, `ML`, `TA`, `HI`, `KN`, `MR`), Quick Settings Tile, launcher shortcuts, Demo Replay, Torque/Car Scanner `0x22` CSV PID importer, and auto-started `ObdKeepAliveService` foreground logging + charging alerts.
- **Legal & Regulatory Hardening (`v5.1.0`):** `android:allowBackup="false"`, live **MV Act Sec. 184 Motion Caution Banner** (`> 2 km/h`), mandatory setup legal/safety acknowledgment, non-OEM Diagnostic Summary framing, IT Act Sec. 43/66 & warranty warning in Expert Mode, **Tech → Legal, Privacy & Data Rights** card, and one-tap **Erase All Local Data** (DPDP right to erasure, including v5.4 language/history/auto-pilot stores).
- **Gated AI Assist & Authenticated Online Mode (`v6.1.0` — Defaults `OFF`):** Both **AI Assist** and **Online Direct Connection** start locked/`OFF`. Includes:
  - **Confidential-Data Redactor (`scrubForAi` / `PunchEvAuditCore.scrubDiagnosticText`):** Strips VINs (`F190`), serials (`F18C`), secret-key/stalling DIDs (quoted & unquoted), MAC addresses, emails, phones, GPS coordinates, and API keys/tokens before sharing or sending, with a live redaction count badge.
  - **Authenticated Live Audit + Share/Copy Handoff:** Optional HTTPS-only live backend audit & release metadata check via the companion console (Google Sign-In in system browser, strict CORS for `https://appassets.androidplatform.net`), plus native Android Share Sheet (`Intent.ACTION_SEND`) to Gemini / ChatGPT / Claude apps.
  - **Safe AI Patch Importer (`punchev_ai_patch_v1`):** Validates every proposed formula via `evalEquationSafe()` and every new read-only `0x22` DID against `assertSafeCommand(..., false)` + secret denylist. Stores approved overrides (`punchev_ai_overrides_v1`) and custom DIDs (`punchev_ai_custom_dids_v1`) separately so built-in `SENSORS` (`0..878`) remain immutable, with side-by-side diff preview and **one-tap Rollback**.
- **Multi-Model Battery Physics & Watchdogs:** Dynamically scales usable kWh, projected range, `₹` full-charge/per-km cost, estimated series cell counts (`vAvg = (vmin+vmax)/2` when unverified), LFP resting-voltage ceilings, lifetime kWh, and report headers per selected model.
- **360° Live Tata.ev Exterior View (RHD India):** Switch anytime between the **Studio** photorealistic deck (5 angles) and the drag/spin **3D Live** vector SVG with **6 distinct body silhouettes** (`microsuv`, `suv`, `coupe`, `hatch`, `sedan`, `fullsuv`), true real-world proportions, nose vs rear-left charge flaps, connected LED tailbars, hinged 4 doors, bonnet, tailgate/boot, DRLs, beams, brake lights + center HMSL, blinking amber turn indicators, reverse lamp, dome light, EPB rings, and **`✓ Match` / `✗ Wrong`** naked-eye feedback export.
- **Live Sensor Search & Catalog Explorer:** Real-time search bar on **Health → Live Systems** (`#liveSearch`) and upgraded **Sensors** catalog search (`#qSearch`) with clear (`×`) buttons, Escape-to-clear, multi-word AND matching, and one-tap jumps to the full 879-sensor catalog.
- **Battery Health & Cell Balance Map:** Real-car-calibrated SoH, SoC, pack voltage/current, cell min/max/spread, pack temperatures, insulation resistance, DC-DC efficiency, and clickable cell-balance heatmap.
- **P0–P3 Priority-Batched Live Monitor & Sensor Inspector:** Fast HV safety/power (`P0`), thermal/charging (`P1`), rotating deep/watchlist batches (`P2`), static baselines (`P3`), deadband change feed, tap-to-inspect modal, `Boost to P0` pinning, and continuous monitoring guarded strictly by 12V Aux Guard limits (`INSP_IDLE_MS = 15 min`).
- **Multi-ECU DTC Scanner & Offline Dictionary (`DTCs` tab):** Scans `BMS`, `VECU`, `BCM (19 02 09)`, `DCDC`, `MCU`, `OBC`, `PEPS` (opt-in `IMMO`), Freeze Frames (`19 04`), indexed + `ATH1` ISO-TP reassembly, JSON/CSV export, `2,478` Tata + `195` SAE + `109` FTB codes offline, safe `3E00` Bus Discovery, and Dual-Loop Thermal Comparison.
- **Guided Calibration Bundle Recorder & Gated Expert Mode:** 7 read-only privacy-scrubbed calibration scenarios (`punchev_calibration_bundle_v1` JSON) plus opt-in Expert Mode (defaults to `🔒 Read-Only`, never persists, synced JS+Java allowlists, sticky Emergency Release All).
- **Performance & Android Integration:** Bounded `_eqCache`, `O(1)` `SENSORS_BY_KEY` maps, BLE fail-fast writes & write-timeout detection, fast Classic SPP drop detection, throttled BLE scanning, 15 s idle `ATRV` keep-alive, `MediaStore` exports, `PrintManager` (`printPage` + `printHtml`), native `shareText()` chooser, `FLAG_KEEP_SCREEN_ON`, JSON picker, edge-to-edge insets, and Back navigation.

## Documentation

| Document | Contents |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | Release history from `v4.5.1` through `v6.0.0` |
| [`android-auto/README.md`](android-auto/README.md) | Gradle-ready `androidx.car.app` `IOT` template module & DHU notes |
| [`wear-os/README.md`](wear-os/README.md) | Gradle-ready Wear OS tile scaffold notes |
| [`docs/LEGAL.md`](docs/LEGAL.md) | India legal/regulatory matrix (DPDP, MV Act, CMVR, IT Act, Trademarks, Consumer Protection, Copyright), Privacy Notice template & commercial checklist |
| [`docs/AUTO_IMPROVE.md`](docs/AUTO_IMPROVE.md) | Pure-local formula solver, OLS trend forecast, cross-ECU auto-analysis & 1-tap Undo |
| [`docs/SAFETY.md`](docs/SAFETY.md) | Read-Only / Expert / AI Assist safety matrix, Aux Guard, `WAKE_LOCK`, permanent hard-blocks & privacy model |
| [`docs/CALIBRATION.md`](docs/CALIBRATION.md) | Verified `2026-12-23` real-car baseline, unconfirmed `WATCHLIST` DIDs, Guided Calibration JSON schema |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Component diagram, Auto-Pilot & live sync flow, ECU routing table (`785/78D`–`704/70C`), JS ↔ Java bridge API, BLE profiles & build pipeline |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Safety invariants, backward-compatibility rules & PR verification checklist |
| [`LICENSE`](LICENSE) | MIT License |

## Build From Source (Offline, No Gradle)

Requires OpenJDK 11+ and Android SDK (`platforms/android-35` + `build-tools/35.0.0`):

```bash
export ANDROID_HOME=/path/to/android-sdk
./build.sh
```

Produces `build/TataEV_Care_Pro_v6_0_0.apk` (or pass a custom output path as `$1`) with **0 `javac` deprecation warnings**. Override signing credentials via `KEYSTORE_PATH`, `KEYSTORE_ALIAS`, and `KEYSTORE_PASS` — never commit your private keystore.

## Verification Status (`v6.0.0`)

- **JS Unit Suite:** `57/57` passed (includes `scrubForAi`, `validateAiPatch`, immutable-`SENSORS` apply/rollback, `buildAiPrompt`, 12-model catalog, 6 body-style 360° SVGs, `matchesSensorQuery`, `ATH1` DTC reassembly, `_eqCache`)
- **Integration Scenarios:** `10/10` passed
- **Safety Fuzz Suite (JS):** `36/36` passed (256-SID sweep + 16 Expert Mode permanent hard-blocks)
- **Built-in Fixture Self-Tests:** `7/7` passed (`ATRV`, Auto-Hold `0→2`, adapter fingerprinting, clone frame repair, CSV `0x22` safety gate)
- **Audit & Auto-Pilot Regression Checks:** passed (`copyText`/`copyTextSafe`, `openCockpit`, `renderAllViews` v5.4/Auto-Pilot hooks, spaced JSON `scrubForAi`, `computeAux12vVerdict`, `v54EstimateRealisticRange`, `parseCustomPidCsv`, `collectDetectedIssues`, `v54BuildNotifPayload`, `__v54OnMonitorTick`, `btnDisc` enabled during polling, DPDP `punchev_v54_autopilot` erasure)
- **JVM `ObdBridge` & Telemetry Suite:** `assertSafeCommand` `53/53` passed · `parseAtrvVoltage` `11/11` passed · `ObdKeepAliveService` constants OK
- **Security, SSOT Sync & Hygiene Guard:** `scripts/check_branch_sync.py` → OK
- **APK Build Audit (`build/TataEV_Care_Pro_v6_1_0.apk`):** `apksigner verify` (v2 + v3), `versionCode=610`, `versionName=6.1.0`, **`allowBackup=false`**, **`usesCleartextTraffic=false`** (HTTPS-only), `0` `javac` warnings.
- **CI:** Automated check workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- **Hardware Caveat:** Live Classic BT SPP / BLE Auto-Pilot timing (`All Sensors` 734-signal first pass), Android 14/15 notification shade `BigTextStyle` layout & `Disconnect` tap action, real-phone `https://appassets.androidplatform.net/` → Cloud Run CORS, live Cockpit cadence on physical vehicles, and Android Studio Gradle/DHU builds for `android-auto/` and `wear-os/` have **not** been executed in this environment. Always validate parked in `READY` mode first.

## Repository Layout

```text
├── AndroidManifest.xml          # HTTPS-only online opt-in (allowBackup=false, usesCleartextTraffic=false, FGS, QS Tile)
├── shared/audit-core.js         # SSOT: 12-model specs, scrubber, safe eq evaluator, 3-class sensor auditor
├── backend/                     # Cloud Run Express + Firebase Admin online hub (audit-core.js synced by bundle_web.py)
├── src/in/punchev/carepro/
│   ├── MainActivity.java        # Hardened WebView shell (virtual HTTPS origin, pinned allowlist, insets, printHtml, TTS)
│   ├── ObdBridge.java           # Classic BT SPP + BLE GATT bridge, AtomicLong epoch, scan throttle & guard
│   ├── ObdKeepAliveService.java # Auto-started connectedDevice FGS, BigTextStyle & Disconnect handler
│   ├── PunchEvQuickTileService.java # Quick Settings tile launching Digital Cockpit
│   └── VehicleTelemetryState.java   # Thread-safe in-memory non-PII snapshot shared with Android Auto
├── src/web/                     # Modular v6.1.0 CSS + JS sources (incl. 06-auto-pilot, 07-auto-improve, 08-online-auth-audit)
├── assets/
│   ├── index.html               # Standalone Tata.ev / Punch.ev Care Pro v6.1.0 engine
│   └── car360/*.webp            # 5 original photorealistic Studio 360° renders
├── res/                         # Dark theme, adaptive icon & app shortcuts
├── android-auto/                # Gradle-ready androidx.car.app IOT template module
├── wear-os/                     # Gradle-ready Wear OS tile scaffold
├── scripts/                     # bundle_web.py (SSOT sync + bundler) & check_branch_sync.py
├── tests/                       # SSOT parity test + scrubbed JSON regression fixtures
├── releases/                    # Latest signed APK + SHA-256 only
├── docs/                        # LEGAL.md, SAFETY.md, CALIBRATION.md, ARCHITECTURE.md, AUTO_IMPROVE.md
├── .github/                     # CI workflow & YAML issue templates
├── build.sh                     # Lean SDK build script (zero Gradle, --release keystore guard)
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```
