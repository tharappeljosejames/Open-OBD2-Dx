# Contributing

Contributions that improve formula accuracy, parser robustness, Android compatibility, or documentation are welcome.

## Guidelines
1. **Never weaken permanent safety hard-blocks** (`34–37`, `11`, `2E`, `28`, `27`, `04`, `2F 3436`, secret keys, dangerous `31` routines) in either `assets/index.html` or `src/in/punchev/carepro/ObdBridge.java`. Keep JS and Java allowlists byte-for-byte identical.
2. **Preserve backward compatibility** for all `localStorage` keys and existing `SENSORS` IDs (`0..878`) so saved user histories keep working.
3. **Back every formula change with real-car evidence** — include a privacy-scrubbed `punchev_calibration_bundle_v1` JSON or hex capture showing expected vs decoded values. Never guess unconfirmed DID formulas.
4. **Never commit secrets or private keystores** (`*.jks`, `*.keystore`, VIN logs, or `125B`/`4222`/`4428`/`5246` captures).

## Local Build & Verification
```bash
export ANDROID_HOME=/path/to/android-sdk
./build.sh
```
Open `assets/index.html` (or run inside the APK) → **Tests** tab → run **Unit Suite**, **Scenarios**, and **Safety Fuzzer**. All checks must pass with zero console errors before opening a pull request.
