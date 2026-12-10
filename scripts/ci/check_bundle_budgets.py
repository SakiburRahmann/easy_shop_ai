#!/usr/bin/env python3
"""Per-route JS bundle budget gate (RFC 004; scorecard section 10:
"Per-route JS bundle — budget set per route by maintainer; may not grow
without justification").

Measures each emitted static page's first-load JS the way Next's
"First Load JS" does: every <script src="/_next/static/chunks/*.js">
referenced by the page's HTML (route-specific + shared chunks), summed
from the on-disk file sizes. Compares against apps/web/bundle-budgets.json
and FAILS (exit 1) on any route over budget; routes missing a budget entry
are reported and also fail (a new route must ship with a budget).

Usage: python3 scripts/ci/check_bundle_budgets.py [--out apps/web/out]
"""
import json, pathlib, re, sys, argparse

SCRIPT_RE = re.compile(r'src="(/_next/static/chunks/[^"]+\.js)"')

def measure(out_dir: pathlib.Path):
    routes = {}
    html_files = sorted(out_dir.rglob("*.html"))
    if not html_files:
        sys.exit(f"FATAL: no HTML files under {out_dir} — build the web app first")
    for html in html_files:
        rel = "/" + html.relative_to(out_dir).with_suffix("").as_posix()
        if rel.endswith("/index"):
            rel = rel[: -len("/index")]
        if rel == "":
            rel = "/"
        srcs = SCRIPT_RE.findall(html.read_text(encoding="utf-8", errors="replace"))
        total = 0
        for src in srcs:
            p = out_dir / src.lstrip("/")
            if not p.exists():
                sys.exit(f"FATAL: chunk referenced but missing: {src}")
            total += p.stat().st_size
        routes[rel] = total
    return routes

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="apps/web/out")
    ap.add_argument("--budgets", default="apps/web/bundle-budgets.json")
    ap.add_argument("--init", action="store_true",
                    help="write the budgets file from the CURRENT build (rounded up to the "
                         "next 5 KB) — use once per new route, never to dodge an overage")
    args = ap.parse_args()

    out_dir = pathlib.Path(args.out)
    budgets_path = pathlib.Path(args.budgets)
    routes = measure(out_dir)

    if args.init:
        budgets = {}
        for route, actual in sorted(routes.items()):
            # 1% headroom over the measured size, rounded up to the next 5 KB:
            # builds are not byte-deterministic (chunk-hash jitter ~0.02% was
            # observed CI-vs-local on the very first run), and a real bundle
            # regression dwarfs that. Never shrink this formula below observed
            # jitter; growth beyond it still fails.
            budgets[route] = int(((actual * 1.01) + 4999) // 5000) * 5000
        budgets_path.write_text(json.dumps(budgets, indent=2, sort_keys=True) + "\n")
        print(f"wrote {budgets_path} from the current build ({len(budgets)} routes)")
        return

    budgets = json.loads(budgets_path.read_text())
    routes = measure(out_dir)

    print(f"{'route':<40} {'bytes':>10} {'budget':>10}  status")
    failures = []
    for route in sorted(routes):
        actual = routes[route]
        budget = budgets.get(route)
        if budget is None:
            print(f"{route:<40} {actual:>10} {'—':>10}  NO BUDGET SET")
            failures.append((route, actual, None))
            continue
        status = "OK" if actual <= budget else "OVER"
        if status == "OVER":
            failures.append((route, actual, budget))
        print(f"{route:<40} {actual:>10} {budget:>10}  {status}")

    if failures:
        print(f"\nFAIL: {len(failures)} route(s) over budget or missing a budget:")
        for route, actual, budget in failures:
            if budget is None:
                print(f"  {route}: {actual} bytes — add an entry to {budgets_path}")
            else:
                print(f"  {route}: {actual} > {budget} bytes (+{actual - budget})")
        print("Budgets may not grow without justification (project 6.4). "
              "If a growth is genuinely required, record why in the PR and raise the number ONCE in the same PR.")
        sys.exit(1)
    print(f"\nAll {len(routes)} routes within budget.")

if __name__ == "__main__":
    main()
