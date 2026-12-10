#!/usr/bin/env python3
"""GLM_2 cycle 15 recon: verify /compare resilience defects on production
(reproduced 2026-12-10 pre-fix; keep for post-merge regression checks).

Hypotheses (from code read of apps/web/src/app/compare/client.tsx + API
GET /products/compare in apps/api/src/routes/marketplace.ts):
  The compare endpoint silently DROPS ids that do not resolve to an active
  product (deleted/archived product, draft-store product via stores!inner
  guard). Client consequences:
  A. Mixed selection (1 real + 1 stale id): API 200s with 1 product -> page
     shows the misleading "1 product selected ... Pick at least 1 more"
     empty state; NO notice that an item vanished; stale id stays in
     localStorage forever.
  B. All-stale selection: page says "No products selected to compare" while
     the user's saved selection still exists (never pruned).
  C. Error state is a dead-end: fetch failure renders ONLY the error banner
     (no Try again, no Clear selection).
  D. Mobile (<640px): table min-w-[640px] scrolls horizontally with NO
     sticky first column -> spec labels scroll out of view.
"""
import json
import urllib.request

from playwright.sync_api import sync_playwright

BASE = "https://easyshopai.pages.dev"
API = "https://easyshop-api.easyshop-api.workers.dev/api/v1"
BOGUS_A = "00000000-0000-4000-8000-000000000001"
BOGUS_B = "00000000-0000-4000-8000-000000000002"
KEY = "esai_compare_v1"
results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + ("  | " + detail if detail else ""))


def api_json(path):
    req = urllib.request.Request(API + path, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


# --- gather 2 real product ids from the live catalog ---
home = api_json("/marketplace/home")
prods = (home.get("data") or {}).get("trending") or home.get("trending") or []
if len(prods) < 2:
    listing = api_json("/products?limit=4")
    prods = listing.get("data") or listing.get("products") or []
real_ids = [p["id"] for p in prods[:2]]
check("gathered 2 real product ids", len(real_ids) == 2, str(real_ids))

# --- API-level proof of silent drop ---
try:
    cmp = api_json(f"/products/compare?ids={real_ids[0]},{BOGUS_A}")
    body = cmp.get("data") or cmp
    items = body.get("products") or []
    check(
        "API silently drops the bogus id (200, 1 product for 2 requested)",
        cmp.get("status", 200) == 200 and len(items) == 1,
        f"returned {len(items)} product(s)",
    )
except Exception as e:  # noqa: BLE001
    check("API silent-drop probe", False, f"error: {e}")

with sync_playwright() as p:
    b = p.chromium.launch()

    # --- A: mixed selection (real + stale) ---
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(BASE + "/search", wait_until="domcontentloaded")
    pg.evaluate(f"localStorage.setItem('{KEY}', JSON.stringify(['{real_ids[0]}', '{BOGUS_A}']))")
    pg.goto(BASE + "/compare", wait_until="networkidle")
    pg.wait_for_timeout(1200)
    body_text = pg.locator("main").inner_text()
    has_table = pg.locator("main table").count() > 0
    misleading = "1 product selected" in body_text
    has_notice = "no longer available" in body_text.lower()
    check(
        "A: mixed selection shows a real comparison (not the misleading 1-product state)",
        has_table and not misleading,
        f"table={has_table} misleading_1product_state={misleading}",
    )
    check("A: page explains the dropped item", has_notice, f"notice={has_notice}")
    stored = pg.evaluate(f"localStorage.getItem('{KEY}')")
    check(
        "A: stale id pruned from localStorage",
        BOGUS_A not in (stored or ""),
        f"stored={stored}",
    )
    pg.close()

    # --- B: all-stale selection ---
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    pg.goto(BASE + "/search", wait_until="domcontentloaded")
    pg.evaluate(f"localStorage.setItem('{KEY}', JSON.stringify(['{BOGUS_A}', '{BOGUS_B}']))")
    pg.goto(BASE + "/compare", wait_until="networkidle")
    pg.wait_for_timeout(1200)
    body_text = pg.locator("main").inner_text()
    says_none = "No products selected to compare" in body_text
    stored = pg.evaluate(f"localStorage.getItem('{KEY}')")
    check(
        "B: all-stale selection is acknowledged (not 'No products selected')",
        not says_none,
        f"says_none={says_none}",
    )
    check("B: stale ids cleaned up", stored == "[]" or stored is None, f"stored={stored}")
    pg.close()

    # --- C: error-state dead-end (network intercepted) ---
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    pg.route("**/api/v1/products/compare*", lambda route: route.abort())
    pg.goto(BASE + "/search", wait_until="domcontentloaded")
    pg.evaluate(f"localStorage.setItem('{KEY}', JSON.stringify({json.dumps(real_ids)}))")
    pg.goto(BASE + "/compare", wait_until="networkidle")
    pg.wait_for_timeout(1200)
    main_html = pg.locator("main").inner_html()
    btns = pg.locator("main button").all_inner_texts()
    links = pg.locator("main a").all_inner_texts()
    has_retry = any("try again" in t.lower() for t in btns + links)
    has_clear = any("clear" in t.lower() for t in btns + links)
    has_error_banner = "unavailable" in main_html.lower() or "error" in main_html.lower()
    check("C: error state renders", has_error_banner)
    check(
        "C: error state offers Try again / Clear selection (no dead-end)",
        has_retry and has_clear,
        f"buttons={btns} links={links}",
    )
    pg.close()

    # --- D: mobile sticky label column ---
    pg = b.new_page(viewport={"width": 375, "height": 812})
    pg.goto(BASE + "/search", wait_until="domcontentloaded")
    pg.evaluate(f"localStorage.setItem('{KEY}', JSON.stringify({json.dumps(real_ids)}))")
    pg.goto(BASE + "/compare", wait_until="networkidle")
    pg.wait_for_timeout(1500)
    has_table = pg.locator("main table").count() > 0
    if has_table:
        sticky = pg.evaluate(
            """() => {
          const th = document.querySelector('main table tbody th');
          if (!th) return null;
          return getComputedStyle(th).position;
        }"""
        )
        # scroll the wrapper right and see whether the label column stays visible
        wrapper = pg.locator("main table").locator("xpath=ancestor::div[contains(@class,'overflow-x-auto')]").first
        box = wrapper.bounding_box()
        label_visible_after_scroll = None
        if box:
            pg.evaluate(
                """() => {
              const el = document.querySelector('main table');
              const scroller = el.closest('.overflow-x-auto');
              if (scroller) scroller.scrollLeft = scroller.scrollWidth;
            }"""
            )
            pg.wait_for_timeout(300)
            label_visible_after_scroll = pg.evaluate(
                """() => {
              const th = document.querySelector('main table tbody th');
              if (!th) return null;
              const r = th.getBoundingClientRect();
              const scroller = document.querySelector('main table').closest('.overflow-x-auto');
              const s = scroller.getBoundingClientRect();
              return r.left >= s.left && r.left < s.right;
            }"""
            )
        check(
            "D: row-label column is sticky while the table scrolls on mobile",
            sticky == "sticky" and label_visible_after_scroll is True,
            f"th position={sticky}, label visible after full scroll={label_visible_after_scroll}",
        )
    else:
        check("D: compare table renders on mobile", False, "no table found")
    pg.close()

    check("0 console errors during recon", len(errors) == 0, "; ".join(errors[:3]))

b.close()

fails = [r for r in results if not r[1]]
print(f"\n== RECON SUMMARY: {len(results) - len(fails)}/{len(results)} checks behaved as expected; {len(fails)} defect(s) reproduced ==")
for name, _, detail in fails:
    print(f"  DEFECT: {name} | {detail}")
