#!/usr/bin/env python3
"""Security, SSOT sync & hygiene guard for Punch.ev Care Pro (v6.1.0+)."""
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = (ROOT / "AndroidManifest.xml").read_text(encoding="utf-8")
INDEX = (ROOT / "assets" / "index.html").read_text(encoding="utf-8")
MAIN_JAVA = (ROOT / "src" / "in" / "punchev" / "carepro" / "MainActivity.java").read_text(encoding="utf-8")
SHARED_CORE = (ROOT / "shared" / "audit-core.js").read_text(encoding="utf-8")
BACKEND_CORE_PATH = ROOT / "backend" / "audit-core.js"

errors = []

def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()

branch = git("rev-parse", "--abbrev-ref", "HEAD")
print(f"Checking branch: {branch}")

# 1. Android transport & backup hardening
if 'android:allowBackup="false"' not in MANIFEST:
    errors.append("FATAL: android:allowBackup must remain false!")
if 'android:usesCleartextTraffic="false"' not in MANIFEST:
    errors.append("FATAL: android:usesCleartextTraffic must remain false (HTTPS-only)!")

# 2. Safe patching & scrubbing invariants
if "evalEquationSafe" not in INDEX or "scrubForAi" not in INDEX:
    errors.append("FATAL: Safe patch validator and AI scrubber must remain intact!")
if "PunchEvAuditCore" not in INDEX:
    errors.append("FATAL: shared/audit-core.js SSOT not bundled into assets/index.html!")
if not BACKEND_CORE_PATH.is_file() or BACKEND_CORE_PATH.read_text(encoding="utf-8") != SHARED_CORE:
    errors.append("FATAL: backend/audit-core.js is out of sync with shared/audit-core.js — run scripts/bundle_web.py!")

# 3. No wildcard Cloud Run allowlist or legacy file:// load in MainActivity.java
if "file:///android_asset/" in MAIN_JAVA:
    errors.append("FATAL: MainActivity.java must use virtual HTTPS origin https://appassets.androidplatform.net/, not file://!")
if '.endsWith(".run.app")' in MAIN_JAVA or '.endsWith(".cloud.run")' in MAIN_JAVA:
    errors.append("FATAL: Wildcard *.run.app / *.cloud.run allowlist forbidden in MainActivity.java!")

# 4. No forbidden relays or leaked secret keys
if "api.iternio.com" in INDEX or "abrpRelayCard" in INDEX:
    errors.append("FATAL: Unrequested third-party ABRP relay code found!")
for secret_pat, label in [
    (r"\bsk-[A-Za-z0-9_-]{24,}\b", "OpenAI-style secret key"),
    (r"\bghp_[A-Za-z0-9]{24,}\b", "GitHub personal access token"),
]:
    if re.search(secret_pat, INDEX):
        errors.append(f"FATAL: Possible hardcoded {label} in assets/index.html!")

# 5. Tracked-file hygiene: never track node_modules, keystores, .p12, or service-account JSON
tracked = git("ls-files").splitlines()
for f in tracked:
    if f.startswith("backend/node_modules/") or f.startswith("node_modules/"):
        errors.append(f"FATAL: Tracked node_modules file: {f}")
    if f.endswith((".jks", ".keystore", ".p12")) or "service-account" in f.lower():
        errors.append(f"FATAL: Tracked secret/keystore file: {f}")

if errors:
    for e in errors:
        print(e, file=sys.stderr)
    sys.exit(1)

print("Security, SSOT sync & hygiene guard: OK")
