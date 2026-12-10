#!/usr/bin/env python3
"""
Compare page mobile layout — local headless verification (maintainer).

Serves the static export in apps/web/out and verifies at 390x844 (phone) and
1366x900 (desktop):
  1. empty state renders at phone width
  2. 3-product compare at phone width: stacked cards visible, desktop table
     hidden, spec rows per card, exactly one "Lowest price" chip (same
     currency), no horizontal overflow, title links point at PDPs
  3. remove flow updates card count + header copy
  4. desktop width: table visible, mobile cards hidden
  5. single-product hint state at phone width
  6. zero functional console errors (favicon / RSC-prefetch harness noise ignored)

Read-only against the production API (no cart mutations — the probe never
clicks "Add to cart").
"""

import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[2] / "apps/web/out"
PORT = 8899
BASE = f"http://localhost:{PORT}"
PHONES = [p["id"] for p in [
    {"id": "22222222-2222-4222-8222-222222222201"},
    {"id": "22222222-2222-4222-8222-222222222102"},
    {"id": "22222222-2222-4222-8222-222222222101"},
]]
PASS, FAIL = 0, 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global PASS, FAIL
    tag = "PASS" if ok else "FAIL"
    if ok:
        PASS += 1
    else:
        FAIL += 1
    print(f"{tag}: {name}" + (f" — {detail}" if detail and not ok else ""))


def serve_out() -> socketserver.TCPServer:
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(OUT), **kw)

        def log_message(self, *a):  # silence request log
            pass

        def translate_path(self, path: str) -> str:
            # Cloudflare Pages serves /compare from compare.html; mirror that for
            # the local harness (static export writes .html siblings + RSC dirs).
            resolved = Path(super().translate_path(path))
            if resolved.is_dir() and (resolved / "index.html").exists():
                return str(resolved / "index.html")
            candidate = resolved.with_name(resolved.name + ".html")
            if candidate.exists():
                return str(candidate)
            return str(resolved)

    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def set_ids(page, ids: list[str]) -> None:
    page.evaluate(
        "ids => window.localStorage.setItem('esai_compare_v1', JSON.stringify(ids))", ids
    )


def main() -> int:
    srv = serve_out()
    errors: list[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        # 1. empty state at phone width
        page.goto(f"{BASE}/compare", wait_until="networkidle", timeout=30000)
        empty = page.get_by_text("No products selected to compare")
        check("empty state renders at 390px", empty.is_visible())

        # 2. three-product compare at phone width
        set_ids(page, PHONES)
        page.goto(f"{BASE}/compare", wait_until="networkidle", timeout=30000)
        page.wait_for_selector("article", timeout=15000)
        cards = page.locator("article")
        check("3 stacked cards at 390px", cards.count() == 3, f"got {cards.count()}")
        table = page.locator("table")
        check("desktop table hidden at 390px", table.count() > 0 and not table.first.is_visible())
        spec_rows = page.locator("article >> nth=0 >> css=dl > div")
        check("card 0 has >= 5 spec rows", spec_rows.count() >= 5, f"got {spec_rows.count()}")
        chips = page.locator("article", has_text="Lowest price")
        chip_count = page.get_by_text("Lowest price", exact=True).count()
        check("exactly 1 'Lowest price' chip (USD-only set)", chip_count == 1, f"got {chip_count}")
        overflow = page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        )
        check("no horizontal overflow at 390px", overflow <= 2, f"overflow {overflow}px")
        first_href = page.locator("article >> nth=0 >> css=a[href^='/product/']").first
        check("card title links to PDP", first_href.count() > 0)
        # compared products from /products/compare carry variants -> "Choose options"
        # link; slotless services -> "Choose slot"; only plain stock renders the
        # quick-add button. All three are the card's primary CTA.
        cta = page.locator("article >> nth=0 >> css=a[href^='/product/']", has_text="Choose")
        add_btn = page.locator("article >> nth=0 >> css=button", has_text="Add to cart")
        check(
            "card 0 primary CTA present (choose-options/add-to-cart)",
            cta.count() == 1 or add_btn.count() == 1,
            f"choose-links {cta.count()}, add-buttons {add_btn.count()}",
        )
        header_copy = page.get_by_text("Comparing 3 of up to 4 products")
        check("header copy 'Comparing 3 of up to 4 products'", header_copy.is_visible())

        # 3. remove flow
        page.locator("article >> nth=0 >> css=button", has_text="Remove").click()
        page.wait_for_timeout(600)
        check("remove drops to 2 cards", page.locator("article").count() == 2)
        check("header copy updates to 2", page.get_by_text("Comparing 2 of up to 4 products").is_visible())

        # 4. desktop width keeps the table
        page.set_viewport_size({"width": 1366, "height": 900})
        page.wait_for_timeout(400)
        check("table visible at 1366px", table.first.is_visible())
        check("mobile cards hidden at 1366px", page.locator("article").first.is_hidden())

        # 5. single-product hint state at phone width
        page.set_viewport_size({"width": 390, "height": 844})
        set_ids(page, [PHONES[0]])
        page.goto(f"{BASE}/compare", wait_until="networkidle", timeout=30000)
        check("single-product hint visible", page.get_by_text("1 product selected").first.is_visible())

        browser.close()
    srv.shutdown()

    ignored = ("favicon", "__next", "ERR_CONNECTION_REFUSED", "net::", "Failed to load resource")
    functional = [e for e in errors if not any(i in e for i in ignored)]
    check("0 functional console errors", len(functional) == 0, "; ".join(functional[:3]))

    print(f"\n{PASS} passed, {FAIL} failed")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
