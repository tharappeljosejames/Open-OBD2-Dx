# Punch.ev Care Pro v4.7.1 (Android APK + Web App)

Offline EV battery health diagnostics, multi-ECU DTC scanner (`2,478` Tata codes + `195` SAE + `109` FTBs), priority-batched live monitor, **Guided Calibration Bundle Recorder**, 102-cell LFP balance map, live sensor inspector, **gated Expert Mode** (`0x2F`, `0x14`, `0x31`, Raw Terminal), calibration lab, and automated testing suite for the **Tata Punch.ev Empowered+ LR (35 kWh LFP)**.

## Direct Download
- **Android APK (`v4.7.1`, 201 KB):** [Download `PunchEV_Care_Pro_v4_7_1.apk`](releases/PunchEV_Care_Pro_v4_7_1.apk) ([checksum](releases/PunchEV_Care_Pro_v4_7_1.apk.sha256): `5d5c7b887ac24910517a2caf5027ce7a48bd719ac6f839495651f4c9ceea1a9f`)
- **Previous Releases:** [`v4.7.0` (193 KB)](releases/PunchEV_Care_Pro_v4_7_0.apk) · [`v4.5.2` (149 KB)](releases/PunchEV_Care_Pro_v4_5_2.apk) · [`v4.5.1` (141 KB)](releases/PunchEV_Care_Pro_v4_5.apk)
- **Standalone Web App:** [assets/index.html](assets/index.html)

## New in v4.7.1 — One-Tap Guided Calibration Bundle Recorder
Located inside the **`Monitor`** tab to make PID scaling & formula fitting a single clean JSON upload:
- **7 Guided Scenarios:** Brake Pedal & Vacuum, Gear Shift (`P → R → N → D`), A/C & Cooling Pumps, Accessory vs READY Polarity (`BMS 3527`), Drive & Regen *(Passenger Only)*, Home AC Wall Charge, and Full Watchlist Sweep.
- **Privacy-Scrubbed & Read-Only:** Always enforces `assertSafeCommand(..., false)` even if Expert Mode is armed; automatically excludes VIN (`F190`), `F18C`, and secret-key/stalling DIDs (`125B`, `4222`, `4428`, `5246`, `349A`, `354B`, `3590`, `7283`, `722D`).
- **Auto Diff Summary:** Tracks raw hex + decoded values across steps, highlights registers that moved (`MOVED`), attaches optional dash/meter ground truth + `12V` voltage, and exports one clean `punchev_calibration_bundle_v1` JSON directly to `Downloads/PunchEV/`.

## Expert Mode (v4.7.0 — Read-Only by Default)
Defaults to **🔒 Read-Only** on every launch and auto-disarms on disconnect or Emergency Release. Unlocking requires checking the **parked / handbrake / unplugged** confirmation and typing **`EXPERT`** (synced to both JS and native Java `ObdBridge.setExpertMode(boolean)`):
- **`0x2F` Cooling Actuators & Auto Chiller Test (`Monitor` tab):** Automated 6-step Chiller + Pump verification (`≤ 0.5 km/h` + unplugged + `12V ≥ 12.40 V` interlock, `NRC 0x33` explanation if Tata `0x27` locks `0x2F`), 6 single actuators (`3437`, `3439`, `344D`, `344C`, `3453`, `3452`) with keep-alive timer & readback, and sticky **🛑 Emergency Release All (`2F..00 + 1001`)**.
- **`0x14` Clear DTCs (`DTCs` tab):** Per-ECU `14 FF FF FF` with confirmation prompt reminding you to export JSON/CSV & save Freeze Frames first.
- **`0x31` RoutineControl (`Tech` tab):** Quick **`31 03 3409` BCM Input Switch Status** button plus raw `0x31` routine execution.
- **Expert Raw Diagnostic Terminal (`Tech` tab):** ECU target chips (`BMS`–`IMMO`) + arbitrary valid hex diagnostic commands when armed.
- **Permanently Hard-Blocked (Even in Expert Mode, JS + Java):** Flashing (`34–37`), ECU Reset (`11`), WriteData (`2E`), CommControl (`28`), SecurityAccess (`27`), OBD-II Clear (`04`), HV Charging Gun Lock (`2F 3436`), AES/RF secret keys (`125B`, `4222`, `4428`, `5246`, `349A`, `354B`, `3590`, `7283`, `722D`), dangerous `0x31` routines (`4Fxx`, `2002`, `FF00`, `200A`), and CR/LF/control-char injections.

## Diagnostic Suite Features (v4.6.0)
- **Read-Only Multi-ECU DTC Scanner (`DTCs` tab, UDS `0x19`):** Scans `BMS`, `VECU`, `BCM (190209)`, `DCDC`, `MCU`, `OBC`, `PEPS` (optional `IMMO`), decodes 3-byte DTCs & status masks (`Active/Pending`, `Confirmed/History`, `Unrun Monitors`), supports per-DTC Freeze Frame (`19 04`), owner-capture quick Freeze Frames (`B224A(15)` / `B2260(15)`), JSON/CSV export, and a hardened modulo-16 ISO-TP multi-frame parser (`parseUds19`) verified against a real 20-frame vLinker capture (`U1329(08)`).
- **Offline DTC Dictionary:** `2,478` Tata Punch.ev OEM fault codes across 26 ECUs + `195` SAE J2012 generic codes + `109` ISO 15031-6 Failure Type Bytes — instant offline search by code, keyword, or ECU.
- **Safe Read-Only ECU Bus Discovery:** Sweeps `0x700–0x7F7` (skipping `0x7DF`) using **only `3E00` TesterPresent** with 12V Aux Guard and automatic `ATST` restore.
- **Dual-Loop Thermal Comparison Card:** Side-by-side pack max/min, coolant in/out, and charge-plug pin temps with `ΔT` badges; tap any bar to open the Live Sensor Inspector.
- **Read-Only Diagnostic Terminal (`Tech` tab):** Quick-chip command runner strictly enforcing the JS + Java allowlist.
- **Hardened Security Precautions:** Added `0x27` (`SecurityAccess`) and `0x04` (OBD-II Clear DTCs) to `BLOCKED_SIDS` in **both** JS and Java `ObdBridge.java`; allowed strictly `1902XX` and `1904XXXXXX(01|FF)`. **Intentionally excluded** `0x2F` actuator controls (compressor/pump/valve forcing), `0x14` Clear DTCs, `0x31` RoutineControl, unrestricted raw terminals, and unverified/conflicting `ALL_PIDS` entries (e.g. secret keys `125B/4222/4428/5246` and `-3200` offset error on `BMS 3401`).

## Live Sensor Inspector (v4.5.2)
- **Tap any sensor card, All Readings row, or 102-cell map legend pill** to open a live focus sheet with industry-standard **P0–P3** priority cadence (`P0`: ~2.5 Hz / 400 ms, `P1`: ~1.2 Hz / 850 ms, `P2`: 0.6 Hz / 1.6 s, `P3`: on-demand + 10 s).
- **Bus-safe half-duplex scheduling:** Uses road-safe default session `1001` (escalating to `1003` only on `NRC 0x7F` and restoring `1001` on close), same-ECU companion context reads (zero header thrash), and **Boost to P0** pinning when Live Monitor is running.
- **Safety & power guards:** Checks 12V Aux Guard (`<12.40 V` pause / `≤12.30 V` hard stop), auto-pauses after `60 s` or when backgrounded, closes cleanly on Android Back button, and flags unconfirmed `WATCHLIST` registers without guessing formulas.

## Highlights
- **100% Read-Only Safety (Defense in Depth):** Strict command allowlist enforced in **both** JavaScript (`assertSafeCommand`) and native Android Java (`ObdBridge.assertSafeCommand`). Write/control UDS SIDs (`2E`, `11`, `28`, `34–37`, `2F`, `31`, `14`), stalling DIDs, and control characters/newline injections are permanently blocked.
- **100% Offline & Privacy-First:** Declares **zero `INTERNET` permission**. No cloud, analytics, accounts, or tracking.
- **Native Classic Bluetooth SPP & BLE GATT Bridges:** Bypasses Android WebView's lack of Web Bluetooth / Web Serial APIs with native `BluetoothSocket` RFCOMM (`00001101-...` with secure, insecure, and channel-1 fallbacks) and native `BluetoothLeScanner` + `BluetoothGatt` (supporting all 4 adapter UART profiles + dynamic fallback + MTU 247 + 20-byte chunking).
- **12V Aux Battery Guard:** Automatic soft pause below **12.40 V** and immediate hard stop at/below **12.30 V** on live connections.
- **P0–P3 Priority-Batched Live Monitor:** Fast HV safety/power every cycle (P0), thermal/charging every 2nd cycle (P1), rotating deep/watchlist batches (P2), and static baselines once per session (P3), with deadband change logging, sparklines, event markers, and ECU sleep backoff.
- **Tiny Footprint:** **~141 KB** signed APK (`minSdk 26` / Android 8.0, `targetSdk 35` / Android 15), zero third-party SDK dependencies, pure Java + Android SDK build pipeline.
- **Full Android Integration:** `MediaStore` exports to `Downloads/PunchEV/`, native `ClipboardManager`, `PrintManager` PDF/print, `FLAG_KEEP_SCREEN_ON`, `onShowFileChooser` JSON import, native alert/confirm/prompt dialogs, Android 15 edge-to-edge inset padding, orientation-safe (`configChanges`), and Back-button navigation.

## Fixes Included in v4.5.1 (on top of v4.5)
1. **Singleton `AudioContext` in `playAlertBeep()`:** Fixes silent alert failure after ~6 beeps in Chromium/WebView.
2. **Monitor loop race & error guard:** Monotonic `state.mon.runId` prevents overlapping loops on rapid Stop → Start; `.catch()` prevents frozen UI on unexpected throws.
3. **Throttled `localStorage` charge-trend writes:** `evaluateWatchdogs()` only writes `punchev_wd_chg_v1` when charge balance data actually changes.
4. **Import & storage corruption guards:** `validateAndNormalizeSnap()` coerces non-numeric string `id` safely; `loadStorage()` filters corrupt entries in `punchev_care_v2_hist`, `punchev_wd_chg_v1`, and `punchev_care_v4_changes`.
5. **12V precision consistency:** Aligned `.toFixed(2)` across Hero stats, History rows, and plain-text reports to match 12.40 V / 12.30 V guard thresholds.
6. **History 12.3 V hard-stop reference line:** Added alongside 12.4 V warning line on the 12V trend sparkline.
7. **Watchlist & change-feed transparency:** Removed the 32-card cap in `renderWatchlistEvidence()` and added a footer count notice when the change feed exceeds 150 displayed rows.

## Supported Real-Car Calibration Status
Verified against a real parked READY Tata Punch.ev Empowered+ LR scan (`SoH 93.5%`, `64,838 km`, `SoC 88.8%`, `339.5 V`, `3 mV` spread, `33 °C`, insulation `12,000 kΩ`, `DCDC 1317 13.4 V @ 23.5 A`).  
Unconfirmed DIDs (`VECU 34FD/34FF`, `34AD`, `BMS 3414`, `VECU 7002`, `BCM 4402`, `A004`, `3470/3471`, `350A`, `342B`, `3422`, `3468`, `BMS 347B/347C`, `353E/353F/3567`, `3540`, `340E=10`, `3527` polarity) are explicitly flagged rather than guessed.

## Build From Source (Offline, No Gradle Required)
Requires OpenJDK 11+ and Android SDK (`platforms/android-35` + `build-tools/35.0.0`):

```bash
export ANDROID_HOME=/path/to/android-sdk
./build.sh
```

Output APK is written to `build/PunchEV_Care_Pro_v4_5.apk` (or pass a custom path as `$1`).  
Override signing credentials via `KEYSTORE_PATH`, `KEYSTORE_ALIAS`, and `KEYSTORE_PASS` environment variables. **Never commit your private keystore.**

## Verification Status
- **Node.js built-in Unit Suite:** `39/39` passed
- **Integration Scenarios:** `10/10` passed
- **Safety Fuzz Suite (JS):** `29/29` passed
- **JVM `ObdBridge.assertSafeCommand`:** `46/46` passed
- **APK verification:** `apksigner verify` (v2 + v3 schemes) & `aapt2 dump badging/permissions` verified
- **Caveat:** Real-vehicle Classic BT SPP / BLE hardware testing on physical Android devices has not yet been performed inside this build environment. Always test parked with the vehicle in `READY` mode first.

## Repository Layout
- `AndroidManifest.xml` — Permissions & offline config (no `INTERNET`)
- `src/in/punchev/carepro/MainActivity.java` — WebView shell, edge-to-edge insets, dialogs, file picker, `MediaStore`/`PrintManager`/clipboard bridges
- `src/in/punchev/carepro/ObdBridge.java` — Classic BT SPP + BLE GATT bridge with read-only allowlist enforcement
- `assets/index.html` — Complete single-file Punch.ev Care Pro v4.5.1 web app (also usable standalone in Chrome)
- `res/` — Dark theme & adaptive vector launcher icon
- `build.sh` — Reproducible offline SDK build script
