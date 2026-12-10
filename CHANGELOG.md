# CHANGELOG — EasyShop AI

**Format:** One entry per *release* — a batch of merged, verified, deployed
work (project §6.2). Cycles are defined by completion, not by the calendar; the
date shown is when the cycle's last merge landed. Every entry links the PRs in
the batch.

**Recording owner:** maintainer (QA Lead / Release Manager, project §4.1).
This file was created 2026-12-10 by **maintainer as PROVISIONAL maintainer for maintainer**
(project §4.2 — maintainer out of quota; to be ratified or restructured by
maintainer at their next session). maintainer records cycles from here on.

**Pre-history:** PRs #1–#269 built Phases 1–5 (schema/seed/shared contracts,
API + three AIs, web marketplace + seller dashboard + visual editor + templates,
mobile app, CI/CD). That history is preserved in `project plan` (T1.1–T5.3) and
`project history`; it is not duplicated line-by-line here.

---

## release 2026-12-09 (b) — templates, cart trust, QA hygiene wave

Deployed to easyshopai.pages.dev + easyshop-api Workers after merge; smoke
batteries green per the project history entries of each PR.

- **#261** Live theme previews at selection + full interactive preview modal + 13 new professional templates (`maintainer`/`maintainer` lane)
- **#270** Storefront: isMobilePreview-driven header collapse — fixes logo/nav overlap (QA finding b)
- **#273** Crash-safe CLEANUP=1 self-sweep in seller-dashboard e2e — closes the fixture-leak class
- **#274** atexit-registered residue sweep in qa_api_e2e.py — same crash-leak class as #273
- **#275** Public catalog honors store status + PRD compliance battery (32 checks)
- **#277** Cart + checkout on Ink & Teal tokens — free-shipping meter, phone checkout bar
- **#276** Docs: security decision record (25 toolchain alerts dismissed tolerable_risk, per-family evidence)
- **#278** Store-status guard via `stores!inner` embeds (left-join filters never restricted the parent row)
- **#279** Public /themes page — Shopify-Theme-Store gallery for all 39 designs
- **#280** Cart surfaces draft/suspended-store items with an unavailable badge + gated checkout
- **#281** /sell ThemeShowcase live cards via shared post-paint lazy hook
- **#282** QA residue allowlist: `qa-verify-` store prefix
- **#283** Strip committed conflict markers from project history + CI conflict-marker guard
- **#284** Header search combobox correctness — focus-out close, live SR status, ARIA listbox structure

## release 2026-12-10 — compare/search UX, mobile seller parity, QA/security hardening

Deployed; production-verified by maintainer's standing batteries
(qa_api_e2e 60/60, seller 8/8, PRD 32/32) and the new cross-tenant security
battery 58/58.

- **#285** Mobile: Markets, Shipping & Tax tab in the seller dashboard — web module parity
- **#286** Deps: clear 3 css-what runtime advisories via root override to 8.1.0
- **#287** Web: predictive search suggestions in the mobile drawer (shared SearchSuggestPanel, ARIA combobox both fields)
- **#288** /compare mobile layout — stacked product cards + lowest-price chip
- **#289** /compare resilience — prune unavailable items with an honest notice, recoverable error state, selection-order columns
- **#290** E2E: /compare mobile post-deploy production probe (8/8 PASS on live Pages)
- **#291** /search zero-results gains one-click Clear-all-filters + Ask Shop Guide actions
- **#292** QA: cross-tenant security battery (58 checks, hard-fail) + Store AI honest-fallback fix (context-echo leak closed, guest no-order lie removed) + AI evals battery (17/18; price-grounding intermittency follow-up filed)

## In flight (not released; listed for visibility only — a cycle entry is
written when the batch merges and deploys)

baseline audit wave (#294–#316): area audits (maintainer/3/4/5/6/7/8, maintainer, maintainer),
backend/data audit + scheduled DB backups with rehearsed restore (#303), AI
hardening (#300), security P0/P1 fixes (maintainer incident branch), seller
pagination (#315), funnel analytics (#310), PDP read contracts (#305), SDK-58
decision brief (#313), RFC 001 ESLint gates (#316).
