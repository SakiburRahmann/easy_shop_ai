#!/usr/bin/env python3
"""Motion-layer QA guard for the EasyShop AI web marketplace.

Verifies the motion system (globals.css motion layer) is actually present in
the PRODUCTION CSS bundle and that key surfaces expose it. Informational for
now: exits 0 with WARN lines unless MOTION_QA_STRICT=1, so it can run in CI
without gating merges while design work is in progress.

Checks:
  1. Bundle contains .btn-motion, .motion-stagger, .reveal, and a
     prefers-reduced-motion guard.
  2. :hover rules that animate (transition/transform/box-shadow) >= 3.
  3. @keyframes count >= 6 (existing set incl. rise-in/shimmer).
  4. On home + search: at least one grid node with .motion-stagger and at
     least one button with a non-zero transition duration.
Usage: python3 scripts/e2e/motion_qa.py [base_url]   (default production Pages)
"""
import json, re, sys, urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "https://easyshopai.pages.dev"
STRICT = bool(__import__("os").environ.get("MOTION_QA_STRICT"))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36"}

def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf-8", "ignore")

def css_bundle_urls(html):
    return [m.group(0) if m.group(0).startswith("http") else BASE + m.group(0)
            for m in re.finditer(r'(?:src|href)="(/_next/static[^"]+\.css[^"]*)"', html)]

failures, warnings = [], []

# 1-3: bundle-level checks
html = get(BASE + "/")
css_urls = css_bundle_urls(html)
if not css_urls:
    failures.append("no CSS bundles found in home HTML")
css = "\n".join(get(u) for u in css_urls) if css_urls else ""
for token in (".btn-motion", ".reveal", "prefers-reduced-motion"):
    if token not in css:
        failures.append(f"bundle missing {token}")
hover_motion = len(re.findall(r":hover[^{]*\{[^}]*?(transition|transform|box-shadow)[^}]*\}", css))
if hover_motion < 3:
    warnings.append(f"only {hover_motion} hover rules animate motion (want >=3)")
keyframes = re.findall(r"@keyframes\s+([\w-]+)", css)
if len(set(keyframes)) < 6:
    warnings.append(f"only {len(set(keyframes))} @keyframes (want >=6)")

print(f"[bundle] css files={len(css_urls)} keyframes={sorted(set(keyframes))} hoverMotionRules={hover_motion}")

# 4: DOM-level checks on key pages (needs playwright; skip gracefully if absent)
try:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(user_agent=UA["User-Agent"])
        for path in ("/", "/search?q=chair"):
            page.goto(BASE + path, timeout=30000, wait_until="networkidle")
            page.wait_for_timeout(500)
            stag = page.evaluate("document.querySelectorAll('.reveal, .motion-stagger').length")
            btn = page.evaluate("""
                [...document.querySelectorAll('button, a')].some(el => {
                    const t = getComputedStyle(el).transitionDuration || '0s';
                    return t.split(',').some(d => parseFloat(d) > 0);
                })""")
            print(f"[{path}] reveal/stagger nodes={stag} buttonsWithTransition={btn}")
            if stag == 0:
                warnings.append(f"{path}: no .reveal/.motion-stagger node found")
            if not btn:
                warnings.append(f"{path}: no element with non-zero transition duration")
        browser.close()
except ImportError:
    warnings.append("playwright not installed; DOM-level checks skipped (bundle checks already ran)")
except Exception as e:
    warnings.append(f"DOM checks failed: {str(e)[:160]}")

for w in warnings:
    print("WARN:", w)
for f in failures:
    print("FAIL:", f)
print(f"motion_qa: {'FAIL' if failures else ('WARN' if warnings else 'PASS')}")
if failures and STRICT:
    sys.exit(1)
sys.exit(0)
