# EasyShop AI — Full Repository Inventory

- **Maintained by:** `Gemini_1` (Principal Engineer) & `GLM_8` (Quality & DevOps) per `TEAM_CHARTER.md` §5.2 & §6.1
- **Baseline commit:** `815f1e1` (`main`)
- **Rule:** Every top-level file/directory, workspace, workflow, script, migration, environment variable, and third-party integration must have an explicit Charter Role Card owner and audit status. Items marked `[ORPHAN]` were unowned or misplaced and are assigned below.

---

## 1. Top-Level Files & Directories

| Path | Purpose | Owner (Role Card) | Audit Status |
|---|---|---|---|
| `TEAM_CHARTER.md` | Single source of truth for team operating model, Role Cards, gates, and standards | `Gemini_1` | Audited (added in Gate 0 PR) |
| `README.md` | Monorepo overview, local setup, deployment summary | `Gemini_1` | Audited (needs minor refresh in Gate 1) |
| `DESIGN_DOC.md` | System architecture, DB schema, API contracts, AST & AI specs | `Gemini_1` | Audited (stale: 28 vs 30 tables, missing Pages Functions/DO — ARCH-07) |
| `DESIGN.md` | Design system direction and surface guidelines | `Gemini_2` | Auditing in `Gemini_2` Gate 0 |
| `SECURITY.md` | Security architecture, secret handling, incident/key status | `Gemini_6` | Audited by `Gemini_6` |
| `TASK_BOARD.md` | Dependency-ordered work items across Phase A & Phase B | `Gemini_1` | Audited & actively maintained |
| `HANDOFF_LOG.md` | Chronological multi-agent session & verification record | `Gemini_1` (format/health), all agents | Active |
| `package.json` / `package-lock.json` | npm workspaces root scripts + `overrides` pinning Expo SDK 53 & `css-what` | `GLM_8` / `Gemini_1` | Audited (`typecheck`, `test`, `lint` pass) |
| `tsconfig.base.json` | Shared strict TypeScript compiler options | `GLM_8` | Audited |
| `.env.example` | Documented environment variables template | `Gemini_1` / `GLM_8` | Audited (drift flagged in ARCH-07) |
| `.gitignore` | Git ignore patterns (incl. build/env/key artifacts) | `GLM_8` | Audited |
| `.gitleaks.toml` / `.gitleaks/` | Secret scanning rules & baseline config | `GLM_8` / `Gemini_6` | Audited (active in CI) |
| `.gitguardian.yml` | GitGuardian secret scan configuration | `GLM_8` / `Gemini_6` | Audited (active in CI) |
| `.github/dependabot.yml` | Dependabot config moved to `.github/` (PR #483, main@b8f91739) | Resolved 2026-12-21 by `GLM_3` merge-queue duty | **FIXED (ARCH-01 closed; first Dependabot run fired post-merge)** |

---

## 2. Workspaces (`packages/*` and `apps/*`)

| Workspace / Subtree | Purpose | Owner (Role Card) | Notes / Audit Status |
|---|---|---|---|
| `packages/shared` (`@easyshop/shared`) | Taxonomy (13 categories), `PageBuilderAST` + sanitizer, AI Zod schemas, pricing engine, shared types | `Gemini_1` | Audited (13/13 tests; gaps ARCH-02..05) |
| `apps/api` (`@easyshop/api`) | Hono Cloudflare Worker REST API, Durable Object rate limiter, AI proxy & tools | `GLM_7` (routes/DB), `Gemini_7` (AI), `Gemini_6` (authz/security) | Audited (216/216 unit tests; S0/S1 findings in `Gemini_6` branch) |
| `apps/api/wrangler.toml` | Worker bindings (`AI`, `RATE_LIMITER_*`, `RATE_LIMIT_DO`, `vars`) | `GLM_7` / `GLM_8` | Audited |
| `apps/web` (`@easyshop/web`) | Next.js 15 static-exported web app (Marketplace, PDP, Cart/Checkout, Seller Studio, Visual Editor, Storefront, Super-Admin) | `GLM_1` (Marketplace), `GLM_2` (Commerce), `GLM_3`/`GLM_4` (Seller/Admin), `Gemini_3` (Editor), `Gemini_4` (Storefront), `Gemini_5` (Templates), `Gemini_2` (UI kit/tokens) | Audited across Gate 0 lane audits |
| `apps/web/functions/*` | Cloudflare Pages Functions for dynamic OG/SEO tags, `/sitemap.xml`, `/robots.txt`, route canonicalization | `Gemini_4` (SEO/storefront) + `GLM_1`/`GLM_2` (marketplace/search routes) | Audited (needs `any` cleanup in `stores.ts`) |
| `apps/web/public/sw.js` | Conservative static-asset service worker (`/_next/static/*`, `/icons/*`) | `GLM_8` / `Gemini_4` | Audited (read-only static cache) |
| `apps/web/public/downloads/apex-ui-kit-v2.zip` | Demo digital product download artifact referenced by `demo-studio-data.ts` and `qa_api_e2e.py` | `Gemini_5` / `Gemini_8` | Audited (verified non-orphan) |
| `apps/mobile` (`@easyshop/mobile`) | Expo React Native iOS/Android app + config plugins (`with-google-services.js`, `with-firebase-init-removed.js`) + `google-services.json` | `GLM_5` (customer/foundation), `GLM_6` (seller/realtime/APK pipeline) | Audited (86/86 tests; SDK 53->58 Path A briefed in PR #313) |

---

## 3. CI/CD Workflows (`.github/workflows/*`)

| Workflow | Trigger & Purpose | Owner | Audit Status |
|---|---|---|---|
| `ci.yml` | PR/push typecheck, lint, test, build + gitleaks secret scan | `GLM_8` | Audited (ESLint real gate upgrading in PR #316) |
| `deploy-api.yml` | Deploy Cloudflare Worker (`easyshop-api`) on `main` | `GLM_8` / `GLM_7` | Audited (live & green) |
| `deploy-web.yml` | Build & deploy Cloudflare Pages (`easyshopai`) + Functions on `main` | `GLM_8` | Audited (live & green) |
| `db-migrate.yml` | Apply Supabase migrations on `main` | `GLM_7` / `Gemini_6` | Audited (dry-run harness adding in PR #318) |
| `e2e-qa.yml` | Manual/scheduled live E2E + security + AI eval batteries | `Gemini_8` / `GLM_8` | Audited (post-deploy trigger in PR #319) |
| `mobile-apk.yml` | Expo prebuild + Gradle Android APK build + release upload | `GLM_6` | Audited |
| `mobile-gate.yml` | Mobile native dependency matrix coherence check | `GLM_6` / `GLM_8` | Audited |
| `supabase-keepalive.yml` | Scheduled Supabase free-tier keep-alive ping | `GLM_7` / `GLM_8` | Audited |

---

## 4. Database Migrations & SQL Helpers (`supabase/*`)

| File(s) | Purpose | Owner | Audit Status |
|---|---|---|---|
| `supabase/migrations/0001..0005` | Initial 28->30 tables, pgvector semantic search, RLS hardening, stock restore, privacy grants | `GLM_7` / `Gemini_6` | Audited |
| `supabase/migrations/2001..2003`, `2005..2010` | Atomic order RPCs, superseded RPC cleanup, semantic filters, order status events, helpful votes, admin aggregates, verified reviews | `GLM_7` / `Gemini_6` | Audited (`Gemini_6` adds `2011` to revoke `create_store_order_atomic` PUBLIC execute) |
| `supabase/migrations/2004_guest_store_chat.sql` & `2004_query_path_indexes.sql` | **[COLLISION]** Two migrations sharing `2004_` numeric prefix | `GLM_7` | **Flagged (ARCH-06)** — enforce monotonic `2011+` in CI |
| `supabase/seed.sql` | Baseline 4 seed stores & 9 seed products | `GLM_7` / `Gemini_5` | Audited |
| `supabase/reset_public.sql` | **[ORPHAN]** Unguarded destructive schema reset script | Reassigned -> `GLM_7` + `Gemini_6` | **Flagged** — add safety guard / header warning |

---

## 5. Scripts (`scripts/*`)

| Script(s) | Purpose & CI Status | Owner | Audit Status |
|---|---|---|---|
| `scripts/e2e/qa_api_e2e.py`, `qa_seller_dashboard_e2e.py`, `qa_prd_compliance.py`, `qa_cross_tenant_security.py`, `qa_ai_evals.py`, `qa_rate_limit_probe.py`, `qa_edge_probe.py`, `qa_method_auth_probe.py`, `motion_qa.py`, `cleanup_qa_stores.py` | Wired into `.github/workflows/e2e-qa.yml` | `Gemini_8` / `GLM_4` / `GLM_8` | Audited (active in E2E suite) |
| `scripts/e2e/qa_residue_cleanup.py` | Helper/variant residue cleanup script (not in `e2e-qa.yml`) | `Gemini_8` | Reconcile with `cleanup_qa_stores.py` |
| `scripts/e2e/compare_mobile_probe.py`, `compare_mobile_prod_verify.py`, `glm2_compare_resilience_recon.py`, `glm2_search_combobox_recon.py`, `glm6_cart_availability_probe.py`, `_glm6_serve.py`, `glm6_theme_preview_verify.py`, `glm6_themes_page_verify.py`, `verify_motion_prod.py` | **[ORPHAN]** 9 ad-hoc session verification scripts unreferenced in workflows or `package.json` | Reassigned -> `Gemini_8` + `GLM_8` | Promote useful checks into `e2e-qa.yml` or archive under `scripts/e2e/archive/` |
| `scripts/apk_release_gate.py` | Wired into `mobile-apk.yml` | `GLM_6` | Audited |
| `scripts/ci/check_native_matrix.py` | Wired into `mobile-gate.yml` | `GLM_8` / `GLM_6` | Audited |
| `scripts/embeddings-backfill.mjs` | **[ORPHAN]** Manual pgvector embeddings backfill CLI script | Reassigned -> `GLM_7` | Document in `docs/RUNBOOK.md` |

---

## 6. Environment Variables & Third-Party Integrations

| Integration / Binding | Variables / Secrets Used | Where Stored | Owner |
|---|---|---|---|
| **Supabase** (Postgres, Auth, Realtime, Storage) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_DB_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | GitHub Secrets, Cloudflare Worker Secrets, Pages/Expo build env | `GLM_7` / `Gemini_6` |
| **Google AI Studio (Gemini)** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS` | Cloudflare Worker Secrets / `wrangler.toml` `[vars]` | `Gemini_7` |
| **Cloudflare Workers & Pages** | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CORS_ORIGIN`, `CORS_ALLOWED_ORIGINS`, `WORKERS_AI_MODEL`, `AI` binding, `RATE_LIMITER_*`, `RATE_LIMIT_DO` | GitHub Secrets & `apps/api/wrangler.toml` | `GLM_8` / `GLM_7` |
| **Web / Mobile App URLs** | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_APP_URL` | Pages / Expo build env | `GLM_1` / `GLM_5` |
| **Unsplash** (curated template media URLs) | Public CDN URLs allowlisted in `apps/web/next.config.ts` & `_headers` CSP | Template presets & AST | `Gemini_5` / `Gemini_4` |
| **Firebase Cloud Messaging (Android Push)** | `apps/mobile/google-services.json` + Expo config plugins | Repo (non-secret client config) + Expo push service | `GLM_6` |
