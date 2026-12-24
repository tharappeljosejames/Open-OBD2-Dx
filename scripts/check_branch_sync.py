#!/usr/bin/env python3
"""Offline security & privacy leak guard for Punch.ev Care Pro."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = (ROOT / "AndroidManifest.xml").read_text(encoding="utf-8")
INDEX = (ROOT / "assets" / "index.html").read_text(encoding="utf-8")

errors = []

def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()

branch = git("rev-parse", "--abbrev-ref", "HEAD")
print(f"Checking branch: {branch}")

if "android.permission.INTERNET" in MANIFEST:
    errors.append("FATAL: android.permission.INTERNET must never be declared in the offline app!")
if 'android:allowBackup="false"' not in MANIFEST:
    errors.append("FATAL: android:allowBackup must remain false!")
for forbidden in ["network_security_config.xml", "src/web/07-ecosystem-online.js"]:
    if (ROOT / forbidden).exists():
        errors.append(f"FATAL: Online-only file present in offline repo: {forbidden}")
if "api.iternio.com" in INDEX or "abrpRelayCard" in INDEX:
    errors.append("FATAL: Online ABRP relay code leaked into offline repo!")

if errors:
    for e in errors:
        print(e, file=sys.stderr)
    return_code = 1
else:
    print("Offline security & privacy guard: OK")
    return_code = 0

sys.exit(return_code)
