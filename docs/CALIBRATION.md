# Calibration & Formula Tuning Guide

**Punch.ev Care Pro** separates **real-car-verified formulas** from **unconfirmed Watchlist registers** so unverified guesses are never presented as confirmed facts.

## 1. Real-Car Reference Scan (`2026-12-23`, Parked `READY`)
- `BMS 3403` SoH: **`93.5%`** | `VECU A001` Odometer: **`64,838 km`**
- `BMS 3402` SoC: **`88.8%`** | `BMS 3400` Pack Voltage: **`339.5 V`** | `BMS 3401` Current: **`0.9 A`** (`(A*256+B)/10 - 320`, **not** `-3200`)
- `BMS 3415 / 3417 / 34D5`: **`3328 mV / 3325 mV / 3 mV`** spread | Pack Temp: **`33 °C`**
- `BMS 3413` Insulation: **`12,000 kΩ`** | `BMS 3492` LV Supply: **`13.5 V`** (`(A*256+B)/1000`)
- `DCDC 1317`: **`13.4 V @ 23.5 A`** (`92.7%` DC-DC efficiency)

## 2. Currently Unconfirmed / Watchlist DIDs
These are intentionally flagged as **Unconfirmed / Watchlist** in both the UI and Live Sensor Inspector until controlled logs confirm exact scaling/polarity:
- **Brake & Vacuum:** `VECU 34FD`, `VECU 34FF`, `VECU 3468`, `VECU 3429/342A`, `VECU 343B/343C`
- **Drive / Gear / Motor:** `VECU 3547`, `VECU 350A`, `VECU 342B`, `VECU 3422`, `MCU 0506–0520`
- **BMS & Safety Flags:** `BMS 340E` (code `10`), `BMS 3414`, `BMS 347B/347C`, `BMS 3527` (polarity: likely active-low when `340D=0` & `3404=6`), `BMS 353E/353F/3567`, `BMS 3540`
- **Charging & Body:** `VECU 3470/3471` (CCS pins), `VECU 7002`, `BCM 4402`, `BCM A004`, `PEPS 4210`

## 3. Guided Calibration Bundle Recorder (`Monitor` tab)
| Scenario ID | Steps | Purpose | Safety |
|---|---|---|---|
| `brake` | 3 | Brake pedal `0% → 50% → 100%` | Parked, `READY`, Read-Only |
| `gear` | 4 | `P → R → N → D` (foot on brake) | Parked, `0 km/h`, Read-Only |
| `ac` | 2 | A/C OFF → A/C LO + max blower | Parked, `READY`, Read-Only |
| `wake` | 2 | Accessory (not READY) → `READY` | Parked, Read-Only |
| `drive` | 4 | `0 → 30 → 50–60 km/h → regen` | **Passenger operates phone** |
| `ac_chg` | 2 | Unplugged → AC wall charging | Note wall meter V/A/kW |
| `all_wl` | 1 | Full Watchlist sweep + core ctx | Parked, Read-Only |

### Export Schema (`punchev_calibration_bundle_v1`)
```json
{
  "format": "punchev_calibration_bundle_v1",
  "appVersion": "4.7.2",
  "scenario": "brake",
  "scenarioTitle": "Brake Pedal & Vacuum",
  "capturedAt": "2026-12-23T18:55:00.000Z",
  "source": "vLinker MC-Android",
  "groundTruth": "Dash 0 km/h, Ambient 31C",
  "privacyScrubbed": true,
  "excludedSecretDids": ["125B","349A","354B","3590","4222","4428","5246","722D","7283","F18C","F190"],
  "steps": [
    {
      "stepIndex": 1,
      "label": "Brake 0% (Released)",
      "capturedAt": "2026-12-23T18:54:40.000Z",
      "atrv": 13.82,
      "readings": [
        { "ecu": "VECU", "did": "34FD", "key": "VECU:34FD", "name": "...", "rawHex": "BC4A", "currentEq": "...", "currentVal": 482.02, "status": "OK", "nrc": null }
      ]
    }
  ],
  "diffSummary": [
    { "key": "VECU:34FD", "name": "...", "distinctHex": ["BC4A","C2F7"], "hexPerStep": ["BC4A","C2F7"], "values": [482.02,499.11], "moved": true }
  ]
}
```

## 4. Privacy Reminder
Before sharing any log publicly, verify it contains **no VIN (`F190`), GPS coordinates, phone metadata, or secret-key DIDs**. Calibration Bundles scrub these automatically; avoid committing raw third-party logs to public repositories.
