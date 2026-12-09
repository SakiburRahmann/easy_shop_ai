"""GLM_6 — theme-lane local verification harness (port 2).

Targets the merged preview system: #248 (GLM_5) full-screen StorefrontRenderer
modal + #260 (GLM_8) live TemplatePreviewCard miniatures, plus GLM_6's 39-template
variety wave. Serves the static export from apps/web/out with Pages-like semantics
(.html mapping), then drives Playwright through:
  1. /seller?demo=1 -> Create Store wizard -> step 3: asserts LIVE preview cards
     (link[data-template-preview-fonts] marker), 3 templates for the category
  2. opens the card "Preview" modal -> asserts preview stage + viewport toggles
  3. toggles Mobile viewport
  4. editor /seller/editor?demo=1 -> Templates gallery: asserts "39 Designs",
     live card marker, opens Preview modal
Screenshots at each stage. Exits non-zero on any failure.
"""

import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "apps/web/out"
PORT = 4183
SHOTS = Path("/tmp/theme_verify")
SHOTS.mkdir(exist_ok=True)


class PagesLikeHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(OUT), **kwargs)

    def translate_path(self, path: str) -> str:
        path = path.split("?", 1)[0].split("#", 1)[0]
        if path.endswith("/"):
            path = path.rstrip("/") or "/"
        resolved = Path(super().translate_path(path))
        candidates = []
        if path == "/":
            candidates.append(resolved / "index.html")
        else:
            candidates.append(resolved.with_suffix(".html"))
            candidates.append(resolved / "index.html")
            candidates.append(Path(str(resolved) + ".html"))
        candidates.append(resolved)
        for c in candidates:
            if c.exists() and c.is_file():
                return str(c)
        return str(resolved)

    def log_message(self, fmt, *args):  # quiet
        pass


def main() -> int:
    if not OUT.exists():
        print(f"FAIL: static export missing at {OUT}", file=sys.stderr)
        return 2

    class ReusableServer(socketserver.TCPServer):
        allow_reuse_address = True

    with ReusableServer(("127.0.0.1", PORT), PagesLikeHandler) as httpd:
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        print(f"serving {OUT} on http://127.0.0.1:{PORT}")

        from playwright.sync_api import sync_playwright

        failures = []
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 950})
            page = ctx.new_page()
            console_errors = []
            page.on(
                "console",
                lambda m: console_errors.append(m.text) if m.type == "error" else None,
            )

            # ---------- 1. wizard step 3 ----------
            page.goto(f"http://127.0.0.1:{PORT}/seller?demo=1", wait_until="networkidle")
            page.screenshot(path=str(SHOTS / "01_seller.png"))
            wizard_btn = page.get_by_role("button", name=re.compile("create (first )?store", re.I)).first
            wizard_btn.click()
            page.wait_for_timeout(400)
            # fill store name
            name_input = page.get_by_placeholder(re.compile(r"e\.g\.", re.I))
            if name_input.count() == 0:
                name_input = page.locator("input").first
            name_input.fill("Kyoto Ceramic Atelier")
            page.screenshot(path=str(SHOTS / "02_wizard_step1.png"))
            nxt = page.get_by_role("button", name=re.compile("continue", re.I)).first
            nxt.click()
            page.wait_for_timeout(300)
            # step 2 -> continue to step 3
            nxt = page.get_by_role("button", name=re.compile("continue", re.I)).first
            nxt.click()
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SHOTS / "03_wizard_step3.png"), full_page=False)
            html = page.content()
            checks = {
                "live card fonts loaded": page.locator("link[data-template-preview-fonts]").count() > 0,
                "preview button": page.get_by_role("button", name=re.compile("^preview$", re.I)).count() > 0,
                "third variety template": any(
                    t in html
                    for t in ("Maison Noir", "Clinical Skin Lab", "Terra & Kiln", "Night Market Provisions")
                ),
            }
            for k, ok in checks.items():
                if not ok:
                    failures.append(f"wizard: {k}")

            # ---------- 2. full preview modal ----------
            page.get_by_role("button", name=re.compile("^preview$", re.I)).first.click()
            page.wait_for_timeout(3500)
            page.screenshot(path=str(SHOTS / "04_preview_modal_desktop.png"))
            modal_html = page.content()
            if "template-preview-title" not in modal_html:
                failures.append("modal: preview dialog missing")
            mobile_btn = page.get_by_role("button", name=re.compile("mobile preview", re.I)).first
            mobile_btn.click()
            page.wait_for_timeout(900)
            page.screenshot(path=str(SHOTS / "05_preview_modal_mobile.png"))
            close = page.get_by_role("button", name=re.compile("close preview", re.I)).first
            close.click()
            page.wait_for_timeout(300)

            # ---------- 3. editor template gallery ----------
            page.goto(f"http://127.0.0.1:{PORT}/seller/editor?demo=1", wait_until="networkidle")
            page.wait_for_timeout(1500)
            page.screenshot(path=str(SHOTS / "06_editor.png"))
            gal_btn = page.get_by_role("button", name=re.compile("templates", re.I)).first
            gal_btn.click()
            page.wait_for_timeout(1200)
            page.screenshot(path=str(SHOTS / "07_gallery.png"))
            ghtml = page.content()
            if "39 Designs" not in ghtml:
                failures.append("gallery: 39 Designs count missing")
            if page.locator("link[data-template-preview-fonts]").count() == 0:
                failures.append("gallery: live card marker missing")
            prev = page.get_by_role("button", name=re.compile("^preview$", re.I)).first
            prev.click()
            page.wait_for_timeout(3500)
            page.screenshot(path=str(SHOTS / "08_gallery_preview.png"))
            if "template-preview-title" not in page.content():
                failures.append("gallery preview: modal did not open")
            browser.close()

        httpd.shutdown()

    real_errors = [e for e in console_errors if "favicon" not in e.lower()][:5]
    print(json.dumps({"failures": failures, "console_errors": real_errors}, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
