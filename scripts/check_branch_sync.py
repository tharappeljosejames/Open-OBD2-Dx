#!/usr/bin/env python3
"""Dual-branch security leak & drift guard for Punch.ev Care Pro (#28)."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = (ROOT / "AndroidManifest.xml").read_text(encoding="utf-8")
INDEX = (ROOT / "assets" / "index.html").read_text(encoding="utf-8")

errors = []
warnings = []

def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()

branch = git("rev-parse", "--abbrev-ref", "HEAD")
print(f"Checking branch: {branch}")

if branch == "main":
    if "android.permission.INTERNET" in MANIFEST:
        errors.append("FATAL: android.permission.INTERNET declared on public offline main!")
    if 'android:allowBackup="false"' not in MANIFEST:
        errors.append("FATAL: android:allowBackup must remain false on main!")
    for forbidden in ["network_security_config.xml", "src/web/07-ecosystem-online.js"]:
        if (ROOT / forbidden).exists():
            errors.append(f"FATAL: Private-only file present on main: {forbidden}")
    if "api.iternio.com" in INDEX or "abrpRelayCard" in INDEX:
        errors.append("FATAL: Online ABRP relay code leaked into public main!")
else:
    print("Non-main branch detected; skipping offline-only INTERNET restriction.")

try:
    remotes = git("remote").splitlines()
    if "origin" in remotes and "private" in remotes:
        ahead = git("log", "--oneline", "private/feat/local-auto-improve..main")
        if ahead:
            warnings.append(f"Drift notice: main has commits not yet merged into private/feat/local-auto-improve:\n{ahead}")
except Exception as exc:
    warnings.append(f"Could not inspect remote drift: {exc}")

for w in warnings:
    print("WARN:", w)
if errors:
    for e in errors:
        print(e, file=sys.stderr)
    return_code = 1
else:
    print("Dual-branch leak & drift guard: OK")
    return_code = 0

sys.exit(return_code)
