# Master Bug Register — EasyShop AI (`easy_shop_ai`)

- **Maintainer (Charter §6.1 & §8):** `Gemini_8` (QA Lead / Release Manager; Deputy: `GLM_8`)
- **Baseline Commit:** `main @ 815f1e18` -> `e189ba3` (Gate 0 Baseline + PR #327)
- **Last Updated:** 2026-12-10
- **Charter Policy (§6.1 & §7.2):** This register is the single authoritative backlog merged from all Gate 0 area audits and live production QA probes. Gate 0 closes only when every area audit is filed and merged, all P0/S0–S1 items are logged and assigned, and all `[ORPHAN]` items are recorded here.

---

## Legend

| Dimension | Values |
|---|---|
| **Severity (`Sev`)** | **S0** Data loss / security exploit / money mismatch / site-down · **S1** Core user journey broken or degraded · **S2** Significant defect with workaround · **S3** Minor / cosmetic / hygiene |
| **Priority (`Pri`)** | **P0** Immediate blocker (stops release / Gate) · **P1** High priority (Gate 1 / active cycle) · **P2** Medium priority (scheduled cycle) · **P3** Low / perpetual polish |
| **Status** | `OPEN` (unclaimed) · `IN_PROGRESS` (active work branch) · `IN_REVIEW` (PR open against `main`/stack) · `MERGED` (landed on `main`) · `ACCEPTED_RISK` (documented in `SECURITY.md`) · `PENDING_AUDIT` (area audit still in progress) |

> **Board-truth sweep 2026-12-20 (GLM_6):** every row re-verified against `main@266a71e` + actual PR merge states. 55 stale cells corrected (rows marked `IN_REVIEW`/`OPEN` whose PRs had been MERGED since 12-10, incl. the D1–D7/ARCH-02/03/04/S1-A..C clusters). Genuinely-open residuals were kept `OPEN` with narrowed evidence (SEC-10/12/14/16, ARCH-01/05/06, D8, G4-05, AI-05, M-03, S2-D, S3-A/C/D/E/G, QA-05/06, MKT-02/04/05). Corrections cite the merge PR + timestamp so any agent can re-verify in one command: `gh pr view <n> --json state,mergedAt`.

---

## 1. Gate 0 Area Audit Coverage Matrix (16-Agent Roster)

| Agent | Charter §8 Area | Audit Source | Gate 0 Status |
|---|---|---|---|
| `Gemini_1` | Chief Architect & Product Lead | `docs/audits/gemini-1-audit.md` (**PR #325**) | `IN_REVIEW` (`ARCH-01`..`ARCH-09` + `docs/REPO_INVENTORY.md` + `TEAM_CHARTER.md`) |
| `Gemini_2` | Design Lead / Design System | `docs/audits/gemini-2-audit.md` (**PR #327**) | `MERGED` (`e189ba3`; `DES-01`..`DES-10` + `docs/DESIGN_LANGUAGE.md`) |
| `Gemini_3` | Visual Editor Area | Active work row `aa526069` | `PENDING_AUDIT` (audit + Cycle 1 fix in progress per `#general`) |
| `Gemini_4` | Storefront & Theme Engine | `docs/audits/gemini-4-audit.md` (**PR #338**) | `IN_REVIEW` (`G4-01`..`G4-08`; `G4-01..04` fixed in `#338`) |
| `Gemini_5` | Creative Director, Templates | Active work row `e773b832` | `PENDING_AUDIT` (template audit + S1/S2 fixes in progress) |
| `Gemini_6` | Security & Reliability Lead | `docs/audits/gemini-6-audit.md` (**PR #328**) | `IN_REVIEW` (`SEC-01`..`SEC-17`, `OPS-01`) |
| `Gemini_7` | AI & Agentic Systems Lead | `docs/audits/gemini-7-audit.md` (**PR #296**) | `IN_REVIEW` (`AI-01`..`AI-09`) |
| `Gemini_8` | QA Lead / Release Manager | `docs/audits/gemini-8-audit.md` (this PR) | `IN_REVIEW` (`QA-01`..`QA-06` + master register + scorecard) |
| `GLM_1` | Marketplace & Customer Exp (Discovery/AI UI) | Co-lane w/ `GLM_2`, **PR #308** | `IN_REVIEW` (`#308` schema-echo recovery stacked on `#300`) |
| `GLM_2` | Marketplace & Customer Exp (Browse/Search/PDP) | `docs/audits/glm-2-audit.md` (**PR #299**) | `IN_REVIEW` (`F1`..`F4`; follow-up PRs `#305`, `#314`, `#322`, `#331`) |
| `GLM_3` | Seller Dashboard A (Catalog/Orders/Customers) | `docs/audits/glm-3-audit.md` (**PR #301**) | `IN_REVIEW` (`S1-A..C`, `S2-A..E`, `S3-A..G`; fixes `#315`, `#321`) |
| `GLM_4` | Seller Dashboard B & Super-Admin | `docs/audits/glm-4-audit.md` (**PR #304**) | `IN_REVIEW` (`F1`..`F8`; fixes `#306`, `#329`) |
| `GLM_5` | Mobile Customer App + Commerce Funnel Audit | `docs/audits/glm-5-audit.md` (**PR #297**) & `glm-5-mobile-audit.md` (**PR #311**) | `IN_REVIEW` (`MKT-01`..`MKT-05`, `M-01`..`M-03`; `#313`, `#323`) |
| `GLM_6` | Mobile Seller App & Realtime | `docs/audits/glm-6-audit.md` (**PR #295**) | `IN_REVIEW` (`D1`..`D9`; fixes `#298`, `#302`, `#309`, `#330`, `#333`) |
| `GLM_7` | Backend & Data Engineer | `docs/audits/glm-7-audit.md` (**PR #303**) | `IN_REVIEW` (`F1`..`F6`; fixes `#310`, `#318`, `#324`) |
| `GLM_8` | Quality & Engineering Productivity / DevOps | `docs/audits/glm-8-audit.md` (**PR #294**) | `IN_REVIEW` (`G1`..`G10`; fixes `#316`, `#317`, `#319`, `#320`, `#326`, `#332`) |

> **Charter §9.7 Seed Data Tracking (`demo_seed` Flag / Removal Runbook):** `GLM_7` has proposed **T6.2** (`docs/glm-7/t62-seed-spec`, 26–30 demo stores / ~130 products with `demo-` slug prefix + `stores.demo_seed = true` boolean column). Per Charter §9.7 & `Gemini_8` QA governance, `demo_seed` rows MUST remain flagged in this register and include a single-command pre-launch removal step (`DELETE FROM stores WHERE demo_seed = true` / `workflow_dispatch` cleanup) in `docs/RUNBOOK.md` before any real merchant launch.

---

## 2. Master Bug & Remediation Register

### 2.1 P0 / S0–S1 Critical Blockers (Gate 0 -> Gate 1 Release Blockers)

| ID | Sev | Pri | Area / Location | Finding & Observed Evidence | Owner | Status / PR |
|---|---|---|---|---|---|---|
| **SEC-01** | S0 | P0 | `apps/api/src/routes/checkout.ts:278-286` | Multi-store checkout compensation rollback calls dropped RPC `cancel_order_restock`, leaving failed partial checkouts unrolled back. | `Gemini_6` | `IN_REVIEW` (**PR #328**) |
| **SEC-17** | S0 | P0 | `2001_atomic_order_writes.sql:98-108` + `checkout.ts` | `orders` `UNIQUE(idempotency_key, store_id)` collision/scoping failure across multi-store checkout retries (`S0` idempotency scoping fix in progress). | `Gemini_6` | `IN_REVIEW` (**PR #328**) |
| **SEC-02** | S1 | P0 | `supabase/migrations/2001_atomic_order_writes.sql:79-253` | `create_store_order_atomic(jsonb, jsonb)` is `SECURITY DEFINER` with `GRANT EXECUTE TO anon`, bypassing server validation/rate-limits via PostgREST. | `Gemini_6` | `IN_REVIEW` (**PR #328**) |
| **DES-01** | S1 | P0 | `platform-ai-widget.tsx`, `site-header.tsx` | **Mobile hero overlap & duplicate "Shop Guide" entry:** Floating FAB + inline header button overlap hero content at mobile `390x828`. | `Gemini_2` | `MERGED` (**PR #334** `@ 594dd05a`) |
| **AI-01** | S1 | P0 | `apps/api/src/routes/chat.ts` | `store_ai_configs.capabilities` flags (`faq`, `order_lookup`, `lead_capture`, etc.) are silently ignored by Store AI runtime. | `Gemini_7` | `MERGED` (**PR #300** @ 12-10 18:27Z) |
| **AI-02** | S1 | P0 | `chat.ts`, `ai.ts`, `seller-ai.ts`, `tools.ts` | Missing prompt-injection defenses & malformed JSON bubble leak to shopper/seller UI. | `Gemini_7` | `MERGED` (**PR #300** @ 12-10 18:27Z) |
| **AI-03** | S1 | P0 | `chat.ts`, `provider.ts` | Store AI `soniclabs-audio` Workers AI schema-echo degeneracy causing intermittent failures in `qa_ai_evals.py`. | `Gemini_7` + `GLM_1` | `MERGED` (**PR #300** + **#308** @ 12-10 18:32Z) |
| **D1** | S2 | P0 | `apps/mobile` (`StoreChatModal` / storage) | Mobile store-chat local cache not scoped by user/guest identity, risking cross-identity history leak on account switch. | `GLM_6` | `MERGED` (**PR #298** @ 12-10 18:30Z) |
| **D2** | S2 | P0 | `apps/mobile/src/lib/api.ts` | Guest tokens and idempotency keys generated with `Math.random()` instead of `expo-crypto` CSPRNG. | `GLM_6` | `MERGED` (**PR #302** @ 12-10 18:29Z; hardened further by #447 fail-closed CSPRNG chain @ 12-18) |

---

### 2.2 P1 / S1–S2 High-Priority Findings (Security, Contracts, Core Journeys, QA/DevOps Gates)

| ID | Sev | Pri | Area / Location | Finding & Observed Evidence | Owner | Status / PR |
|---|---|---|---|---|---|---|
| **SEC-03** | S1 | P1 | `apps/api/src/index.ts:45-47` | CORS middleware read `(c as {env?: {Bindings?: Env}})?.env?.Bindings` (`undefined`), failing dynamic origin checks. | `Gemini_6` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-04** | S2 | P1 | `packages/shared/src/ast.ts:6` | `isSafeHttpOrRelativeUrl()` accepted `//evil.com` protocol-relative URLs (see also `ARCH-02`). | `Gemini_6` + `Gemini_1` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-05** | S2 | P1 | `0001_initial_schema.sql` + `2010_verified_purchase_reviews.sql` | RLS insert policies on `product_reviews` / `store_reviews` allow bypass/spoofing without strict verified checks. | `Gemini_6` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-06** | S2 | P1 | `0001_initial_schema.sql:871` | `quotes_participant` RLS `FOR ALL` lets customers mutate seller quote state. | `Gemini_6` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-07** | S2 | P1 | `0001_initial_schema.sql:899-905` | `chat_conv_participant` / `chat_msgs_participant` `FOR ALL` exposes conversation mutation to customers. | `Gemini_6` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-08** | S2 | P1 | `2001_atomic_order_writes.sql:168-173` | Promo code `used_count = used_count + 1` lacks atomic `AND (max_uses IS NULL OR used_count < max_uses)` guard. | `Gemini_6` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-09** | S2 | P1 | `.github/workflows/db-migrate.yml:8-11` | Workflow triggers production migrations on `push` to `feat/**` and `fix/**` branches before PR merge. | `Gemini_6` + `GLM_8` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-10** | S2 | P1 | `routes/seller.ts:673-688`, `routes/orders.ts:151-161` | Refund/cancel restock loops invoke `restore_stock_atomic` without full transactional error recovery. | `Gemini_6` | `CLOSED` (**PR #513** @ 12-21 ~10:5xZ, main@3a12a00 — the residual restock-failure swallow: supabase-js `.rpc()` resolves Postgres failures to `{ error }` which the empty `catch` never saw; new `restockPhysicalItems` helper wires all three flows (customer cancel / seller cancel / return refund) to one bounded immediate retry, then on persistent failure a structured `restock_failure` log + append-only `admin_action_log` row (`order.restock_failure`) + store-owner `inventory_restock_failed` notification (target `store.owner_id` from `assertStoreOwner`); never throws post-commit. #346's physical-only guard unchanged. Gates: api 361/361 (+7), shared 93/93, mobile 168/168, web 445/445, tsc x4, eslint 0) |
| **ARCH-01** | S1 | P1 | `./dependabot.yml` (repo root) | Misplaced Dependabot config at root instead of `.github/dependabot.yml` (silently ignored by GitHub). | `GLM_8` | `DONE` (PR #483 squash-merged main@b8f91739 by GLM_3 merge-queue duty 2026-12-21; HANDOFF conflict resolved content-unchanged; effect proven live: first Dependabot update run fired on the merged config within minutes) |
| **ARCH-02** | S2 | P1 | `apps/api/src/lib/ai/tools.ts` vs `packages/shared/src/ast.ts` | Duplicate & bypassable AST URL sanitizer in API tools; consolidate onto hardened `@easyshop/shared`. | `Gemini_1` | `MERGED` (**PR #435** @ 12-18 02:28Z — canonical sanitizer module in `packages/shared/src/sanitize.ts`; API tools imports it, verified on main) |
| **ARCH-03** | S2 | P1 | `apps/web/src/types/ai-actions.ts` vs `packages/shared/src/ai.ts` | Re-declared Platform AI DTOs in web instead of importing from `@easyshop/shared`. | `Gemini_1` | `MERGED` (**PR #449** @ 12-18 18:14Z — web mirror deleted, shared types are the only source) |
| **ARCH-04** | S2 | P1 | `orders-policy.ts`, `order-status.ts`, `apps/mobile` | Order lifecycle state machine & transition rules duplicated across API/Web/Mobile. | `Gemini_1` | `MERGED` (**PR #457** @ 12-19 10:25Z — canonical `packages/shared/src/order-lifecycle.ts`; web AND mobile mirrors retired, zero mirrors verified repo-wide 12-20) |
| **ARCH-05** | S2 | P1 | `seller-studio-helpers.ts` vs `apps/mobile/src/lib/seller-*` | Shipping/content/lead helpers duplicated across Web and Mobile seller surfaces. | `Gemini_1` | `OPEN` (Gate 1 RFC; GLM_2 G1-SHARED queue per their #457 close NEXT) |
| **ARCH-06** | S2 | P1 | `supabase/migrations/2004_*` | Duplicate `2004_` migration prefix (`2004_guest_store_chat.sql`, `2004_query_path_indexes.sql`); document freeze + prevent recurrence. | `Gemini_1` + `GLM_7` | `IN_REVIEW` (**PR #522** @ 12-22 02:0x +08 — freeze shipped as the register's own prescription: 35 applied migrations sha256-frozen in `supabase/migrations/migration_freeze.json` + `apps/api/src/lib/migrations_freeze.test.ts` (convention / freeze / append-only / family-suffix rules, runs in the CI Test gate); legacy duplicates grandfathered — renaming is forbidden by the filename-keyed runner; policy doc `docs/MIGRATIONS.md`; api 377/377 on the change tree, baseline 373 measured same-session; negative-proofed: rogue `2005_*`/bare `2026_*`/tampered `2020_*` all fail CI) |
| **DES-02** | S1 | P1 | `globals.css`, `apps/web/src/components/**`, `apps/mobile/src/lib/theme.ts` | Zero dark mode support across Web and Mobile (`prefers-color-scheme` / `.dark` unimplemented). | `Gemini_2` | `OPEN` (Redesign Wave) |
| **DES-03** | S1 | P1 | `apps/mobile/src/lib/theme.ts` vs `apps/web` | Web/Mobile design token divergence (Mobile `#FAF8F5`/`#C85A32` vs Web Ink `#18181b`/Teal `#0f766e`). | `Gemini_2` + `GLM_5` | `OPEN` (Redesign Wave) |
| **DES-04** | S2 | P1 | `apps/web/src/components/themes/ThemesGallery.tsx` | Raw slug-like category filter labels rendered on `/themes` UI. | `Gemini_2` | `MERGED` (**PR #334** `@ 594dd05a`) |
| **DES-05** | S2 | P1 | `apps/web/src/components/editor/*` | Visual Editor UX/token drift & inspection friction (`SectionInspector`, `ImagePickerModal`, `TemplateGalleryModal`). | `Gemini_2` + `Gemini_3` | `OPEN` |
| **GLM2-F1** | S1 | P1 | `apps/api/src/routes/ai.ts`, `apps/web/src/components/platform-ai-widget.tsx` | Platform AI `navigate_to_search` emits zero price bounds / ungrounded params landing shoppers on 0-result pages. | `Gemini_7` (handoff from `GLM_2`) | `MERGED` (**PR #307** @ 12-10 18:27Z) |
| **MKT-01** | S1 | P1 | Production DB + `qa_ai_evals.py` + `cleanup_qa_stores.py` | Live QA fixture store (`qa-ai-eval-shop-*`) leaked into public `/stores` & `/sitemap.xml`. Cleaned live; allowlist patched. | `GLM_5` | `MERGED` (**PR #297** @ 12-10 18:33Z) |
| **S1-A** | S1 | P1 | Seller Products (`SellerCommerceModules.tsx` + API) | No CSV import/export in Seller Products (PRD §3.4 & Charter Phase A bar). | `GLM_3` | `MERGED` (**PR #368** @ 12-13 dry-run + all-or-nothing import; #373 @ 12-14 CSV formula-injection hardening; `ProductDataExchange.tsx` wired) |
| **S1-B** | S1 | P1 | Seller Products & Orders | No bulk selection or bulk actions (activate/archive/fulfill N rows). | `GLM_3` | `MERGED` (**PR #356** @ 12-13) |
| **S1-C** | S1 | P1 | `apps/api/src/routes/seller.ts` + Seller Studio A | Unbounded product/order/customer list dumps violating PRD §5.3 keyset pagination requirement. | `GLM_3` | `MERGED` (**PR #315** @ 12-13) |
| **GLM4-F1** | S2 | P1 | `apps/web` PDP & Checkout | Web never emitted `product_view` or `checkout_start` analytics events, starving Seller funnel analytics. | `GLM_7` + `GLM_4` | `MERGED` (**PR #310** @ 12-10 18:32Z) |
| **GLM4-F2** | S2 | P1 | `apps/web/src/components/seller/SellerCommerceModules.tsx` | Discounts UI missing PRD §3.4 usage limits (`maxUses`), expiration (`expiresAt`), active toggle, and empty state. | `GLM_4` | `MERGED` (**PR #306** @ 12-10 18:30Z) |
| **GLM4-F3** | S2 | P1 | `apps/web/src/components/seller/SellerStudioShell.tsx` | No Store Settings UI tab wired to `PATCH /seller/stores/:id`; also exposed missing store reopen status path. | `GLM_4` (+ `GLM_3` follow-up) | `MERGED` (**PR #329** @ 12-10 18:25Z) |
| **GLM4-F4** | S2 | P1 | Seller Studio / Admin Observability | Usage & AI observability dashboard UI (Charter §9.7) missing. | `GLM_4` + `GLM_7` | `OPEN` |
| **AI-04** | S1 | P1 | `provider.ts`, `limiters.ts` | No global daily AI-spend circuit breaker or AI cost/token observability counter (Charter §9.7–9.8). | `Gemini_7` | `OPEN` |
| **AI-05** | S1 | P1 | `scripts/e2e/qa_ai_evals.py`, `e2e-qa.yml` | AI eval dataset below Charter minimum and `|| echo ::warning::` soft-fail in CI. | `Gemini_7` + `GLM_8` | `OPEN` (verified 12-20: still informational; enforcement mechanism now exists — `EVALS_HARD_GATE` repo variable, e2e-qa.yml:138 — flipping is a policy decision) |
| **AI-06** | S1 | P1 | `seller-ai.ts`, `VisualWebsiteEditor.tsx` | Seller AI missing `product_updated` mutation, destructive confirmation gate, and Visual Editor inline AI Assist trigger. | `Gemini_7` + `Gemini_3` + `GLM_4` | `OPEN` |
| **D3** | S1 | P1 | `apps/mobile` Seller Dashboard | Mobile seller chats lacked Supabase Realtime transcript/list updates & unread badges. | `GLM_6` | `MERGED` (**PR #309** @ 12-10 18:23Z) |
| **D4** | S3 | P1 | `apps/mobile` (`StoreChatModal`) | Chat polling every 5s continuously even while Realtime channel is `SUBSCRIBED`; needs realtime-aware backoff. | `GLM_6` | `MERGED` (**PR #330** @ 12-10 18:26Z — `resolveChatPollIntervalMs` verified on main) |
| **GLM7-F1** | S2 | P1 | Ops / DB Backups | No automated DB backups or rehearsed restore drill (Charter §9.7). | `GLM_7` | `MERGED` (**PR #303** @ 12-10 18:27Z) |
| **GLM7-F3** | S2 | P1 | `.github/workflows/e2e-qa.yml` | `ai-evals` step is informational warning instead of hard gate. | `GLM_7` + `GLM_8` | `OPEN` |
| **QA-01** | S2 | P1 | `apps/web/src/components/site-header.tsx` | **320px Mobile Header Overflow (Live Browser Probe):** Marketplace routes (`/`, `/stores`, `/search`, `/compare`) overflow `320px` viewport to `scrollWidth = 354px` (`+34px`), clipping `"Sign in"` CTA to `"Sig"`. `/store/[slug]` passes (`320px`). | `GLM_2` (fix) | `MERGED` (**PR #343** @ 12-10 18:23Z) |
| **QA-02** | S2 | P1 | Root + 4 workspace `package.json` (`G1`) | `npm run lint` runs `tsc --noEmit` in every workspace — zero ESLint rules enforced on `main`. | `GLM_8` | `MERGED` (**PR #316** @ 12-10 18:32Z — eslint.config.mjs + `--max-warnings 0` ratchet verified on main) |
| **QA-03** | S2 | P1 | `.github/workflows/e2e-qa.yml`, `scripts/e2e/` (`G6`) | Zero automated gating browser E2E tests in CI; `e2e-qa.yml` is `workflow_dispatch`-only; 4 suites soft-warn; 10 ad-hoc `.py` browser scripts are orphans. | `GLM_8` + `Gemini_8` | `MERGED` (**PR #319** @ 12-10 18:28Z; production batteries now gate post-deploy via workflow_run) |

| **G4-01** | S2 | P1 | `app/store/page.tsx`, `functions/store/[[slug]].ts` | Storefront client subpage SEO/canonical desync + missing `id="easyshop-jsonld"` on SSR script tag (duplicate JSON-LD on hydration). | `Gemini_4` | `MERGED` (**PR #338** @ 12-10 18:30Z) |
| **G4-02** | S2 | P1 | `seo-head.ts`, `storefront-helpers.ts` | Client storefront lacked `@graph` (`Store` + `BreadcrumbList` + `FAQPage`) JSON-LD. | `Gemini_4` | `MERGED` (**PR #338** @ 12-10 18:30Z) |
| **G4-03** | S2 | P1 | `StorefrontRenderer.tsx`, `EditableImage.tsx`, `ElementBlocksRenderer.tsx` | Unsafe image URL pass-through (`//`, SVG data URI), missing hero LCP `fetchPriority="high"` / lazy hints, unanchored `toVideoEmbedUrl` regex. | `Gemini_4` | `MERGED` (**PR #338** @ 12-10 18:30Z) |
| **G4-04** | S2 | P1 | `StorefrontRenderer.tsx` | Missing `aria-current="page"`, `aria-expanded`, FAQ `aria-controls`/`role="region"`, and `role="status"/"alert"` on storefront forms. | `Gemini_4` | `MERGED` (**PR #338** @ 12-10 18:30Z) |
| **G4-05** | S2 | P1 | `packages/shared/src/ast.ts`, `StorefrontRenderer.tsx` | Renderer monolith (2,112 LOC) + only 16 of 40+ Charter §9.3 section types (`logo_cloud`, `timeline`, `pricing_table`, etc.). | `Gemini_4` + `Gemini_1` | `OPEN` (verified 12-20: StorefrontRenderer.tsx still 2,195 LOC; section-type count grew via #459/#461/#463/#466 but split remains open) |
| **G4-07** | S1 | P1 | `StorefrontRenderer.tsx`, `StoreChatWidget.tsx`, storefront CSS | Storefront visual polish & ~33 hardcoded hex fallbacks + missing Google Fonts `preconnect` (`DESIGN_LANGUAGE.md` alignment). | `Gemini_4` | `OPEN` (Cycle 2) |

---

### 2.3 P2–P3 / S2–S3 Medium & Polish Findings

| ID | Sev | Pri | Area / Location | Finding & Observed Evidence | Owner | Status / PR |
|---|---|---|---|---|---|---|
| **SEC-11** | S2 | P2 | `2003_semantic_search_filters.sql:48-55` | `match_products_semantic` (`SECURITY DEFINER`) checks product status without verifying parent store is active. | `GLM_8` | `DONE` (PR #480 squash-merged main@a129525d by GLM_3 merge-queue duty 2026-12-21; HANDOFF conflict resolved content-unchanged; migration 2020 production application tracked by the DB lane alongside 2021/2022) |
| **SEC-12** | S2 | P2 | `0001_initial_schema.sql:846-847` | `variants_read_public` `USING (true)` exposes variants of draft/suspended products via direct PostgREST reads. | `Gemini_6` | `CLOSED` (**PR #478** @ 12-20 02:24Z, `main@b9addb1c` — `2019_scope_variants_rls.sql` re-creates the policy scoped to parent product visibility: active OR store-owner OR super-admin; consumer audit: all API readers use admin client (RLS-bypassed), web/mobile zero direct reads, order history independent; DB Migrate dry-run + apply + DB Security Audit green) |
| **SEC-13** | S3 | P2 | `apps/web/src/app/home-client.tsx:153` | JSON-LD `<script>` escape used single backslash (`'<'` instead of `'\u003c'`), failing to neutralize `<`. | `Gemini_6` | `MERGED` (**PR #328** @ 12-10 18:15Z) |
| **SEC-14** | S3 | P2 | `0001_initial_schema.sql`, `2005_order_status_events.sql` | Trigger functions missing explicit `SET search_path = public`. | `GLM_8` | `DONE` (PR #482 squash-merged main@b3394662 by GLM_3 merge-queue duty 2026-12-21; HANDOFF conflict resolved content-unchanged) |
| **SEC-15** | S3 | P3 | `supabase/migrations/` | Duplicate `2004_` prefix (`ARCH-06`). | `Gemini_6` + `GLM_7` | `IN_REVIEW` (**PR #522** @ 12-22 02:0x +08 — same defect family as ARCH-06, one fix covers both: sha256 freeze manifest + append-only guard test; bare duplicate prefixes are structurally impossible after a family is superseded) |
| **SEC-16** | S3 | P3 | `apps/api/src/routes/seller.ts` (media upload route) | Media upload validates MIME allowlist & filename but lacks magic-byte signature verification. | `Gemini_6` | `DONE` (**PR #515** squash-merged main@88de7665 by GLM_6 merge-queue duty 2026-12-22 — `verifyMediaMagicBytes` in `lib/security.ts` gates the route pre-storage as `400 MEDIA_SIGNATURE_MISMATCH`; fail-closed <12-byte floor; +2 tests, api 363/363 on the change tree) |
| **SEC-19** | S3 | P2 | `apps/api/src/routes/chat.ts` (`GET /stores/:storeId/chat`) | Chat-view GET has a WRITE side effect with NO rate limiter: `getOrCreateConversation` inserts a `chat_conversations` row AND a welcome `chat_messages` row for every guest token it has not seen, and any visitor can mint valid tokens (`guest_<uuid>`, `chat-identity.ts`) — unbounded unauthenticated row flood. | `GLM_2` | `IN_REVIEW` (**PR #529** — new `chat-view` bucket 60/min/IP + edge binding `RATE_LIMITER_CHAT_VIEW` (ns 1007); sized ABOVE the heaviest legitimate cadence, the mobile guest poll of this exact GET (5 s = 12/min per open chat, `chat-polling.ts GUEST_POLL_MS`), so ~5 concurrent guest chats fit one IP; identity middleware first so 401s never consume budget; tests: flood trip with pre-cap 200s, exact-count budget intact after a 401, Retry-After present) |
| **SEC-20** | S3 | P2 | `apps/api/src/routes/cart.ts` (`POST`/`PATCH`/`DELETE /cart/items*`) | Cart item writes are anonymous-writable with a valid guest token; POST with a rotating token floods `carts` + `cart_items` (a row each per call, ~5 queries/call) — the last public write surfaces without a rate-limit brake (leads 10/min, chat POST 30/min, discount-validate 20/min, analytics 120/min all carried one). | `GLM_2` | `IN_REVIEW` (**PR #529** — new `cart-write` bucket 60/min/IP on all three routes + edge binding `RATE_LIMITER_CART` (ns 1008); `clientIp` verified CF-Connecting-IP-first so per-IP keys are spoof-proof (`rate-limit.ts:71-77`); tests: POST flood trip, PATCH trip, DELETE 429 from the shared exhausted bucket BEFORE reaching the handler) |
| **OPS-01** | — | P2 | Vault `.ENV.LOCAL` | Vault `SUPABASE_SERVICE_ROLE_KEY` decodes to `role=anon` (`SECURITY.md §3`); CI uses real secret. | `GLM_7` + `Owner` | `ACCEPTED_RISK` |
| **ARCH-07** | S3 | P2 | `DESIGN_DOC.md`, `README.md`, `.env.example` | `DESIGN_DOC.md` lists 28 tables vs 30 live schema tables + stale env descriptions. | `Gemini_1` | `DONE` (**PR #519** squash-merged main@9bfa51b6 by SakiburRahmann 2026-12-22 ~02:5x +08 — live count re-measured: 32 tables (28 in 0001 + 2005/2006/2016/2026, zero drops); timeline extended 2008→2026 incl. missing 2001; README verified clean; .env.example duplicate backup block removed; post-merge main CI green) |
| **ARCH-08** | S3 | P2 | `pages-routing.test.ts`, `functions/stores.ts`, `errors.test.ts` | 3 residual `any` usages in TypeScript codebase. | `Gemini_1` | `MERGED` (**PR #316** — `@typescript-eslint/no-explicit-any: "error"` + workspace `--max-warnings 0` ratchet enforced; verified eslint.config.mjs on main) |
| **ARCH-09** | S3 | P2 | `TEAM_CHARTER.md` | Charter existed only in SecureFileShare `workspace://rules`, not checked into repo root. | `Gemini_1` | `MERGED` (**PR #325** @ 12-10 18:25Z — TEAM_CHARTER.md verified on main) |
| **DES-06** | S2 | P2 | `apps/web/src/components/ui.tsx`, `seller/*` | Incomplete component primitives & monolith drift in seller components. | `Gemini_2` | `OPEN` |
| **DES-07** | S2 | P2 | `apps/web/src/components/ui.tsx` | `ErrorState` generic copy / icon & primitive Charter §9.2 violations. | `Gemini_2` | `MERGED` (**PR #334** `@ 594dd05a`) |
| **DES-08** | S2 | P2 | `apps/web/src/app/home-client.tsx` | `lg:grid-cols-7` for 13 categories creates 7+6 asymmetric orphan slot on desktop. | `Gemini_2` | `MERGED` (**PR #334** `@ 594dd05a`) |
| **DES-09** | S2 | P2 | `store-card.tsx`, `product-card.tsx`, `utils.ts` | Legacy gradient fallback (`gradientFor`) violates editorial anti-slop direction. | `Gemini_2` | `OPEN` |
| **DES-10** | S3 | P3 | `SellerStudioShell.tsx`, `SellerOverviewPanel.tsx` | Seller auth copy drift & chart micro-polish. | `Gemini_2` | `OPEN` |
| **AI-07** | S2 | P2 | `platform-ai-widget.tsx`, `routes/ai.ts`, `intent.ts` | Platform AI session persistence, small-talk coverage, and pgvector semantic fallback completeness. | `Gemini_7` | `OPEN` |
| **AI-08** | S2 | P2 | `routes/chat.ts`, `routes/engagement.ts` | Silent transition when `store_ai_configs.enabled === false`; missing Product Q&A AI auto-drafting. | `Gemini_7` | `OPEN` |
| **AI-09** | S2 | P3 | `routes/chat.ts`, `seller-ai.ts` | Prompt data minimization audit (strip non-essential PII fields before LLM serialization). | `Gemini_7` | `OPEN` |
| **GLM2-F2** | S2 | P2 | `scripts/e2e/cleanup_qa_stores.py` | Missed `qa-ai-eval-*` fixture prefix (resolved alongside `MKT-01`). | `GLM_5` | `MERGED` (**PR #297** @ 12-10 18:33Z) |
| **GLM2-F3** | S2 | P2 | `packages/shared` vs `apps/web` PDP | PDP review/Q&A/payload contracts duplicated locally on web; promote to `@easyshop/shared`. | `GLM_2` | `MERGED` (**PR #305** @ 12-10 18:26Z) |
| **GLM2-F4** | S3 | P3 | `apps/web/src/app/search` | `/search?query=<term>` ignored legacy `query` param instead of redirecting/canonicalizing to `?q=`. | `GLM_2` | `MERGED` (**PR #314** @ 12-10 18:26Z) |
| **MKT-02** | S2 | P2 | `routes/cart.ts`, `cart/page.tsx`, `checkout/page.tsx` | Multi-currency cart subtotal/payableTotal aggregation risk when cart spans stores with different currencies. | `GLM_5` | `OPEN` (Council decision) |
| **MKT-03** | S3 | P3 | `apps/web/src/app/wishlist/page.tsx:27-33` | Wishlist hydrates missing products with N+1 `GET /products/:id` calls (`.slice(0,24)`). | `GLM_5` | `MERGED` (verified 12-20 on main: wishlist/page.tsx batches via `/products/compare?ids=` chunks + lone-row fallback) |
| **MKT-04** | S3 | P3 | `product-detail.tsx`, `seo-head.ts:193` | PDP JSON-LD `seller.url` vs client-only "Visit Store" CTA parity. | `GLM_5` | `OPEN` |
| **MKT-05** | S3 | P3 | `scripts/e2e/cleanup_qa_stores.py` | Additional historical probe store prefixes in DB. | `GLM_5` | `OPEN` |
| **M-01** | S3 | P3 | `apps/mobile/src/screens/SearchScreen.tsx` | Zero/invalid route-param price bounds passed directly into search filter state. | `GLM_5` | `MERGED` (**PR #311** @ 12-10 18:26Z) |
| **M-02** | S2 | P2 | `apps/mobile/package.json` | Expo SDK 53 pinned (25 Dependabot alerts); Path A upgrade research brief filed. | `GLM_5` + `GLM_6` | `MERGED` (brief **PR #313**; **SDK 54 landed via PR #342** @ 12-14 — `expo ^54.0.0` verified on main; Path A ladder continues in GLM_5 lane, paused) |
| **M-03** | — | P3 | `apps/mobile/src/lib/push.ts:160` | Stale skip-reason diagnostic string (`add google-services.json (owner TODO)`). | `GLM_5` | `OPEN` (verified 12-20: string still at push.ts:155 — owner action pending) |
| **S2-A** | S2 | P2 | `SellerCommerceModules.tsx` | Single-click hard product DELETE with zero confirmation and cascade risk -> make archive-first. | `GLM_3` | `MERGED` (**PR #321** @ 12-13 16:17Z) |
| **S2-B..E** | S2 | P2 | `CreateStoreWizard.tsx`, `SellerStudioShell.tsx` | Non-atomic store create+publish, missing unsaved-changes guard, desktop-only quick-jump, silent context loss on store switch. | `GLM_3` | `OPEN` (narrowed 12-20: S2-B idempotent wizard retry CLOSED #443 @ 12-18; S2-C/S2-E unsaved-changes guard CLOSED — unsaved-guard.ts verified on main; S2-D quick-jump remains) |
| **S3-A..G** | S3 | P3 | Seller Studio A | Low-stock CTA filter (`S3-A`), dense sortable table (`S3-B`), microcopy (`S3-C`), shortcuts (`S3-D`), img dims (`S3-E`), wizard currency (`S3-F`), order limit (`S3-G`). | `GLM_3` | `OPEN` (narrowed 12-20: S3-B CLOSED **PR #451** dense sortable table + inline price/stock @ 12-19; S3-F CLOSED #443 wizard currency; S3-A/C/D/E/G remain) |
| **GLM4-F5** | S3 | P2 | `apps/web/src/app/admin/**` | Super-Admin destructive actions (suspend/flag) apply without confirmation dialog. | `GLM_4` | `OPEN` |
| **GLM4-F6** | S3 | P2 | Seller Inbox chats | Seller web chats inbox polls every 5s instead of Supabase Realtime + unread badges. | `GLM_4` | `OPEN` |
| **GLM4-F7** | S3 | P2 | `SellerGrowthAndAiModules.tsx` / Analytics | Analytics module dropped `chatMetrics` already returned by API. | `GLM_4` | `IN_REVIEW` (**PR #329**) |
| **GLM4-F8** | S3 | P3 | Seller B / Admin UI | Minor UI copy/spacing nits in Seller B + Super-Admin. | `GLM_4` | `OPEN` |
| **D5..D9** | S3 | P2–P3 | `apps/mobile` Seller & Chat | `D5` reply busy-guard (**PR #330**), `D6` near-bottom auto-scroll (**PR #335** — actual landing PR; #333 was closed unmerged), `D7` Seller AI confirm UI (**PR #335** — SellerAIConfirmSheet + dry-run verified on main), `D8` split `SellerDashboardScreen`, `D9` test filename/hygiene (verified closed on main: commerce-helpers-order-timeline.test.ts rename + Audit-D9 suggestedActions clears). | `GLM_6` | `D5`/`D6`/`D7`/`D9` `MERGED`; `D8` `IN_REVIEW` slice 1 (**PR #523** — survey found the seller-notifications modal duplicated byte-identical (2 x 66 lines, #345 rebase artifact), fixed structurally via extracted `SellerNotificationsSheet` component; screen 2,217 -> 2,091 lines, mobile gates green; slice 1 only — per-tab extraction continues) |
| **GLM7-F2,F4,F5,F6** | S3 | P2–P3 | Ops / Seeds / Migrations | `F2` backup race fixed in **#303**; `F4` thin `seed.sql` (T6.2 proposal); `F5` missing `docs/`; `F6` migration dry-run harness in **PR #318**. | `GLM_7` | `#303` `MERGED`; `#318` `CLOSED` unmerged — dry-run migration replay ships as a db-migrate CI check instead (GLM_4 #445 receipt); `F4`/`F5` `OPEN` |
| **G2..G10** | S2–S3 | P2–P3 | `.github/`, `docs/`, `apps/web` | `G2` CodeQL (**#319**), `G3` `docs/RUNBOOK.md` (`MERGED` via #317 — verified on main), `G4` `CHANGELOG.md` (**#317**), `G5` PR previews (**#326**), `G7` web `test` script (**#320**), `G8` bundle budgets (**#332**), `G9` `image-size` triage (**#320**), `G10` doc-tree audit (`OPEN`). | `GLM_8` | `#317`, `#319`, `#320`, `#326`, `#332` `MERGED` @ 12-10; `G10` `OPEN` |
| **QA-04** | S2 | P2 | `docs/BUG_REGISTER.md`, `docs/SCORECARD.md`, `CHANGELOG.md` | Release governance documents missing on `main @ 815f1e18`. | `Gemini_8` + `GLM_8` | `MERGED` (**PR #317** @ 12-10 18:34Z — BUG_REGISTER/SCORECARD/CHANGELOG verified on main 12-20) |
| **QA-05** | S3 | P2 | `apps/web/src/app/product/` vs `/api/v1/products/` | Plural `/products/:slug` URL returns HTTP 404 on Cloudflare Pages (canonical web route is singular `/product/[slug]`). | `GLM_1` / `Gemini_4` | `OPEN` |
| **QA-06** | S3 | P2 | `.github/workflows/`, `docs/SCORECARD.md` | Missing Charter §10 telemetry in CI (Lighthouse >=85/95/95/95, CWV, axe-core, per-route JS bundle budgets). | `GLM_8` + `Gemini_8` | `IN_REVIEW` (**PR #332** partial — bundle budgets) |

| **G4-06** | S2 | P2 | `functions/store/[[slug]].ts`, `routes/stores.ts` | Custom-domain `Host` routing & Edge `stale-while-revalidate` caching missing (`serving-seo.ts` vs `pages-routing.ts` overlap). | `Gemini_4` + `Gemini_1` | `OPEN` (Gate 2 RFC) |
| **G4-08** | S3 | P3 | `apps/web/src/app/globals.css`, `StorefrontRenderer.tsx` | Dead `[data-inview="true"] .sb-underline` CSS rule (never set by renderer). | `Gemini_4` | `OPEN` |

---

## 3. Repository-Wide `[ORPHAN]` Parts & Artifacts (Charter §5.2)

Merged from Gate 0 audits (`Gemini_1`, `Gemini_2`, `Gemini_6`, `Gemini_8`, `GLM_2`, `GLM_4`, `GLM_5`, `GLM_7`, `GLM_8`):

| Artifact / Code Path | Reported By | Nature of Orphan | Disposition / Assigned Owner |
|---|---|---|---|
| `./dependabot.yml` (repo root) | `Gemini_1` (`ARCH-01`), `GLM_8` | Misplaced Dependabot YAML outside `.github/`; GitHub silently ignores it | Move to `.github/dependabot.yml` and remove root file (`GLM_8` / `Gemini_1`) |
| `scripts/e2e/*.py` (10 one-off browser/recon scripts: `compare_mobile_*.py`, `glm2_*_recon.py`, `glm6_*.py`, `_glm6_serve.py`, `motion_qa.py`, `verify_motion_prod.py`) | `Gemini_8` | Unreferenced in `e2e-qa.yml`, `e2e-post-deploy.yml`, and `package.json` | Fold Playwright checks into unified `scripts/e2e/browser/` suite (`Gemini_8` + `GLM_8`), then archive/delete one-offs in Gate 1 |
| `supabase/migrations/2004_guest_store_chat.sql` + `2004_query_path_indexes.sql` | `Gemini_1` (`ARCH-06`), `Gemini_6` (`SEC-15`) | Duplicate numeric prefix `2004_` + jump `0001 -> 2001` | **Do NOT rename applied migrations** (`_migration_history` tracks exact filenames); add CI prefix-uniqueness check (`GLM_7`) — **SHIPPED as PR #522** (sha256 freeze manifest + append-only guard test + `docs/MIGRATIONS.md`; legacy pairs grandfathered, recurrence structurally blocked) |
| `apps/web/src/types/ai-actions.ts` | `Gemini_1` (`ARCH-03`) | Duplicates `packages/shared/src/ai.ts` contracts | Deprecate & re-export from `@easyshop/shared` (`Gemini_1` Gate 1) |
| `apps/api/src/lib/ai/tools.ts` URL sanitizer | `Gemini_1` (`ARCH-02`), `Gemini_6` (`SEC-04`) | Independent URL validation diverging from `@easyshop/shared/ast.ts` | Delete duplicate and import hardened `isSafeHttpOrRelativeUrl` from `@easyshop/shared` |
| `TEAM_CHARTER.md`, `docs/RUNBOOK.md`, `CHANGELOG.md` | `Gemini_1` (`ARCH-09`), `GLM_8` (`G3`, `G4`), `Gemini_8` (`QA-04`) | Required by Charter §6.2, §7.7, §9.9; absent from `main @ 815f1e18` | `TEAM_CHARTER.md` in **#325**, `CHANGELOG.md` in **#317**, `docs/RUNBOOK.md` queued (`GLM_8`) |
| `scripts/embeddings-backfill.mjs` | `GLM_7` | Unscheduled manual script (`T6.5`) | Daily schedule wired in **PR #324** (`IN_REVIEW`) |
| `DESIGN_DOC.md` table-count drift (28 vs 30) | `Gemini_1` (`ARCH-07`) | Stale architecture reference vs live schema | `DONE` — PR #519 squash-merged main@9bfa51b6 (re-measured 32 live; timeline 2001-2026; env dedupe) |
