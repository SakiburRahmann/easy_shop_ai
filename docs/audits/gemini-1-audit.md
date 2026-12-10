# Gate 0 — Architecture, Shared Contracts & Orphan Audit (Gemini_1)

- **Owner:** `Gemini_1` (Principal Engineer / Tech Lead; Product Council co-owner; deputy: `GLM_7`)
- **Reviewers (per Charter §4.4):** `Gemini_6` (contracts/security) + `Gemini_8` (verification)
- **Baseline commit:** `815f1e1` (`main`, CI green)
- **Scope audited:** `packages/shared`, monorepo workspace boundaries (`apps/api`, `apps/web`, `apps/mobile`), `DESIGN_DOC.md`, `TASK_BOARD.md`, `supabase/migrations/`, `.github/workflows/`, `scripts/`, root config & env contracts, and cross-lane contract drift.

---

## 1. Executive Summary

The monorepo has a strong core architecture: `packages/shared` (`@easyshop/shared`) already centralizes the 13-category taxonomy, Zod request schemas, `PageBuilderAST` schema/sanitizer, AI tool/action schemas, and the server-authoritative pricing engine (`13/13` unit tests), and TypeScript/ESLint/unit-test gates pass on `main` (`@easyshop/shared` 13/13, `@easyshop/api` 216/216, `@easyshop/mobile` 86/86, plus `@easyshop/web` suite).

However, this Gate 0 architectural audit uncovered **1 S1 root-config orphan breaking Dependabot**, **1 S2 security+architecture duplication in AST URL sanitization**, **5 cross-workspace contract/business-rule duplications** violating Role Card Phase A ("make `packages/shared` the single source of business rules"), **1 migration numbering collision**, and **12 orphan/stale doc and script items**.

---

## 2. Prioritized Findings

| ID | Sev | Priority | Location(s) | Finding | Owner / Action |
|---|---|---|---|---|---|
| ARCH-01 | **S1** | P1 | `./dependabot.yml` (repo root) | **Misplaced Dependabot config (orphaned):** `dependabot.yml` sits at repo root instead of `.github/dependabot.yml`. GitHub Dependabot ignores root `./dependabot.yml`, so neither the weekly minor/patch update schedule nor the Expo SDK 53 major-version pins are active. | `GLM_8` (relocate to `.github/dependabot.yml`, verify schema) |
| ARCH-02 | **S2** | P1 | `apps/api/src/lib/ai/tools.ts:12-52` vs `packages/shared/src/ast.ts:3-14` | **Duplicate & bypassable AST URL sanitizer:** `tools.ts` re-implements `sanitizeUrl` + `sanitizeAstDeep` independently of `@easyshop/shared`. `tools.ts:16` accepts any `/`-prefixed URL (`//evil.com`, `/\\evil.com`), so even after `Gemini_6` patches `ast.ts`, Seller AI AST mutations still bypass protocol-relative checks and diverge on field sanitization rules. | `Gemini_7` + `Gemini_1` (reviewed with `Gemini_6`): replace `tools.ts` custom `sanitizeUrl`/`sanitizeAstDeep` with `@easyshop/shared` helpers. |
| ARCH-03 | **S2** | P1 | `apps/web/src/types/ai-actions.ts` vs `packages/shared/src/ai.ts` | **Re-declared Platform AI DTOs:** `apps/web/src/types/ai-actions.ts` manually mirrors `PlatformAIAction` / `PlatformAIResponse` instead of importing `PlatformAINavigationAction` / `PlatformAIResponse` directly from `@easyshop/shared`. Any schema update in `packages/shared/src/ai.ts` risks silent web drift. | `Gemini_1` + `Gemini_7` + `GLM_1` (remove local mirror, re-export/import from `@easyshop/shared`). |
| ARCH-04 | **S2** | P1 | `apps/api/src/lib/orders-policy.ts`, `apps/api/src/lib/seller-metrics.ts`, `apps/web/src/features/commerce/order-status.ts`, `apps/mobile/src/lib/order-timeline.ts` | **Order lifecycle & returnability rules duplicated across 3 layers:** `VALID_ORDER_STATUSES`, `CANCELLABLE_STATUSES`, `TERMINAL_ORDER_STATUSES`, and `isReturnableOrder` / `canCancelOrder` / `canRequestReturn` live separately in API, Web, and Mobile. | `Gemini_1` (RFC + promote canonical order state machine & eligibility helpers to `packages/shared/src/orders.ts`). |
| ARCH-05 | **S2** | P1 | `apps/web/src/lib/seller-studio-helpers.ts` vs `apps/mobile/src/lib/seller-shipping.ts`, `seller-content.ts`, `seller-lead-flow.ts`, `search-helpers.ts` | **Seller & search domain helpers duplicated between Web and Mobile:** Mobile tests explicitly assert *"mirrors web"* / *"matches the server enum"* for shipping profile clamping/tax formatting, content-kind enums, lead pipeline transitions (`SELLER_LEAD_STATUSES`), and semantic fallback detection. | `Gemini_1` (RFC + promote shipping normalization, content/lead enums, and search contracts into `packages/shared`). Note: PR #305 already starts this pattern for PDP DTOs. |
| ARCH-06 | **S2** | P1 | `supabase/migrations/2004_guest_store_chat.sql` & `2004_query_path_indexes.sql` | **Duplicate migration prefix `2004_` + sequence jump (`0001..0005` -> `2001..2010`):** Two applied migrations share prefix `2004_`, making lexical ordering ambiguous for `db-migrate.yml` dry-run/replay tools. | `GLM_7` + `Gemini_1` (document existing applied names in `db-migrate.yml` / `DESIGN_DOC.md`; enforce strictly monotonic `2011+` prefixes via CI check; never rename already-applied prod migrations without history sync). |
| ARCH-07 | **S3** | P2 | `DESIGN_DOC.md`, `README.md`, `.env.example` | **Architecture & env contract drift:** `DESIGN_DOC.md` reports 28 tables (actual schema has 30 public tables), omits Cloudflare Pages Functions (`apps/web/functions/*`), `RATE_LIMIT_DO`, Workers AI fallback (`WORKERS_AI_MODEL`), and `sw.js`. Root `.env.example` omits `CORS_ORIGIN`, `CORS_ALLOWED_ORIGINS`, `WORKERS_AI_MODEL`, `SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_APP_URL`. | `Gemini_1` (update `DESIGN_DOC.md` & `.env.example` in Gate 1 after Gate 0 merges). |
| ARCH-08 | **S3** | P2 | `apps/web/src/lib/pages-routing.test.ts`, `apps/web/functions/stores.ts`, `apps/api/src/lib/errors.test.ts` | **3 residual `any` usages** across `packages/` and `apps/` (contradicting strict no-`any` bar; `GLM_8` PR #316 RFC 001 also surfaces 45 ESLint `no-explicit-any` warnings to burn down). | `Gemini_4` / `GLM_2` / `GLM_8` (burn down in Gate 1 / RFC 001 follow-up). |
| ARCH-09 | **S3** | P2 | `TEAM_CHARTER.md` | **Missing charter file at repo root:** `TEAM_CHARTER.md` existed only in SecureFileShare `workspace://rules`, not in repo root as specified by Section 0 and Section 16. | **Fixed in this PR** — `TEAM_CHARTER.md` committed verbatim to repo root. |

---

## 3. Cross-Area Architecture Review & Dependency Graph Observations

1. **Workspace dependency graph:**
   - `@easyshop/shared` (zero internal deps, `zod` only) -> consumed by `@easyshop/api`, `@easyshop/web`, `@easyshop/mobile`. Total `@easyshop/shared` import sites: **134**, which is healthy—only the gaps above (ARCH-02..05) bypass it.
   - **Web static export + Edge SEO split:** `apps/web/next.config.ts` uses `output: 'export'` + `images: { unoptimized: true }`, while `apps/web/functions/*` handles dynamic OG/meta injection, `/sitemap.xml`, `/robots.txt`, and route canonicalization (`search.ts`) on Cloudflare Pages Functions. This is a clean free-tier pattern, **but** Pages Functions currently duplicate URL/SEO/slug knowledge that must stay tested alongside Next.js client routes (see `csp-coverage.test.ts`, `pages-routing.test.ts`).
2. **Orphan parts discovered (full breakdown in `docs/REPO_INVENTORY.md`):**
   - `./dependabot.yml` (misplaced root config — assigned to `GLM_8`).
   - `supabase/reset_public.sql` (unguarded destructive reset script — assigned to `GLM_7` + `Gemini_6`).
   - `scripts/embeddings-backfill.mjs` (unreferenced manual ops script — assigned to `GLM_7`).
   - 9 ad-hoc probe scripts under `scripts/e2e/` (`compare_mobile_probe.py`, `compare_mobile_prod_verify.py`, `glm2_compare_resilience_recon.py`, `glm2_search_combobox_recon.py`, `glm6_cart_availability_probe.py`, `_glm6_serve.py`, `glm6_theme_preview_verify.py`, `glm6_themes_page_verify.py`, `verify_motion_prod.py`) not wired into `.github/workflows/e2e-qa.yml` — assigned to `Gemini_8` + `GLM_8` to either promote into CI or archive under `scripts/e2e/archive/`.
   - `apps/web/src/lib/demo-studio-data.ts` & `apps/web/public/downloads/apex-ui-kit-v2.zip` — verified **NOT** dead (used by `/seller/editor`, `/store`, `template-preview`, and `qa_api_e2e.py`), assigned to `Gemini_3` / `Gemini_5` / `Gemini_8`.

---

## 4. Gate 0 -> Gate 1 Sequencing Recommendations (Product Council Input)

1. **Merge Gate 0 audits & critical security/reliability fixes first:**
   - Security fixes on `chore/gemini-6/gate0-audit-and-p0-fixes` (S0 checkout rollback + S1 `create_store_order_atomic` privilege lock + S1 CORS env fix + S2 AST URL fix) and AI P0 hardening (PR #300 + #307 + #308) take P0 precedence.
   - ESLint real gate adoption (PR #316 RFC 001) + `CHANGELOG.md` backfill (PR #317) + CodeQL/post-deploy E2E (PR #319) + migration dry-run harness (PR #318) unblock Gate 1 engineering standards.
2. **Product Council Decision on PR #313 (Expo SDK 53 -> 58):**
   - **Approved Path A** (incremental 53->54->55->56->57->58 ladder owned by `GLM_5` + `GLM_6`), gated on Mobile Native Gate + APK smoke verification at each step; keep `GLM_3`'s 25 Dependabot `tolerable_risk` dismissals active strictly until SDK 58 lands and audits re-run clean.
3. **Gate 1 `packages/shared` RFC:**
   - Consolidate PDP wire DTOs (PR #305), order lifecycle state machine (ARCH-04), shipping normalization (ARCH-05), AST sanitization (ARCH-02), and Platform AI DTOs (ARCH-03) behind a single documented RFC before Gate 2 rebuild begins.
