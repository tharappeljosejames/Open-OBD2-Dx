# Android Auto Module (`androidx.car.app` — `IOT` Category)

This directory contains the industry-standard **Android Auto / Android Automotive OS** `CarAppService` module wired directly to [`VehicleTelemetryState.java`](../src/in/punchev/carepro/VehicleTelemetryState.java).

## Why Two Car Views?
- **Official Android Auto Head Units (`android-auto/`):** Google's driver-distraction rules block arbitrary HTML/WebViews and custom interactive 3D scenes inside Android Auto `IOT` apps. This module uses Google's approved `GridTemplate` (`PunchEvHomeScreen`) and `ListTemplate` (`PunchEvStatus360Screen`) refreshed live from `ObdBridge` / WebView via `AndroidBridge.updateCarTelemetry(json)`.
- **Mounted Phone / Aftermarket Android Head Units (Built into APK):** Tap **Car Cockpit** in the header (or inside the 360° card) for the full-screen landscape **Coolwalk-style HMI** featuring the **live interactive 360° Studio + 3D EV view**, animated doors/bonnet/boot/charge-flap/lighting overlays, giant SoC/Range/kW/12V gauges, and automatic **MV Act Sec. 184 driving-mode lock** above `2 km/h`.

## Building & Testing in Android Studio / DHU
1. Open the repository in Android Studio with Gradle (`compileSdk 35`, `minSdk 26`).
2. Include `:android-auto` in your root `settings.gradle` and add `implementation project(':android-auto')` to your app module. *(Note: the core offline `./build.sh` remains zero-Gradle and intentionally omits `androidx.car.app` so APKs compile cleanly in 10 seconds with zero external dependencies.)*
3. Enable **Android Auto Developer Mode** on your phone (or run Google's **Desktop Head Unit / DHU** on desktop) and launch **Punch.ev Care Pro** under the **IOT** category.
4. `PunchEvCarAppService.java` enforces `HostValidator.Builder` with `androidx.car.app.R.array.hosts_allowlist_sample` in non-debuggable builds and uses `ALLOW_ALL_HOSTS_VALIDATOR` only when `FLAG_DEBUGGABLE` is set. For Google Play production release, extend the allowlist as needed to meet Play Store policy.
