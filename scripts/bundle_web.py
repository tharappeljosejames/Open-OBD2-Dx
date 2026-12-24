#!/usr/bin/env python3
"""Deterministic single-file bundler for Punch.ev Care Pro (v5.4.0+).

Reads modular source files from src/web/ and injects them between explicit
marker comments inside assets/index.html so:
  - Developers edit clean, focused modules in src/web/*.css and src/web/*.js
  - assets/index.html stays 100% standalone, offline-ready, and CI-compatible.
"""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "src" / "web"
INDEX_HTML = ROOT / "assets" / "index.html"

CSS_START = "/* BEGIN V54_CSS_BUNDLE */"
CSS_END = "/* END V54_CSS_BUNDLE */"
JS_START = "/* BEGIN V54_JS_BUNDLE */"
JS_END = "/* END V54_JS_BUNDLE */"


def replace_block(src: str, start: str, end: str, body: str, before_token: str) -> str:
    block = f"{start}\n{body.rstrip()}\n{end}"
    pat = re.compile(re.escape(start) + r".*?" + re.escape(end), re.S)
    if pat.search(src):
        return pat.sub(lambda _: block, src, count=1)
    idx = src.rfind(before_token)
    if idx < 0:
        raise RuntimeError(f"Could not locate anchor {before_token!r} in {INDEX_HTML}")
    return src[:idx] + block + "\n" + src[idx:]


def main() -> int:
    if not WEB_DIR.is_dir():
        print(f"No {WEB_DIR} directory found; skipping web bundle.")
        return 0
    html = INDEX_HTML.read_text(encoding="utf-8")

    css_files = sorted(WEB_DIR.glob("*.css"))
    css_parts = [f"/* --- {p.name} --- */\n{p.read_text(encoding='utf-8').strip()}" for p in css_files]
    css_body = "\n\n".join(css_parts)

    js_files = sorted(WEB_DIR.glob("*.js"))
    js_parts = [f"// --- {p.name} ---\n{p.read_text(encoding='utf-8').strip()}" for p in js_files]
    js_body = "\n\n".join(js_parts)

    html = replace_block(html, CSS_START, CSS_END, css_body, "</style>")
    html = replace_block(html, JS_START, JS_END, js_body, "function init() {")

    INDEX_HTML.write_text(html, encoding="utf-8")
    print(f"Bundled {len(css_files)} CSS + {len(js_files)} JS module(s) -> {INDEX_HTML.relative_to(ROOT)} ({len(html):,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
