#!/usr/bin/env python3
"""Cycle 14 recon: verify suspected search-combobox defects on production.

Checks (against easyshopai.pages.dev):
  A. Suggest popover: keyboard focus leaving the search box leaves the popover
     open (no focusout close) -> dangling open popover.
  B. aria-live/status region present anywhere in header search? (SR feedback)
  C. role="listbox" containing non-option elements (footer link, group labels).
  D. Stale active-descendant: arrow to option 1, then edit the query -- during
     the debounce window aria-activedescendant still points at the old option
     (Enter would navigate to the OLD target).
"""
from playwright.sync_api import sync_playwright
import sys

BASE = "https://easyshopai.pages.dev"
results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + ("  | " + detail if detail else ""))


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(BASE + "/", wait_until="networkidle")
    pg.wait_for_selector("header", timeout=15000)

    inp = pg.locator('header input[type="search"][role="combobox"]')
    check("header combobox input exists", inp.count() == 1)

    # Open the popover with a real query (catalog has 'headphones')
    inp.click()
    inp.type("head", delay=60)
    pg.wait_for_selector('[role="listbox"]', timeout=8000)
    pg.wait_for_selector('[role="option"]', timeout=8000)
    opts = pg.locator('[role="option"]')
    check("suggestions render", opts.count() >= 1, f"{opts.count()} options")

    # --- B: live/status region ---
    n_status = pg.locator('header [aria-live="polite"], header [role="status"]').count()
    check(
        "B: SR status region announces suggestions",
        n_status >= 1,
        f"{n_status} aria-live/status nodes in header",
    )

    # --- C: non-option elements inside listbox ---
    lb = pg.locator('[role="listbox"]')
    inside_non_option = lb.evaluate(
        """(lb) => {
        // content INSIDE options/groups is their label; a conforming listbox
        // holds options, groups, and group labels only
        const bad = [];
        const inSubtree = (el) => {
          for (let a = el; a && a !== lb; a = a.parentElement) {
            const r = a.getAttribute && a.getAttribute('role');
            if (r === 'option' || r === 'group') return true;
          }
          return false;
        };
        for (const el of lb.querySelectorAll('*')) {
          if (inSubtree(el)) continue;
          const role = el.getAttribute('role');
          if (role === 'option' || role === 'group') continue;
          if (el.tagName === 'P' && el.id) continue; // group label
          bad.push(el.tagName);
        }
        return bad;
    }"""
    )
    check(
        'C: listbox contains only options (+group wrappers)',
        len(inside_non_option) == 0,
        f"{len(inside_non_option)} non-option elements inside role=listbox",
    )

    # --- D: stale activedescendant after query edit (debounce window) ---
    first_id = opts.first.get_attribute("id")
    inp.press("ArrowDown")  # select option 1
    pg.wait_for_timeout(120)
    ad_before = inp.get_attribute("aria-activedescendant")
    check("D-setup: arrow key sets activedescendant", ad_before == first_id,
          f"{ad_before}")
    inp.type("x", delay=10)  # edit query mid-debounce (210ms + RTT)
    pg.wait_for_timeout(80)  # well inside the debounce window
    ad_after = inp.get_attribute("aria-activedescendant")
    check(
        "D: activedescendant cleared immediately on query edit",
        not ad_after,
        f"still {ad_after!r} 80ms after edit (Enter would go to old target)",
    )
    # clean up: escape and wait for new results to avoid cross-contamination
    inp.press("Escape")

    # --- A: focus-out leaves popover open ---
    inp.click()
    inp.type("", delay=10)
    # retype if needed to reopen
    if pg.locator('[role="listbox"]').count() == 0:
        pg.wait_for_timeout(300)
        inp.fill("")
        inp.type("head", delay=40)
        pg.wait_for_selector('[role="listbox"]', timeout=8000)
    # Tab out of the search container: input -> clear btn -> option links...
    for _ in range(6):
        pg.keyboard.press("Tab")
        pg.wait_for_timeout(400)  # > popover exit animation (160ms)
        focused = pg.evaluate("document.activeElement && document.activeElement.tagName")
        in_box = pg.evaluate(
            """() => {
            const el = document.activeElement;
            const box = document.querySelector('header form')?.parentElement;
            return box ? box.contains(el) : false;
        }"""
        )
        if not in_box:
            break
    lb_open = pg.locator('[role="listbox"]').count() > 0
    check(
        "A: popover closes when keyboard focus leaves the combobox",
        not lb_open,
        f"popover still open with focus outside ({focused})",
    )

    print()
    print("console errors:", len(errors))
    for e in errors[:5]:
        print("  ", e[:160])
    b.close()

fails = [r for r in results if not r[1]]
print(f"\nrecon: {len(results) - len(fails)}/{len(results)} checks confirm quality; "
      f"{len(fails)} real defects found")
sys.exit(0)
