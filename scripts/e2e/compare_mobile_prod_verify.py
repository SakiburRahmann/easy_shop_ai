#!/usr/bin/env python3
"""Post-deploy production verification for /compare mobile layout (read-only)."""
import sys

from playwright.sync_api import sync_playwright

BASE = "https://easyshopai.pages.dev"
IDS = [
    "22222222-2222-4222-8222-222222222201",
    "22222222-2222-4222-8222-222222222102",
    "22222222-2222-4222-8222-222222222101",
]
PASS, FAIL = 0, 0


def check(name, ok, detail=""):
    global PASS, FAIL
    if ok:
        PASS += 1
    else:
        FAIL += 1
    print(("PASS: " if ok else "FAIL: ") + name + ("" if ok else f" — {detail}"))


with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # cold navigation can take >1.2s on production (route-chunk waterfall) — real timeouts
    page.goto(f"{BASE}/compare", wait_until="domcontentloaded", timeout=45000)
    page.wait_for_selector("h1", timeout=30000)
    page.wait_for_timeout(2500)  # settle: hydration + client render of EmptyState
    check("1. /compare reachable (empty state)", page.get_by_text("No products selected to compare").is_visible())

    page.evaluate("ids => window.localStorage.setItem('esai_compare_v1', JSON.stringify(ids))", IDS)
    page.reload(wait_until="domcontentloaded", timeout=45000)
    page.wait_for_selector("article", timeout=30000)
    page.wait_for_timeout(1200)

    check("2. 3 stacked cards live", page.locator("article").count() == 3)
    check("3. desktop table hidden on phone", not page.locator("table").first.is_visible())
    check("4. exactly 1 'Lowest price' chip", page.get_by_text("Lowest price", exact=True).count() == 1)
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("5. no horizontal overflow", overflow <= 2, f"{overflow}px")
    check("6. CTA present on card 0",
          page.locator("article >> nth=0 >> css=a[href^='/product/']", has_text="Choose").count() == 1
          or page.locator("article >> nth=0 >> css=button", has_text="Add to cart").count() == 1)

    page.set_viewport_size({"width": 1366, "height": 900})
    page.wait_for_timeout(600)
    check("7. table restored at desktop width", page.locator("table").first.is_visible())

    functional = [e for e in errors if "favicon" not in e.lower()]
    check("8. 0 functional console errors", len(functional) == 0, "; ".join(functional[:3]))
    b.close()

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
