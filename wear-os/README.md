# Wear OS Companion Module (Gradle-Ready Scaffold)

Provides an at-a-glance **Punch.ev Care Pro** Wear OS Tile showing SoC %, estimated range, 12V aux voltage, and charging status — synced locally via Wear Data Layer from the phone's `VehicleTelemetryState`.

> **Build Note:** Kept separate from zero-Gradle `build.sh` so the main offline APK stays fast (~10 s, <450 KB) with zero Play Services dependencies. Open `wear-os/` in Android Studio alongside a paired Wear OS device/emulator to compile and install.
