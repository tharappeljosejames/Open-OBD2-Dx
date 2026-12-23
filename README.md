# Punch.ev Care Pro v4.5.1 (Android APK + Web App)

Offline, read-only EV battery health diagnostics, priority-batched live monitor, 102-cell LFP balance map, calibration lab, and automated testing suite for the **Tata Punch.ev Empowered+ LR (35 kWh LFP)**.

## Direct Download
- **Android APK (`v4.5.1`, 141 KB):** [Download `PunchEV_Care_Pro_v4_5.apk`](releases/PunchEV_Care_Pro_v4_5.apk) ([checksum](releases/PunchEV_Care_Pro_v4_5.apk.sha256): `e1ddc2b48fe20cf7d21cb2e9ab0420d56ee8fb5a07013a4adbd124d0db7d6d96`)
- **Standalone Web App:** [assets/index.html](assets/index.html)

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
