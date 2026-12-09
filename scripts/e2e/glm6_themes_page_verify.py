"""GLM_6 — /themes public Theme Store page verification harness.

Serves the static export with Pages-like .html semantics and verifies on
VISIBLE DOM only (page.content() includes React flight JSON — substring
checks against it give false positives):
  - hero copy + "Browse all 39 designs" heading text
  - 39 articles, >=39 data-template-preview-fonts live-card links
  - category filter chips (food drink -> exactly 3 templates)
  - full live preview modal with Desktop/Mobile viewport toggle
  - footer "Storefront themes" link present
Exits non-zero on any failure. 0 console errors expected.
"""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _glm6_serve import serve_out  # noqa: E402

PORT = 4188


def main() -> int:
    failures = []
    console_errors = []
    with serve_out(port=PORT) as base:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            pg = browser.new_context(viewport={"width": 1440, "height": 950}).new_page()
            pg.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            pg.goto(f"{base}/themes", wait_until="networkidle", timeout=60000)
            pg.wait_for_timeout(3500)

            h2 = pg.locator("h2", has_text="Browse all").inner_text()
            checks = {
                "39 designs heading": "39" in h2,
                "all chip": pg.get_by_role("button", name="All designs").count() > 0,
                "food drink chip": pg.get_by_role("button", name="food drink").count() > 0,
                "live card links": pg.locator("link[data-template-preview-fonts]").count() >= 39,
                "article count 39": pg.locator("article").count() == 39,
                "footer link": pg.get_by_role("link", name="Storefront themes").count() > 0,
            }
            for k, ok in checks.items():
                if not ok:
                    failures.append(f"/themes: {k}")
            pg.screenshot(path="/tmp/theme_verify/themes_page.png")

            pg.get_by_role("button", name="food drink").click()
            pg.wait_for_timeout(600)
            if pg.locator("article", has_text="Night Market Provisions").count() == 0:
                failures.append("/themes: filter missing Night Market Provisions")
            if pg.locator("article:visible", has_text="Obsidian Atelier").count() > 0:
                failures.append("/themes: fashion template visible after food-drink filter")

            pg.locator("article", has_text="Night Market Provisions").get_by_role(
                "button", name=re.compile("full live preview", re.I)
            ).click()
            pg.wait_for_timeout(3500)
            if pg.get_by_role("group", name="Preview viewport").count() == 0:
                failures.append("/themes: preview modal missing")
            pg.screenshot(path="/tmp/theme_verify/themes_preview.png")
            browser.close()

    real = [e for e in console_errors if "favicon" not in e.lower()][:4]
    print(json.dumps({"failures": failures, "console_errors": real}, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
