# Legal, Regulatory & Compliance Guide

> **Not Legal Advice:** This document is a technical compliance checklist and disclosure template prepared for **Punch.ev Care Pro**. Before commercial launch, paid distribution, or publishing to app stores, have a qualified Indian technology/automotive lawyer review and customize the entity name, registered address, privacy policy URL, and grievance officer contact details below.

## 1. Applicable Laws & Regulations (India Primary)

| Law / Standard | How It Applies to This App | Status / Control Implemented |
|---|---|---|
| **Digital Personal Data Protection Act, 2023 (DPDP Act) & DPDP Rules, 2025** *(notified 13–14 Nov 2025; Phase III substantive compliance effective 13 May 2027)* | Applies whenever personal data (VIN, vehicle identifiers tied to an owner, contact details, prompts sent to cloud AI APIs) is processed digitally. | **`main` (Offline APK):** Zero `INTERNET` permission, `allowBackup="false"`, all data stays on-device; includes right-to-erasure (**Erase All Local Data** button) and itemized local-storage notice.<br>**`feat/online-ai-assist` branch:** Adds explicit pre-send consent gate, redaction engine (`scrubForAi`), third-party/cross-border disclosure, HTTPS-only enforcement, memory-only API keys, and one-tap consent withdrawal. |
| **Motor Vehicles Act, 1988 — Section 184** *(Dangerous Driving / Handheld Device Use)* | Using a handheld phone while driving (even stopped at a red light) carries ₹1,000–₹5,000 fine / imprisonment (up to ₹10,000 & licence suspension on repeat). Mounted displays are permitted only when non-distracting. | Mandatory parked/passenger acknowledgement in First-Time Setup; live **Motion Caution Banner** triggers when speed `> 2 km/h` advising hands-off operation; **Expert Mode**, **Calibration**, **DTC Clear**, and **AI Assist** require parked confirmation. |
| **Central Motor Vehicles Rules (CMVR) & AIS-156** *(EV Safety & Anti-Tampering)* | Prohibits modifying mandatory safety systems, odometer tampering, or defeating EV battery management protections. | Permanently hard-blocks `0x2E` (WriteData), `0x34–0x37` (Flashing), `0x11` (ECU Reset), `0x28` (CommControl), `0x27` (SecurityAccess), `0x04` (OBD Clear), `2F 3436` (HV Gun Lock), and dangerous `0x31` routines in **both** JS and native Java. |
| **Information Technology Act, 2000 (Sections 43 & 66)** *(Unauthorized Access)* | Prohibits unauthorized access, data alteration, or circumvention of computer systems/ECUs beyond the vehicle owner's lawful diagnostic scope. | No seed-key brute-forcing or `0x27` bypasses; secret/key DIDs (`125B`, `4222`, `4428`, `5246`) are permanently blocked and excluded from exports/AI prompts. |
| **Trade Marks Act, 1999 — Section 30(1) & 30(2)(d)** *(Nominative / Descriptive Fair Use)* | Naming third-party brands in plain text is lawful only when honest, limited to compatibility identification, without OEM logos, and without implying endorsement/sponsorship. | Explicit **Non-Affiliation & Trademark Notice** in Setup Wizard, Health Summary/Certificate, **Tech → Legal & Privacy**, and `README.md`. **Commercial launch recommendation:** consider distributing commercially under a brand-independent title (e.g., *"EV Care Pro — Diagnostics for Tata.ev"*). |
| **Consumer Protection Act, 2019** *(Misleading Claims & Product Liability)* | Prohibits misleading representations regarding warranty certification, fitness, or guaranteed accuracy (especially important for unconfirmed/experimental DIDs and AI outputs). | Certificates are explicitly framed as **"Independent Diagnostic Summary (Non-OEM / Informational Only)"**; unverified models/DIDs carry clear `Verify DIDs` / `Watchlist` labels; AI outputs require human review and sandbox validation. |
| **Copyright Act, 1957 (India)** *(Database / Manual Sourcing)* | Redistributing verbatim copyrighted OEM workshop manuals, proprietary DTC tables, or copyrighted images in a commercial product risks infringement claims. | **Action required before paid commercial release:** Audit the embedded `2,478` DTC text descriptions and `879` DID definitions to confirm clean-room authorship, public SAE J2012 / ISO 15031-6 origin, or appropriate licensing. |
| **Google Play Store Policies** *(if distributed via Play Store)* | Requires a public Privacy Policy URL, accurate Data Safety form, explicit justification for Bluetooth permissions, and compliance with distracted-driving policies. | `BLUETOOTH_SCAN` already sets `usesPermissionFlags="neverForLocation"`; `allowBackup="false"` prevents silent cloud sync. Separate Data Safety forms are required for `main` (no data collected/shared) vs `feat/online-ai-assist` (user-initiated AI prompt sharing). |

## 2. Non-Affiliation & Trademark Notice

> **Punch.ev Care Pro** is an **independent, open-source community diagnostic application**. It is **not affiliated with, endorsed by, sponsored by, authorized by, or certified by** Tata Motors Limited, Tata Passenger Electric Mobility Limited, or any hardware adapter manufacturer (including Vgate / vLinker).
>
> Product and model names such as *Tata*, *Tata.ev*, *Punch.ev*, *Nexon.ev*, *Curvv.ev*, *Tiago.ev*, *Tigor.ev*, *Harrier.ev*, *Ziptron*, *acti.ev*, and *vLinker* are trademarks of their respective owners and are used strictly in plain text for **compatibility identification** under nominative/descriptive fair use (Section 30, Trade Marks Act, 1999).

## 3. Privacy Notice Template (DPDP Act, 2023 & Rules, 2025)

Customize the bracketed fields before commercial release and host a matching public web page if publishing on Google Play:

- **Data Fiduciary / Publisher:** `[Insert Legal Entity or Developer Name]`
- **Registered Address:** `[Insert City, State, PIN, India]`
- **Grievance Officer (DPDP Act / IT Rules):** `[Insert Name]` — `[Insert grievance@example.com]` *(acknowledge within 24–72 hours; resolve within statutory timelines)*
- **Target Users:** Adults (`18+`) lawfully operating or inspecting their own vehicle (not directed at children).
- **Data Stored Locally on Device:** User preferences, optional vehicle nickname, garage profiles, diagnostic snapshots, DTC scan logs, maintenance reminders, session summaries, and learned ECU caches.
- **Offline Edition (`main`):**
  - **Zero `INTERNET` permission** — no network transmission occurs inside the APK.
  - **Zero Android cloud backup** (`android:allowBackup="false"`).
  - Exports (`JSON`/`CSV`/`PDF`) and Android **Share Sheet** actions occur **only** when explicitly initiated by the user.
- **Online AI Assist Edition (`feat/online-ai-assist`):**
  - Declares `android.permission.INTERNET` **solely** for user-initiated AI Assist HTTPS requests.
  - Before sending, `scrubForAi()` redacts VINs (`F190`), serials (`F18C`), secret DIDs, MAC addresses, emails, phone numbers, GPS coordinates, and API keys.
  - **Third-Party / Cross-Border Processing:** Prompts sent to external providers (e.g., Google Gemini, OpenAI, Anthropic, or custom endpoints) are processed outside the app under that provider's own privacy policy and server locations.
  - **API Keys:** Held **in volatile RAM only** — never persisted to `localStorage`, SharedPreferences, or logs.
- **Your Rights (Access, Correction, Erasure, Withdrawal):**
  - Use **History → Export / Full App Backup** to access/export all stored data.
  - Use **Tech → Legal, Privacy & Disclaimers → Erase All Local Data** to permanently delete all stored reports, garage profiles, logs, and preferences from the device.
  - On the online AI branch, locking AI Assist or revoking consent immediately halts outbound requests.

## 4. Terms of Use, Safety & Warranty Disclaimer

1. **As-Is Software (MIT License):** Provided "AS IS" without warranty of accuracy, merchantability, fitness for a particular purpose, or uninterrupted operation.
2. **Not an OEM or Statutory Certificate:** Battery health scores, range estimates, cell balance assessments, and **Diagnostic Summary Certificates** are informational estimates derived from third-party OBD2 reads. They do **not** constitute an OEM warranty determination, ARAI/statutory fitness certificate, or certified pre-purchase mechanical inspection.
3. **Warranty Impact Notice:** Read-only scanning (`0x22`, `0x19 02/04`) does not modify vehicle firmware. Using **Expert Mode** (`0x14` Clear DTCs, `0x2F` Actuator Control, `0x31` RoutineControl) erases diagnostic fault history or commands cooling hardware and may affect service investigations or warranty claims; use strictly while parked (`0 km/h`, handbrake engaged, unplugged) at the owner's sole risk.
4. **Limitation of Liability:** To the maximum extent permitted by Indian law (including the Consumer Protection Act, 2019), contributors and publishers are not liable for indirect, incidental, consequential, or vehicle-damage claims arising from use of the app, OBD2 adapters, unconfirmed DID formulas, or AI-suggested patches.

## 5. Pre-Commercial Release Legal Checklist

- [ ] Replace `[Insert ...]` Grievance Officer & publisher placeholders and host a live Privacy Policy URL (required for Google Play).
- [ ] Audit trademark usage in app title, Play Store listing, icon, and domain name (avoid implying official "Tata" or "Punch.ev" endorsement).
- [ ] Verify clean-room / licensed provenance of all `2,478` OEM DTC descriptions and `879` DID definitions before monetizing.
- [ ] Confirm GST registration / e-invoicing / Consumer Protection (E-Commerce) Rules disclosures if selling paid licenses or hardware bundles in India.
- [ ] Sign commercial APKs with a dedicated hardware-backed/offline **release keystore** (never commit `.jks` keys; enroll in Play App Signing if publishing on Play Store).
- [ ] Conduct physical bench & parked-vehicle validation across every variant advertised as supported before claiming compatibility.
