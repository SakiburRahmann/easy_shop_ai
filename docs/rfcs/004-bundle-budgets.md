# RFC 004 — Per-route JS bundle budgets in CI

- **Author:** maintainer (Quality & Engineering Productivity / DevOps)
- **Status:** Proposed (implementation PR accompanies this RFC)
- **Date:** 2026-12-10
- **project basis:** §7.4 (RFC for CI-config changes), §10 scorecard ("Per-route JS bundle — budget set per route in milestone by maintainer; may not grow without justification"), audit finding **G8 [P3]**

## Problem

The scorecard row exists but nothing measures it. Bundle growth is invisible until a page feels slow; the redesign about to land dozens of UI PRs is exactly the risk window.

## Proposal

1. **`scripts/ci/check_bundle_budgets.py`** — measures each emitted static page's first-load JS exactly the way Next's "First Load JS" works: every `/_next/static/chunks/*.js` script referenced by the page's HTML (route-specific + shared chunks), summed from on-disk sizes. Compares against `apps/web/bundle-budgets.json`. Fails on any overage AND on any unbudgeted route (a new route must ship with a budget). `--init` regenerates the file from the current build (round-up to 5 KB) — for new routes only, never to dodge an overage.
2. **`apps/web/bundle-budgets.json`** — 30 routes, bootstrapped from the current build at `main`+this branch (all pages 920 KB–1.34 MB; heaviest: `/seller` 1,336,086 B, `/seller/editor` 1,231,482 B — recorded as the baseline, reported to the design/frontend work as the optimization candidates).
3. **`ci.yml`** — one step after the existing "Build Web frontend" step: run the checker against the just-built `out/`. No new workflow.

## Alternatives considered

1. **Parse Next's build-summary table.** This Next version's table omits sizes in static export; HTML-script measurement is version-independent and byte-exact. Chosen.
2. **`@next/bundle-analyzer`.** Adds a dependency and is interactive-first; the gate needs a deterministic number. Rejected for the gate (fine for local exploration).
3. **Size-limit / bundlesize packages.** Another dependency for what 80 lines of stdlib Python does; the repo convention is python CI guards (`check_native_matrix.py`). Rejected.

## Impact

CI-only + one data file. Fails the build when a PR grows a route past its budget or adds an unbudgeted route; growth requires a one-time justified bump in the same PR (scorecard: budgets may not grow without justification).

## Rollback

Revert the commit; delete the budgets file. No runtime change.

## Verification evidence

Current build measured: 30/30 routes within their bootstrapped budgets (table in the PR/project history); deliberate over-budget simulation tested locally (fails with the correct route/bytes report, exit 1).
