# Local Auto-Improve, Formula Solver & Trend Forecast (`v5.2.0-auto`)

This branch (`feat/local-auto-improve`) extends `feat/online-ai-assist` exclusively inside the **private** repository [`tharappeljosejames/punchev-care-pro-ai`](https://github.com/tharappeljosejames/punchev-care-pro-ai). Public `main` (`punchev-care-pro`) remains **100% offline** with zero `INTERNET` permission.

## Features Added

### 1. Longitudinal Trend & Degradation Forecast (`History` → `#autoTrendCard`)
- Pure-JS Ordinary Least Squares (OLS) linear regression across locally saved health snapshots (`punchev_care_v2_hist`) and top-of-charge normalized drift (`punchev_wd_chg_v1`).
- Tracks **Battery SoH Fade** (`%/mo` + projected months to 70% warranty floor), **12V Aux Trend**, **Cell Spread ΔV**, and **Top-of-Charge Drift**.
- Renders crisp inline SVG charts with dashed OLS regression lines — zero external charting libraries, zero cloud calls.

### 2. Local Ground-Truth Formula & Scaling Auto-Solver (`Tech` → `#autoLabCard`)
- Enter one or more `(Raw Hex, Actual / Dashboard Value)` pairs for any readable sensor in the 879-sensor catalog (excluding permanently blocked secret/stalling DIDs).
- Evaluates in `< 5 ms` on-device across:
  - Adjustments to the current equation (`×0.001..1000`, `-1×`, snapped median offset).
  - Byte decoders: `A`, `Signed A`, `U16 BE`, `S16 BE`, `U16 LE`, `Byte B`, `U24 BE`, `U32 BE`.
  - Clean automotive ratios/offsets (`0.1`, `0.01`, `0.1125`, `-40`, `-50`, `-120`, `-320`, `-510`, `-600`, `-17000`, etc.) and snapped/exact OLS affine regression (`y = m*x + b`).
- Scores every candidate with `RMSE`, `MaxErr`, `R²`, and conservative **confidence (0–99%)**:
  - **1 sample:** capped at `72%` (review only).
  - **2 samples:** capped at `86%` (review only).
  - **3+ samples:** eligible for **Auto-Apply** only when `confidence >= 92%`, `maxErr <= tol`, and RMSE improves by `>= 50%`.

### 3. Automated Post-Scan Cross-Checks & Bit-Mask Hypotheses
- Runs automatically after every live snapshot (`doSnapshot()`) and on-demand via **Run Auto-Analysis Now**:
  - Cross-checks verified `BMS` baselines against secondary `VECU` sensors (`3400/341E` Pack V, `3402/3421` SoC, `3403/3422` SoH, `3409/3423` Max Temp, `340B/3424` Min Temp) to detect clean scaling/offset mismatches.
  - Derives exact byte-change and `GetBit(...)` XOR hypotheses from `buildCalBundle()` diffs (`MOVED` registers).
  - Summarizes active `WATCHLIST` DIDs and `360°` naked-eye mismatch flags.

### 4. Reversible Auto-Apply & Audit Log (Safety Invariants)
- **Default `Review Only` (`autoApply = false`)** until toggled ON by the user; imported Full App Backups always reset `autoApply = false`.
- **Non-destructive overlays:** Never mutates built-in `SENSORS` (`0..878`). Stores every fix inside `punchev_ai_overrides_v1` with automatic `state.aiRollback` snapshots.
- **Full Audit Log (`punchev_auto_improve_log_v1`):** Logs timestamp, sensor, old → new equation, source, confidence, `RMSE` before/after, and mode (`auto`/`manual`) with **1-tap Undo** per entry.
- **Mandatory sandbox check:** Every generated expression passes `evalEquationSafe()` and physical range bounds. Secret/stalling DIDs (`CAL_PRIVACY_EXCLUDE_DIDS`) and dangerous UDS commands remain permanently blocked in JS and native Java.

### 5. Offline Scrubbed AI Review Prompt Handoff (Zero `INTERNET`)
- Packages scrubbed auto-analysis findings, calibration bit-mask hypotheses, and active overrides into a `punchev_ai_patch_v1` prompt and copies it locally for manual sharing to any AI app.
- Strictly zero network permission (`main` APK never opens sockets). Imported AI patches remain **preview-only** until you explicitly approve them.

## Data Erasure & Backups
- All three new keys (`punchev_auto_samples_v1`, `punchev_auto_improve_log_v1`, `punchev_auto_cfg_v1`) are included in Full App Backup v2 and permanently wiped by **Tech → Legal, Privacy & Data Rights → Erase All Local Data**.
