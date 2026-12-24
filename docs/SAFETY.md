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

## 3. 12V Aux Battery Guard
Checked on live Bluetooth connections before snapshots, during Live Monitor cycles, during Live Sensor Inspector focus polling, before DTC scans, before `0x14` Clear DTCs, before Bus Discovery, before Calibration captures, and before `0x2F` tests:
- **`< 12.40 V`:** Soft pause & alert warning (put car in `READY` mode so DC-DC charges 12V).
- **`≤ 12.30 V`:** Immediate hard stop, session `1001` restore, and audible alert.
- A 5-sample median is shown in the 12V pill tooltip purely as an advisory; hard stops react **immediately** without median lag.

## 4. Zero-Network Privacy Model (`main` Offline Edition)
- Declares **zero `INTERNET` permission** in `AndroidManifest.xml` (verified by CI `aapt2 dump permissions`).
- Sets **`android:allowBackup="false"`** in `AndroidManifest.xml` so Android Auto Backup / cloud sync cannot silently upload local diagnostic histories.
- `WebView` restricts `allowFileAccess`, `allowContentAccess`, `allowFileAccessFromFileURLs`, `allowUniversalAccessFromFileURLs`, and blocks non-`file:///android_asset/` navigation.
- Calibration Bundles, 360° Feedback Exports, and AI Assist Prompts exclude `F190` (VIN), `F18C`, and all secret/stalling DIDs automatically.
- File exports sanitize filenames before writing to `Downloads/PunchEV/`.
- **DPDP Right to Erasure:** **Tech → Legal, Privacy & Data Rights → Erase All Local Data** wipes all 17 `localStorage` keys and resets in-memory state cleanly.

## 5. Gated AI Assist Mode (`v4.9.0+`)
- **Locked on every launch (`state.aiMode = false`)** — never persisted to `localStorage`. Requires checking the privacy/safety acknowledgment and typing **`AI`** verbatim.
- **Zero-`INTERNET` APK Handoff (`main`):** Uses Android's `Intent.ACTION_SEND` chooser (`MainActivity.shareText`) or clipboard Copy — the offline APK itself can never open a network socket.
- **Optional Local / OpenAI-Compatible Endpoint (Standalone Chrome/Web Only on `main`):** Explicitly blocked when `isAndroidNative()` is true. In standalone Chrome, restricts URLs to `https://` or local LAN HTTP (`localhost`, `127.0.0.1`, `::1`, `192.168.*`, `10.*`), keeps API keys in memory only (never stored), and prompts for explicit confirmation before every call.
- **Mandatory Redaction (`scrubForAi`):** Strips secret/identity DIDs, 17-char VINs, MAC addresses, emails, phone numbers, GPS coordinates, and API keys/tokens before generating any prompt preview.
- **Sandboxed Patch Validation (`punchev_ai_patch_v1`):** AI output is never executed as code. Every proposed formula override is validated through `evalEquationSafe()`, every proposed new DID must pass `assertSafeCommand("22" + did, false)` and the secret denylist, built-in `SENSORS` (`0..878`) stay immutable, and every apply backs up previous overrides for one-tap Rollback.

## 6. Road Safety & Legal Compliance (`v5.1.0`)
- **Motor Vehicles Act, 1988 Sec. 184:** First-Time Setup requires acknowledging 18+ parked/passenger use, and `#motionGuardBar` triggers live whenever speed `> 2 km/h` (with a session-only **Passenger View** dismiss).
- **Non-OEM Framing & Anti-Tampering:** Diagnostic Summaries clearly disclaim non-OEM/non-statutory status; Expert Mode displays explicit IT Act Sec. 43/66 & warranty-history erasure warnings.
- See [`docs/LEGAL.md`](LEGAL.md) for the full compliance matrix, trademark notice, DPDP Act 2023/Rules 2025 privacy notice template, and pre-commercial checklist.

