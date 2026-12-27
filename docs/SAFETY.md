# Safety Model & Security Architecture

**Punch.ev Care Pro** uses **defense in depth**: every command sent to the OBD2 adapter passes through the exact same policy in **both** JavaScript (`assertSafeCommand` in `assets/index.html`) and native Android Java (`ObdBridge.assertSafeCommand` in `src/in/punchev/carepro/ObdBridge.java`).

## 1. Operating Modes

| Service / Action | Default (`🔒 Read-Only`) | Gated (`⚠️ EXPERT ARMED`) | Notes |
|---|---|---|---|
| `AT*` / `ST*` adapter setup | Allowed (`<= 24` chars, alphanumeric) | Allowed (`<= 24` chars, alphanumeric) | Blocks CR/LF, `;`, and control chars |
| `10 01` / `10 03` sessions | Allowed | Allowed | Restores `10 01` when idle/closed |
| `3E 00` / `3E 80` TesterPresent | Allowed | Allowed | Read-only keep-alive & bus discovery |
| `22 XXXX` / `22 XXXX 1` reads | Allowed (except denylist) | Allowed (except denylist) | Single-frame fast cache auto-verified |
| `19 02 XX` DTC status read | Allowed | Allowed | Read-only fault code listing |
| `19 04 DDDDDD (01\|FF)` Freeze Frame | Allowed | Allowed | Read-only snapshot record |
| `2F` IO Control (Cooling Actuators) | **BLOCKED** | Allowed (except `3436`) | Auto-releases `2F..00` on finish/abort/E-Stop |
| `14 FF FF FF` Clear DTCs | **BLOCKED** | Allowed (with confirm + 12V guard) | Always export JSON/CSV & FF first |
| `31` RoutineControl | **BLOCKED** | Allowed (except `4Fxx/2002/FF00/200A`) | Includes `31 03 3409` BCM switch check |
| Other valid hex diagnostic frames | **BLOCKED** | Allowed (non-hard-blocked only) | Even length `2..64` hex chars |
| `34`, `35`, `36`, `37` Flash/Download | **BLOCKED** | **PERMANENTLY BLOCKED** | Prevents ECU bricking |
| `11` ECU Reset | **BLOCKED** | **PERMANENTLY BLOCKED** | Prevents live bus/module reset |
| `2E` WriteDataByIdentifier | **BLOCKED** | **PERMANENTLY BLOCKED** | Prevents arbitrary EEPROM writes |
| `28` CommunicationControl | **BLOCKED** | **PERMANENTLY BLOCKED** | Prevents silencing CAN bus |
| `27` SecurityAccess | **BLOCKED** | **PERMANENTLY BLOCKED** | Prevents seed-key lockout |
| `04` OBD-II Clear DTCs | **BLOCKED** | **PERMANENTLY BLOCKED** | Use explicit per-ECU `14` in Expert Mode |
| `2F 3436` HV Charging Gun Lock | **BLOCKED** | **PERMANENTLY BLOCKED** | Prevents physical HV plug lock hazard |
| `31 xx 4Fxx`, `2002`, `FF00`, `200A` | **BLOCKED** | **PERMANENTLY BLOCKED** | Flashing/erase/destructive routines |
| `22 125B`, `4222`, `4428`, `5246` | **BLOCKED** | **PERMANENTLY BLOCKED** | AES / RF secret key DIDs |
| `22 349A`, `3436`, `354B`, `3590`, `7283`, `722D` | **BLOCKED** | **PERMANENTLY BLOCKED** | Known unsafe / stalling / write DIDs |
| CR / LF / NUL / control chars | **BLOCKED** | **BLOCKED** | Prevents command injection |

## 2. How Expert Mode Is Gated
- **Always defaults to `🔒 Read-Only`** on every app launch.
- Never persisted to `localStorage`.
- Unlocking requires:
  1. Checking the **parked (`0 km/h`), handbrake engaged, unplugged** acknowledgment.
  2. Typing **`EXPERT`** verbatim.
- Calls `window.AndroidObd.setExpertMode(true/false)` so the native Java layer enforces the exact same lock state.
- **Auto-disarms immediately** on Bluetooth disconnect, app restart, or tapping **🛑 EMERGENCY RELEASE ALL (`2F..00 + 1001`)** inside the sticky header bar.

## 3. 12V Aux Battery Guard & Bluetooth Keep-Alive (`v5.2.0`)
Checked on live Bluetooth connections before snapshots, during Live Monitor cycles, during Live Sensor Inspector focus polling, before DTC scans, before `0x14` Clear DTCs, before Bus Discovery, before Calibration captures, and before `0x2F` tests:
- **Strict `ATRV` Parsing (`parseAtrvVoltage` in JS & Java):** Accepts only genuine voltage readings (`[6.0, 18.0] V`, trailing `V` or standalone decimal) and rejects hex/NRC noise such as `"7F 22 31"` or CAN frames that previously caused false cutoffs.
- **Transient Confirmation & Offset Calibration:** Low readings trigger a 2-sample confirmation retry (preventing single compressor/fan dip cutoffs), and users can apply a bounded adapter ADC offset (`#prefAuxOffsetIn`, `-0.50` to `+0.80 V`).
- **`< 12.40 V` (configurable soft limit):** Soft pause & alert warning (put car in `READY` mode so DC-DC charges 12V). Live Monitor auto-resumes once voltage recovers `>= warnV + 0.08 V`.
- **`≤ 12.30 V` (configurable hard limit):** Immediate hard stop, session `1001` restore, and audible alert.
- **Continuous Monitoring:** Removed the arbitrary 60 s 360° live auto-pause and raised `INSP_IDLE_MS` to `15 min` so diagnostics continue until Aux Guard limits or user stop.
- **Bounded `WAKE_LOCK` & Keep-Alive (`ObdBridge.java`):** Declares normal permission `android.permission.WAKE_LOCK` solely for a bounded `PARTIAL_WAKE_LOCK` (`PunchEV:BtKeepAlive`, 60 min max) while Bluetooth is connected, paired with a 15 s idle `ATRV` heartbeat and BLE `CONNECTION_PRIORITY_HIGH`. Released immediately on disconnect or destroy.
- **Opt-In Persistent Logging Service & Charging Alerts (`v5.4.0`):** `ObdKeepAliveService` (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CONNECTED_DEVICE`, `POST_NOTIFICATIONS`) stays **OFF** by default, uses `START_NOT_STICKY`, verifies API 34+ Bluetooth runtime permission before calling `startForeground`, and runs only when explicitly toggled by the user, displaying a persistent ongoing notification with a 1-tap **Stop** action. High-priority alerts (`CH_ALERTS`) notify on live connections for user-set charging SoC target (with reset hysteresis), low SoC (`<= 15%`), high cell temp (`> 45 °C`), and low 12V aux (`< warnV`). Offline Android `TextToSpeech` voice alerts are opt-in and never leave the device.

## 4. User-Authenticated Online Mode & Privacy Model (`v6.1.0`)
- **`Online Direct Connection` defaults to `OFF`** — local diagnostics, Live Monitor, DTC scanner, and sensor auditing continue working completely offline.
- Declares `android.permission.INTERNET` strictly for **HTTPS-only** authenticated API requests and update checks, with **`android:usesCleartextTraffic="false"`** and **`android:allowBackup="false"`** enforced in `AndroidManifest.xml` and CI.
- `WebView` serves bundled assets over virtual HTTPS origin **`https://appassets.androidplatform.net/`** (strict MIME types + path-traversal blocking, no AndroidX bloat), disables `allowFileAccess`/`allowContentAccess`/universal file access, and blocks non-origin navigation. External links in `MainActivity.openExternalUrl()` use an **exact pinned allowlist** (no wildcard `*.run.app`/`*.cloud.run`): `punchev-care-online-766034899684.asia-east1.run.app`, `punchev-care-online-gjlnez5tnq-de.a.run.app`, `github.com/tharappeljosejames/Open-OBD2-Dx`, and sanitized `mailto:`.
- Google Sign-In happens in the system browser on the companion console (never in an embedded WebView or hardcoded credentials). The backend verifies every Firebase ID token server-side (`verifyIdToken`), enforces least-privilege Firestore Security Rules (`firestore.rules`), and restricts the Developer Triage Inbox exclusively to verified `tharappeljosejames@gmail.com`.
- Calibration Bundles, 360° Feedback Exports, Online Audit payloads, and AI Assist Prompts automatically scrub `F190` (VIN), `F18C`, secret/stalling DIDs, MAC addresses, emails, phones, GPS coordinates, and API keys (`scrubForAi` / `scrubForBackend`).
- **APK Updates:** Update checks read signed release metadata + SHA-256 checksums (`GET /api/updates/latest`). The app never silently rewrites its own APK; downloads open externally for user-confirmed Android installation.
- **DPDP Right to Erasure:** **Tech → Legal, Privacy & Data Rights → Erase All Local Data** wipes all local `localStorage` keys (including `punchev_online_auth_v1`, `punchev_v54_autopilot`, `punchev_care_v54_lang`, rolling history, pins, and firmware snapshots) and clears in-memory tokens/keys.

## 5. Gated AI Assist Mode (`v4.9.0+`)
- **Locked on every launch (`state.aiMode = false`)** — never persisted to `localStorage`. Requires checking the privacy/safety acknowledgment and typing **`AI`** verbatim.
- **Authenticated Live Audit + Share/Copy Handoff:** Users can run live scrubbed audits against the authenticated HTTPS backend (using built-in rule checks or an optional personal RAM-only Gemini API key), or share scrubbed prompts via Android `Intent.ACTION_SEND`.
- **Optional Local / OpenAI-Compatible Endpoint (Standalone Chrome/Web Only):** Explicitly blocked when `isAndroidNative()` is true. In standalone Chrome, restricts URLs to `https://` or loopback HTTP (`localhost`, `127.0.0.1`, `::1`), keeps API keys in memory only, and prompts before every call.
- **Sandboxed Patch Validation (`punchev_ai_patch_v1`):** AI output is never executed as code or auto-applied. Every proposed formula override is validated through `evalEquationSafe()`, every proposed new DID must pass `assertSafeCommand("22" + did, false)` and the secret denylist, built-in `SENSORS` (`0..878`) stay immutable, and every apply backs up previous overrides for one-tap Rollback.

## 6. Road Safety & Legal Compliance (`v5.1.0+`)
- **Motor Vehicles Act, 1988 Sec. 184:** First-Time Setup requires acknowledging 18+ parked/passenger use, and `#motionGuardBar` (plus the Car Cockpit `#aaDrivingBadge`) triggers live whenever speed `> 2 km/h` (with a session-only **Passenger View** dismiss).
- **Non-OEM Framing, Original Assets & Anti-Tampering:** Diagnostic Summaries clearly disclaim non-OEM/non-statutory status; Studio 360° renders are original logo-free images (no OEM/third-party copyrighted photos); Expert Mode displays explicit IT Act Sec. 43/66 & warranty-history erasure warnings.
- **Android Auto Module (`android-auto/`):** Uses Google's read-only `androidx.car.app` `IOT` templates (`GridTemplate` / `ListTemplate`) fed by thread-safe `VehicleTelemetryState.java`, with `HostValidator` allowlisting enforced for non-debuggable builds; full interactive graphics live in the mounted/parked in-app Car Cockpit (`#aaCockpitModal`).
- See [`docs/LEGAL.md`](LEGAL.md) for the full compliance matrix, trademark notice, DPDP Act 2023/Rules 2025 privacy notice template, and pre-commercial checklist.

