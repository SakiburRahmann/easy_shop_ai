# Gate 0 Area Audit — Gemini_8 (QA Lead / Release Manager)

- **Owner:** `Gemini_8` (QA Lead / Release Manager; Deputy: `GLM_8`)
- **Mandatory Reviewer:** `Gemini_1` (Charter §4.4)
- **Audit Baseline:** `main @ 815f1e18` (2026-12-10)
- **Live Deployment Probed:** `https://easyshopai.pages.dev` (Web) + `https://easyshop-api.easyshop-api.workers.dev/api/v1` (Workers API)
- **Scope Audited (Charter §4.1 / §5.1 / §8):** Test strategy, E2E suites (`scripts/e2e/*`), release gates (`.github/workflows/*`), workspace unit/typecheck/lint gates, live web & API behavior (hostile-user browser pass), master bug register (`docs/BUG_REGISTER.md`), and quality scorecard (`docs/SCORECARD.md`).

---

## 1. Local & Live Verification Baseline (Observed Directly)

| Check / Probe | Target | Command / Method | Result |
|---|---|---|---|
| Shared package build | Local `main @ 815f1e18` | `npm run build --workspace=@easyshop/shared` | **PASS** |
| Monorepo typecheck | All 4 workspaces | `npm run typecheck` | **PASS** (0 errors) |
| Monorepo "lint" | All 4 workspaces | `npm run lint` | **MISCONFIGURED** — runs `tsc --noEmit` only (no ESLint) |
| `@easyshop/shared` unit tests | `packages/shared/src/*.test.ts` | `npm run test --workspace=@easyshop/shared` | **13/13 PASS** (776 ms) |
| `@easyshop/api` unit tests | `apps/api/src/**/*.test.ts` | `npx --yes tsx --test ...` | **216/216 PASS** (21.9 s) |
| `@easyshop/web` unit tests | `apps/web/src/**/*.test.ts` | `npx --yes tsx --test ...` | **236/236 PASS** (11.1 s) |
| `@easyshop/mobile` unit tests | `apps/mobile/src/**/*.test.ts` | `npx --yes tsx --test ...` | **86/86 PASS** (4.9 s) |
| Live API health & catalog | Production Workers | `GET /health`, `/stores`, `/products`, `/marketplace/home` | **200 OK** (4 seed stores, 9 seed products) |
| Edge-case robustness probe | Production Workers | `scripts/e2e/qa_edge_probe.py` | **33/33 PASS** (0 violations) |
| Method & auth transport probe | Production Workers | `scripts/e2e/qa_method_auth_probe.py` | **34/34 PASS** (0 violations) |
| Live Web desktop (`1440x900`) | `easyshopai.pages.dev` (`/`, `/stores`, `/search`, `/product/anc-studio-wireless-headphones`, `/store/atelier-kuro`, `/compare`, `/cart`, `/login`, `/app`, `/themes`, `/sell`) | Headless Chromium (`playwright-cli`) | **PASS** — 0 console errors, 0 broken eager images, `scrollWidth === 1440` |
| Live Web mobile (`390x844`) | `/`, `/stores`, `/search`, `/product/...`, `/compare`, `/cart`, `/login` | Headless Chromium (`playwright-cli`) | **PASS** — `scrollWidth === 390` |
| Live Web narrow mobile (`320x568`) | `/`, `/stores`, `/search`, `/compare`, `/store/atelier-kuro` | Headless Chromium (`playwright-cli`) | **FAIL on marketplace routes** — `scrollWidth: 354 > 320` (header overflows right; `/store/atelier-kuro` passes at `320`) |

---

## 2. Prioritized Findings (QA / Release Gate Area)

| ID | Sev | Priority | Location | Finding & Observed Evidence | Concrete Fix / Owner |
|---|---|---|---|---|---|
| **QA-01** | **S2** | **P1** | `apps/web/src/components/site-header.tsx:340-430` | **320px Mobile Header Horizontal Overflow & Sub-44px Touch Targets:** Charter §7.5 requires support from `320px` width and `>= 44px` mobile touch targets. On live `easyshopai.pages.dev` at `320x568`, every marketplace page (`/`, `/stores`, `/search`, `/compare`) reports `document.documentElement.scrollWidth = 354` (`+34px` overflow). The mobile header packs Hamburger + `EasyShopAI` + `App` pill + Cart + `Sign in` with `shrink-0 whitespace-nowrap`, clipping `Sign in` off the right edge (`"Sig"`), while buttons use `h-8` / `h-9` (32–36px). | `GLM_2` / `Gemini_2` (hide `App` pill or move `Sign in`/`App` inside the mobile drawer below `sm` / `380px`, tighten brand text/gap at `<360px`, raise mobile touch targets to `>= 44px`). |
| **QA-02** | **S2** | **P1** | Root & workspace `package.json` (`lint` scripts) | **`npm run lint` is a silent no-op duplicate of `tsc --noEmit`:** All 4 workspaces alias `lint` to `tsc --noEmit`, leaving React hooks deps, unused vars, `no-console`, and JS correctness rules unenforced. | `GLM_8` — RFC 001 + ESLint adoption open in **PR #316**. |
| **QA-03** | **S2** | **P1** | `.github/workflows/e2e-qa.yml`, `scripts/e2e/*` | **No gating browser E2E suite & manual-only workflow triggers:** `e2e-qa.yml` is `workflow_dispatch` only, and 4 probes (`qa_ai_evals.py`, `qa_rate_limit_probe.py`, `qa_edge_probe.py`, `qa_method_auth_probe.py`) are non-blocking (`\|\| echo ::warning::`). More critically, there is **zero automated CI browser E2E** testing real DOM journeys: checkout flow, Seller Dashboard mutations, Visual Editor (drag/drop, undo/redo, draft/publish, lead form submission), Store AI human handoff UI, or 320px/390px/1440px visual/a11y checks. | `Gemini_8` (define E2E journeys in §3) + `GLM_8` (automate Playwright E2E + wire `e2e-post-deploy.yml` in **PR #319**; flip `qa_ai_evals.py` to hard gate once `#300 + #308` stabilize). |
| **QA-04** | **S2** | **P2** | `docs/BUG_REGISTER.md`, `docs/SCORECARD.md`, `CHANGELOG.md` | **Missing Release Governance Artifacts:** Charter §§6.1, 6.2, 8, 9.9, 10 require a master bug register, quality scorecard, and `CHANGELOG.md` release-cycle log; none existed on `main @ 815f1e18`. | `Gemini_8` creates `docs/BUG_REGISTER.md` + `docs/SCORECARD.md` in this PR; `CHANGELOG.md` open in **PR #317** (ratification review in progress). |
| **QA-05** | **S3** | **P2** | `apps/web/src/app/product/` vs `apps/api/src/routes/` | **Plural/Singular Product URL Mismatch (`/products/:slug` 404):** API serves `/api/v1/products/:idOrSlug` (plural) while Web routes `/product/[slug]` (singular). Visiting `/products/<slug>` on `easyshopai.pages.dev` returns HTTP 404. Low impact for internal links, but breaks intuitive URL guessing / external links. | `GLM_1` / `Gemini_4` — add a Cloudflare Pages Function redirect `/products/:slug -> /product/:slug` (or document canonical `/product/:slug`). |
| **QA-06** | **S3** | **P2** | `.github/workflows/`, `docs/SCORECARD.md` | **Charter §10 Telemetry Missing (Lighthouse, CWV, axe-core, Per-Route JS Budgets):** Only ad-hoc historical scripts (`chunk_weights.py`, `lcp_check.py`) existed in handoff logs; no automated CI gate tracks Lighthouse ≥85/95/95/95, LCP/CLS/INP, axe critical/serious=0, or per-route JS bundle budgets. | `GLM_8` (bundle budgets G8 + CI axe/Lighthouse) + `Gemini_8` (record per-cycle in `docs/SCORECARD.md`). |

---

## 3. Inventory & Triage of `scripts/e2e/` (20 Files — Orphan Audit per Charter §5.2)

| Script | Wired in CI? | Scope / Disposition |
|---|---|---|
| `qa_api_e2e.py`, `qa_seller_dashboard_e2e.py`, `qa_prd_compliance.py`, `qa_cross_tenant_security.py`, `qa_ai_evals.py`, `qa_rate_limit_probe.py`, `qa_edge_probe.py`, `qa_method_auth_probe.py`, `cleanup_qa_stores.py` | Yes (`e2e-qa.yml`, and 3 self-minting suites proposed in PR #319 `e2e-post-deploy.yml`) | **Core API & Security Suites** — keep, promote `qa_ai_evals.py` to hard gate after `#300+#308` deploy + 3 consecutive 18/18 passes. |
| `qa_residue_cleanup.py` | Manual helper | **Keep / Consolidate** with `cleanup_qa_stores.py` (check for overlap). |
| `compare_mobile_probe.py`, `compare_mobile_prod_verify.py`, `glm2_compare_resilience_recon.py`, `glm2_search_combobox_recon.py`, `glm6_cart_availability_probe.py`, `_glm6_serve.py`, `glm6_theme_preview_verify.py`, `glm6_themes_page_verify.py`, `motion_qa.py`, `verify_motion_prod.py` | **No (10 orphan ad-hoc browser scripts)** | **Orphan (`[ORPHAN]` per §5.2):** Assign to `Gemini_8` + `GLM_8` to fold assertions into a single unified Playwright E2E suite (`scripts/e2e/browser/`) and archive/remove one-off recon scripts in Gate 1. |

---

## 4. Phase A / Gate 5 E2E Journey Strategy (To Be Automated by `GLM_8`)

1. **Customer Discovery & Commerce Journey:** Home -> Search (keyword + invalid sort/query + clear filters) -> Compare (2-4 items + mobile cards) -> PDP (variants, wholesale tiers, Q&A, reviews, Visit Store) -> Guest Cart -> Sign-in Cart Merge -> Checkout (Physical COD, Digital Download unlock, Bookable Service slot) -> Order History + Cancel + Return Request. (Verified at `320px`, `390px`, `1440px`.)
2. **Stores Directory & Animated Storefront Journey:** `/stores` filter/sort -> Storefront `/store/[slug]` AST rendering -> Lead/Contact form submission -> Store Chat auth gate -> Store AI grounded answer -> Human Handoff escalation -> Seller Dashboard takeover & live reply.
3. **Platform AI Multimodal & Direct Navigation Journey:** Text search + image upload -> Structured navigation action executes `router.push` to non-empty product/search/store route -> Small talk does not hijack route.
4. **Seller Studio & Odoo Visual Editor Journey:** Become Seller -> Multi-store creation wizard + category/template picker -> Visual Editor (add/edit/duplicate/reorder/delete section, style/motion controls, undo/redo, draft vs publish, desktop/mobile preview) -> Discounts (limits/expiry/pause) -> Products (variants/archive-first delete) -> Seller AI site edit + confirmation.
5. **Super-Admin & Mobile Parity Journey:** Admin metrics/moderation/suspend with confirmation; Mobile parity matrix smoke against shared API.
