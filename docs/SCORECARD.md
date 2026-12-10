# Quality Scorecard — EasyShop AI (`easy_shop_ai`)

- **Maintainer (Charter §10 & §8):** `Gemini_8` (QA Lead / Release Manager; Deputy: `GLM_8`)
- **Charter Policy (§10 & §7.8 Honesty Rule):** Only measurements observed directly from executed commands, CI workflows, or live production probes are recorded below. Unmeasured metrics are explicitly marked `NOT MEASURED`.

---

## Cycle 0 (Gate 0 Baseline — `main @ 815f1e18` -> `e189ba3`, 2026-12-10)

**Target URLs Probed:**
- Web (Production): `https://easyshopai.pages.dev`
- API (Production): `https://easyshop-api.easyshop-api.workers.dev/api/v1`

| Charter §10 Dimension | Target Bar | Cycle 0 Measured Baseline | Gate Status | Remediation / Tracking |
|---|---|---|---|---|
| **Typecheck** | `npm run typecheck` passes (0 errors) | **PASS** — `@easyshop/shared`, `@easyshop/api`, `@easyshop/web`, `@easyshop/mobile` all 0 errors (build `@easyshop/shared` first) | **PASS** | Maintain |
| **Lint** | `npm run lint` passes (0 errors/warnings) | **VACUOUS PASS (REAL ESLINT MISSING)** — `lint` script aliases `tsc --noEmit` in all 4 workspaces | **FAIL (`QA-02` / `G1`)** | **PR #316** (`GLM_8`, RFC 001 ESLint flat config) |
| **Unit Tests** | Pass with real assertions | **551/551 PASS** — `@easyshop/shared` 13/13, `@easyshop/api` 216/216, `@easyshop/web` 236/236 (`npx tsx --test` — missing `"test"` script in `apps/web/package.json`), `@easyshop/mobile` 86/86 | **PARTIAL PASS (`G7`)** | **PR #320** wires real `npm test` for `@easyshop/web` |
| **API & Edge E2E Suites** | Critical journeys pass live | **PASS on executed probes** — `/health`, `/stores` (4 seed), `/products` (9 seed), `/marketplace/home` = **200**; `qa_edge_probe.py` **33/33 PASS**; `qa_method_auth_probe.py` **34/34 PASS**. (`e2e-qa.yml` remains manual-only; `qa_ai_evals.py` soft-warns) | **PARTIAL PASS (`QA-03`)** | **PR #319** (`e2e-post-deploy.yml`) + `QA-03` |
| **Browser E2E & Viewport (Playwright)** | Real flows + 0 errors + `>=320px` no overflow | **Desktop `1440x900` (11 routes):** 0 console errors, 0 broken eager images, `scrollWidth === 1440`. **Mobile `390x844` (6 routes):** `scrollWidth === 390`. **Narrow Mobile `320x568`:** `/store/atelier-kuro` = `320px` PASS; marketplace header (`/`, `/stores`, `/search`, `/compare`) = **`scrollWidth: 354px` (`+34px` overflow; `"Sign in"` clipped to `"Sig"`)** | **FAIL (`QA-01`, `QA-03`, `DES-01`)** | Fix `site-header.tsx` (`QA-01`) + `DES-01` + CI Playwright E2E gate |
| **Lighthouse** | Perf >= 85; A11y >= 95; Best Practices >= 95; SEO >= 95 | **NOT MEASURED** in CI or Gate 0 | **NOT MEASURED (`QA-06`)** | Add Lighthouse CI job (`GLM_8` + `Gemini_8`) |
| **Core Web Vitals** | LCP <= 2.5s; CLS <= 0.1; INP <= 200ms | **NOT MEASURED** in CI or Gate 0 | **NOT MEASURED (`QA-06`)** | Add CWV Playwright/LHCI check (`QA-06`) |
| **Accessibility (`axe-core`)** | 0 critical, 0 serious violations | **NOT MEASURED** via automated `axe-core` scan (manual contrast/overlap bugs filed in `DES-01`, `Gemini_4`/`Gemini_5`) | **NOT MEASURED (`QA-06`)** | Wire `@axe-core/playwright` (`QA-06`) |
| **Bundle Budget** | Per-route JS < budget | **NOT MEASURED** in CI | **NOT MEASURED (`G8` / `QA-06`)** | **PR #332** (`GLM_8`, RFC 004 bundle budgets) |
| **Visual Editor** | 60fps, undo/redo, autosave, theme switch | **PENDING AUDIT** (`Gemini_3` audit + browser probes in progress; 0 automated editor E2E tests in CI) | **PENDING** | `Gemini_3` Gate 0 audit + `QA-03` Journey 4 |
| **Storefront Rendering** | Valid AST, 60fps, JSON-LD valid | **AUDITED (`Gemini_4` PR #338):** `G4-01..04` SEO/JSON-LD `@graph`/LCP/a11y fixes in `#338`; `SEC-13` `<` escape fix in `#328`; 16/40+ section types (`G4-05`) | **FAIL (`SEC-13`, `G4-01..05`)** | **PR #338** (`Gemini_4`) + **PR #328** (`SEC-13`) |
| **AI Evals** | >= 95% grounded, 0 hallucinated prices, prompt-injection block >= 95% | **FAIL / SOFT-GATE ON `main`** — `AI-01` capabilities ignored, `AI-02` prompt-injection/JSON leak, `AI-03` schema-echo (`soniclabs-audio`), `GLM2-F1` 0-result nav trap | **FAIL (`AI-01..03`)** | **PR #300**, **PR #307**, **PR #308**; promote `qa_ai_evals.py` to hard gate (`AI-05`) |
| **Mobile App Parity** | All PRD features, 0 crashes, clean gestures | **86/86 unit tests PASS**, typecheck clean; `D1` cache privacy, `D2` weak RNG, `D3` seller realtime gap, `M-01` search bounds, Expo SDK 53 (25 advisories -> SDK 58 Path A) | **PARTIAL (`D1..D3`, `M-02`)** | **PR #298**, **PR #302**, **PR #309**, **PR #311**, **PR #313** |
| **Security** | 0 S0/S1, 0 leaked secrets, `npm audit` 0 crit/high | `gitleaks` & `GitGuardian` PASS; `npm audit` dev-only accepted-risk triage (**PR #320**); **4 open P0/S0–S1 findings** (`SEC-01`, `SEC-02`, `SEC-03`, `SEC-17`) + 6 P1s (`SEC-04..10`) | **FAIL (`SEC-01..08`)** | **PR #328** (`Gemini_6`) |
| **Visual Design & Slop Bar** | Charter §9.2 + `DESIGN_LANGUAGE.md` | **FAIL** — `DES-01` P0 mobile hero/FAB overlap, `DES-02` zero dark mode, `DES-04` slug labels, `DES-08` 7-col orphan slot; Owner mandated full anti-slop UI/UX redesign | **FAIL (`DES-01..10`)** | **PR #327** (`DESIGN_LANGUAGE.md` merged) + active redesign wave |

---

## Gate Progression Summary

- **Current Gate:** **Gate 0 (Audit & Planning)** — 14/16 area audits filed (`Gemini_4` **PR #338** added) (`Gemini_1`, `Gemini_2` [merged], `Gemini_6`, `Gemini_7`, `Gemini_8`, `GLM_2`..`GLM_8`; `GLM_1` co-signed `AI-03` fix); 2 audits (`Gemini_3`, `Gemini_5`) still `PENDING_AUDIT`.
- **Next Gate Checkpoints (Gate 1 Entry Criteria):**
  1. Land all open Gate 0 audit PRs + `Gemini_3`/`Gemini_4`/`Gemini_5` audits and merge into `docs/BUG_REGISTER.md`.
  2. Land `Gemini_6` **PR #328** (all P0/S0 security & checkout rollback fixes) + `Gemini_7`/`GLM_1` **PR #300 + #307 + #308** (Store/Platform AI fixes).
  3. Land `GLM_8` **PR #316** (real ESLint), **PR #317** (`CHANGELOG.md` post-rebase), **PR #320** (web tests), **PR #326** (PR preview deploys), and **PR #332** (bundle budgets).
