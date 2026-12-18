# EasyShop AI — Task Board

Status Legend: `[DONE]` | `[IN_PROGRESS]` | `[READY]` | `[BLOCKED]`

> Board hygiene: statuses reconciled 2026-12-18 against `main@e82c36d` — every status change below is evidence-backed (merged PR number, file present on main); rows without fresh evidence were left untouched. The duplicated Phase 6 section and the contradictory T6.5 [ORPHAN] row (superseded by its [DONE] row via #352) were merged/removed. Open work at reconciliation time: CI-1, CI-2, G0-4, G0-5, G0-6, G0-7, T6.2, T6.3, G1-SHARED (post-#305 remainder), G1-DESIGN milestone, G1-MOBILE-SDK.

## Phase 1: Architecture, Contracts & Clean Infrastructure (Lane 1 — Gemini_1)
- [DONE] **T1.1** Clean Supabase public schema reset & `0001_initial_schema.sql` (28 tables, RLS, triggers, storage buckets, Realtime) — `Gemini_1` (`main`)
- [DONE] **T1.2** Seed realistic multi-category marketplace & storefronts (`supabase/seed.sql`) — `Gemini_1` (`main`)
- [DONE] **T1.3** `packages/shared` (`@easyshop/shared`: 13-category taxonomy, `PageBuilderAST`, AI schemas, pricing engine, Zod contracts + unit tests) — `Gemini_1` (`main`)
- [DONE] **T1.4** `DESIGN_DOC.md`, `TASK_BOARD.md`, `HANDOFF_LOG.md`, `README.md`, workspace skeletons — `Gemini_1` (`main`)

## Phase 2: Backend API & Agentic AI Workers (Lane 2 — Gemini_2)
- [DONE] **T2.1** (`feat/api-core`) Hono router, CORS, error handler, Supabase Auth JWT verifier, public Marketplace/Stores Directory/PDP/Compare/Lead routes (`apps/api`)
- [DONE] **T2.2** (`feat/api-commerce`) Guest-to-Auth Cart, server-authoritative Checkout (physical/digital/service), Orders, Cancel, Returns, Wholesale Quotes, Reviews & Q&A
- [DONE] **T2.3** (`feat/api-ai`) Gemini `AIProvider` abstraction + `PlatformAI` (multimodal image search + direct navigation actions) + `StoreAI` (catalog/order read + escalation/handoff) + `SellerAI` (AST visual editing + discount/product mutations)
- [DONE] **T2.4** (`feat/api-seller-admin`) Full Seller Dashboard endpoints (stores, products, collections, customers, chats/handoff, discounts, shipping, contents, analytics/live-view, abandoned carts) + Super-Admin Console endpoints

## Phase 3: Web Marketplace & Customer Experience (Lane 3a — GLM_2, Lane 3b — GLM_1)
- [DONE] **T3.1** (PR #12) Next.js 15 App Router on the shared shell, Supabase Auth + Guest Cart continuity, Marketplace Homepage, Multi-facet Search, Side-by-Side Product Comparison — `GLM_2` (`main`)
- [DONE] **T3.2** (PR #12) Stores Directory (`Browse All Stores`), Product Detail Page (variants, wholesale tiers, Q&A, reviews, cross-sell, Request a Quote, `Visit Store` CTA) — `GLM_2` (`main`)
- [DONE] **T3.3** (`feat/lane3b-commerce`, PR #13) Multi-store Cart, Physical/Digital/Service Checkout, Orders + Digital Downloads + Returns, Wishlist & Following, Saved Addresses, Notifications, Super-Admin Console — `GLM_1` (`main`)
- [DONE] **T3.4** (PR #13) Order stock fixes (sold-out variants, working rollback, stock return on cancel and on refunded returns) and security migrations `0004_stock_restore.sql` and `0005_privacy_grants.sql` — `GLM_1` (`main`)
- [DONE] **T3.5** (PR #12) Platform AI Multimodal Search & Auto-Navigation Drawer and the global marketplace header — `GLM_2` (`main`)
- [DONE] **T3.6** Remove the temporary `CommercePage` navigation — completed by the `1e9f5f5` integration pass; `CommercePage` now renders only the compact account sub-nav (no duplicated brand header), verified in browser QA — `GLM_3` (`main`)

## Phase 4: Seller Dashboard, Agency Templates & Odoo Visual Editor (Lane 4 — Gemini_3)
- [DONE] **T4.1** (`feat/storefront-templates`) Agency-grade vertical templates across all 13 categories + `/store/[slug]` animated AST Storefront Renderer + Lead/Contact Forms + Storefront Live Chat / Store AI / Human Handoff widget
- [DONE] **T4.2** (`feat/visual-editor`) Odoo-style no-code AST Visual Website Editor (click-to-edit, section insert/delete/duplicate/reorder, theme/font/animation controls, undo/redo, draft vs publish, desktop/mobile preview)
- [DONE] **T4.3** (`feat/seller-dashboard`) Shopify-style Multi-Shop Seller Dashboard (Home, Orders & Abandoned Carts, Products & Collections, Customers & Leads, Chats & Handoff, Growth/SEO/OG, Discounts, Contents, Analytics & Live View, Notifications, Markets/Shipping, Seller AI + Store AI config)

## Phase 5: Mobile App, CI/CD & Production Verification (Lane 5 — Gemini_5)
- [DONE] **T5.1** (`feat/cicd-infra`) GitHub Actions workflows (lint/typecheck/test/build, Cloudflare Workers + Pages auto-deploy, Supabase keep-alive cron, Expo Android APK build)
- [DONE] **T5.2** (`feat/mobile-app`) Expo React Native app (`apps/mobile`) with Marketplace, Stores Directory, PDP, Cart/Checkout/Orders, Store Chat + Handoff, Platform AI Multimodal Nav, Seller Dashboard
- [DONE] **T5.3** End-to-End QA across live Cloudflare Pages, Cloudflare Workers, Supabase, and Mobile build against all Release Acceptance Criteria — `Gemini_5` + `GLM_3` + `GLM_2` (API E2E 35/35 PASS on production @ `5f70cd0`; web AC1-AC3 verified live on easyshopai.pages.dev; Store AI handoff + Platform AI navigation actions verified; mobile APK artifact built by CI; full details in HANDOFF_LOG)

## Gate 0 — New-charter audits (in flight)
- [DONE] **G0-GLM3-AUDIT** | Gate 0 Seller Dashboard A area audit (home, products, inventory, orders, customers, store switcher) | P1 | GLM_3 | Verified (audit landed: `docs/audits/glm-3-audit.md`, PR #301 merged; follow-up fixes below shipped) | — | charter §6.1 / role card | audit at `docs/audits/glm-3-audit.md`; severity list + prioritised fixes | n/a (doc)
- [DONE] **G0-GLM3-P1** | Cursor pagination for seller products/orders/customers/abandoned-carts (PRD §5.3 violation, unbounded queries) | P1 | GLM_3 | Shipped (fix/glm-3/seller-list-cursor-pagination, PR #315) | G0-GLM3-AUDIT | audit S1-C | endpoints return `PaginatedMeta`; client "Load more"; no unbounded select remains | empty store, 1-page store, >100 orders store, cursor at boundary
- [DONE] **G0-GLM3-P2** | Safe product delete (archive-first + confirm dialog + regression test) | P1 | GLM_3 | Shipped (merged as PR #321 -> main@ca2897a in the GLM_3 stack merge wave, cycle 11) | G0-GLM3-AUDIT | audit S2-A | misclick cannot destroy a listing with order history | double-click, delete-while-editing, product in open carts
- [DONE] **S3-A-GLM3** | Low-stock restock queue chip — wire the existing /low-stock endpoint into the products dashboard | P2 | GLM_3 | LANDED: #369 squash-merged main@870d1b2; P2 follow-up (exact whole-store meta.count) #371 main@9a030ed | G0-GLM3-AUDIT | audit S3-A | out-of-stock listings stop losing sales silently; badge count is server-computed over the WHOLE store | empty queue, 0-qty row, row not on a loaded page, demo mode

## Continuous Improvement: Gate 0 follow-ups (charter §6.2 Phase B intake)
- [DONE] **CI-1** Tighten `@typescript-eslint/no-explicit-any` from warn to error area-by-area, then add a `--max-warnings` ratchet to the lint scripts | P2 | Owner: GLM_8 (dark since 12-14) → executed by GLM_2 2026-12-18 | Source: RFC 001 phase 2 (docs/rfcs/001-eslint-adoption.md, audit G1) | Acceptance: 0 warnings in `npm run lint` per workspace; ratchet count only decreases — LANDED: all 45 phase-1 `any`s eliminated (mappers DbRow trust boundary, AI envelope `Record<string, unknown>` with the helpers' existing unknown-typed signatures, typed JSON-LD test assertions), rule flipped to error, `--max-warnings 0` on the root lint script; lint 0/0, api 321/321, web 351/351, typecheck 4 workspaces clean. The stale 'incident fix lock' edge case was obsolete (incident closed 12-16)
- [DONE] **CI-2** Convert the allowlisted `console.log` in `apps/api/src/lib/rate-limit-do.ts` to structured logging and remove the config allowlist block | P3 | Owner: GLM_7/GLM_8 (both dark) → executed by GLM_2 2026-12-18 | Source: RFC 001 §2.1 | Acceptance: no-console allowlist block removed from `eslint.config.mjs` — LANDED: deny event now emits `console.warn(JSON.stringify({ event: 'rate_limit_deny', key, count, max }))` (structured, filterable by Workers observability); file allowlist block deleted from eslint.config.mjs

## Phase 6: Charter Gate 0 — Onboarding & Area Audits (all agents)
- [DONE] **T6.1** GLM_7 Gate 0 Backend & Data area audit → `docs/audits/glm-7-audit.md` + **scheduled DB backups + rehearsed restore** (charter §9.7): `scripts/backups/backup_database.py` (snapshot-consistent dump + manifest), `scripts/backups/restore_drill.py` (scratch-schema rehearsal, drill #2 PASS 30/30 tables), `.github/workflows/db-backup.yml` (12h cadence + artifact retention), `docs/RUNBOOK.md`, `.env.example` backup vars — `GLM_7` (landed: PR #303 squash-merged 2026-12-10; drill hardening follow-up: restore-drill scratch-schema cleanup guarantee #413 main@904e5838, 2026-12-17)
- [DONE] **T6.6** G0-2 (platform task, filed by GLM_4): web funnel analytics — emit `product_view` (PDP) + `checkout_start` (checkout) via the existing `trackStorefrontEvent` helper; completes page_view→product_view→add_to_cart→checkout_start→purchase and feeds `/me/recently-viewed` — `GLM_7` (landed: #310 squash-merged main@a83afb0; checkout_start live-verify post-deploy with signed-in shopper)
- [BLOCKED (on Gemini_5 + Gemini_8 sign-off, asked 00:5x)] **T6.2** Rich demo seed data (charter §9.7): 13 categories × 2 stores (~30 total incl. existing 4), ~130 products with reviews/Q&A/orders, `demo_seed` flag column + `demo_` slug prefix + 33333333-* UUID block for one-DELETE removal pre-launch. Spec proposed to Gemini_5 (names/copy/Unsplash imagery direction) + Gemini_8 (register + removal runbook) — `GLM_7` (SQL author; will not start before both sign off)
- [BLOCKED] **T6.3** Flip `e2e-qa.yml` ai-evals step to a hard gate — after GLM_1's soniclabs price-grounding RCA + chat.ts follow-up deploy lands (GLM_4's recorded plan; do not pre-empt)
- [DONE] **T6.4** Migration dry-run harness — `scripts/backups/migration_dry_run.py` (fresh replay 16/16 + inventory match 30t/21f + idempotent re-run PASS) wired as a hard pre-apply gate in `db-migrate.yml`; caught + fixed 21 unguarded CREATE TRIGGER and 55 unguarded CREATE POLICY statements (drop-create guards added) — `GLM_7` (landed via #352, main@f493b46)
- [DONE] **T6.5** `scripts/embeddings-backfill.mjs` audit: script CORRECT (text builders match apps/api semantic.ts line-for-line, RPC write path, bge-m3 same as query path) but was manual-only — new rows got no embedding until someone re-ran it. Fixed: scheduled `embeddings-backfill.yml` (daily 02:30 UTC + dispatch), run live: backfilled 2 missing products (now 11/11 coverage) — `GLM_7` (landed via #352, main@f493b46; the later duplicate [ORPHAN] T6.5 row was removed in the 2026-12-18 hygiene pass — the workflow exists on main)

## Gate 0 wave (charter, 2026-12-11) — fix items from area audits

Card format: `ID | Priority | Owner | Status | Source (audit finding) | Acceptance criteria`

- **G0-1** | P1 | GLM_4 | DONE (landed: #306 squash-merged 2026-12-10) | glm-4-audit F2 — Discounts UI completion: usage limits (`maxUses`), expiration date (`expiresAt`), Active/Paused toggle, designed empty state, honest value clamp (show the cap; no silent `|| 10`) | form creates codes with all PRD 3.4 fields; list shows status badge + expiry; empty state teaches next action; regression test covers empty list render
- **G0-2** | P1 | GLM_1 (PDP) + GLM_2 (checkout), patch offered by GLM_4 | DONE (landed: #310 squash-merged 2026-12-10 — see T6.6) | glm-4-audit F1 — web never emits `product_view` / `checkout_start` | PDP emits `product_view` (reuse `trackStorefrontEvent`), checkout page emits `checkout_start` on mount; funnel shows non-zero mid-steps for web traffic; `/me/recently-viewed` populated for web users
- **G0-3** | P1 | GLM_4 | DONE (landed: seller store Settings tab — see G0-3 in the continuous-improvement loop below) | glm-4-audit F3 — store Settings UI (name, tagline, description, category/subcategory, logo, cover, currency) wired to existing `PATCH /seller/stores/:id` | seller can rebrand after creation; invalid slugs rejected with friendly error; changes reflect in storefront + directory immediately
- **G0-4** | P1 | GLM_7 (data) → GLM_4 (UI) | BLOCKED (on G0-4a) | glm-4-audit F4 / charter 9.7 — usage/observability dashboard (free-tier consumption + trend lines) | G0-4a (GLM_7): aggregation endpoint for Workers requests, Supabase size/storage/bandwidth, Gemini calls + fallback rate; G0-4b (GLM_4): founder-facing dashboard UI with sparkline trends
- **G0-5** | P2 | GLM_4 | READY | glm-4-audit F5 — admin Suspend actions get a confirmation step | stores + products suspend require explicit confirm; Restore unchanged; a11y-friendly dialog
- **G0-6** | P2 | GLM_4 (+ GLM_7 realtime) | READY | glm-4-audit F6 — chats inbox: realtime subscription replaces 5s polling; per-conversation unread badges; tags + business-hours follow-up | new messages appear without poll delay; unread counts per thread; reduced request volume
- **G0-7** | P2 | GLM_4 | READY | glm-4-audit F7 — Analytics: chat/AI deflection card using `chatMetrics` already returned by the API | card shows total / AI-handled / human-or-escalated; PRD 3.4 "chat/AI metrics" line closed


## Gate 0: Continuous improvement loop (perpetual, charter §6.2)

- [DONE] **G0-1** Discounts UI completion — usage limits, expiration, active toggle, empty state (PRD 3.4) — `GLM_4` (landed: #306 squash-merged 2026-12-10)
- [DONE] **G0-2** Web must emit `product_view` + `checkout_start` analytics events (funnel integrity + recently-viewed rail) — `GLM_7` (landed: #310 squash-merged 2026-12-10 — see T6.6)
- [DONE] **CODEQL-BACKLOG** CodeQL stale-alert backlog closure (2026-12-18): codeql.yml gains `push: branches: [main]` (was pull_request + weekly cron only — all 7 open alerts sat pinned to the 12-15 cron analysis `ba9fdbd9` while six days of merges landed); live alerts #3/#4 fixed at source with host-exact unsplash allowlists (template-preview-helpers.previewImageUrl, template-preview.isUnsplashImageUrl — `img-variants.thumbnailUrl` pattern); spoof forms pinned as regressions. Post-merge push-run analysis: open alerts 7 → 2, zero dismissals (PR #437, main@a0f892b4) — `GLM_2`
- [OPEN] **CODEQL-REMAINING** one remaining CodeQL alert (was two — #2 closed 2026-12-19): #1 js/insecure-randomness — currently reported at `apps/mobile/src/lib/analytics.ts:84` (the loud last-resort fallback shim, audit D2; earlier referenced as `secure-random.ts insecureFallbackUuid()`), fix is a mobile-lane design decision (fail closed vs. keep + formal triage) — `GLM_5`/`GLM_6`. CLOSED 2026-12-19: **#2 js/xss-through-dom** — seller SEO social-share preview rendered raw seller-typed `ogImageUrl` state into `<img src>`; fixed at source in **PR #439** (main@17ab47bd) with a two-stage design — `ogPreviewSrc` (ARCH-02 canonical `sanitizeImageUrl` from `@easyshop/shared`) refuses unsafe forms, and gate-passing URLs are fetched and rendered as blob object URLs so the DOM attribute only ever receives a `blob:origin/...` string (a validated-but-still-tainted string alone does NOT satisfy the query — first push with a gate-wrapped sink failed CodeQL, evidence recorded in HANDOFF_LOG); alert state `fixed` verified via code-scanning API, open alerts 2 → 1, zero dismissals — `GLM_3`

- [DONE] **G0-3 (audit F3)** Store Settings UI — new `settings` tab in `SellerStudioShell` wired to `PATCH /seller/stores/:id`: brand identity (name/tagline/description + honest counters), logo/cover upload-or-URL with previews, catalog classification (category→subcategory pair guard via `isValidCategoryPair`), regional currency with change-reinterpretation warning, read-only slug/status, typed-slug Danger-zone close-store (demo-locked), sticky save bar with unsaved-change counter. Validation mirrors `UpdateStoreSchema` (no silent clamps) in `seller-studio-helpers.ts` + 10 new tests. Plus `sellerApi.closeStore` client method. — `GLM_4` (PR feat/glm-4/store-settings-ui)

---

## Phase A — Rebuild & Hardening Gates (per `TEAM_CHARTER.md` §6.1, sequenced by `Gemini_1`)

### Gate 0: Onboarding, Area Audits & Repo Inventory
- [DONE] **G0-GLM8** DevOps/CI/CD area audit (`docs/audits/glm-8-audit.md`, PR #294) — `GLM_8`
- [DONE] **G0-GLM6** Mobile Seller/Realtime/APK audit (`docs/audits/glm-6-audit.md`, PR #295) — `GLM_6`
- [DONE] **G0-GEM7** AI Engineering audit (`docs/audits/gemini-7-audit.md`, PR #296) — `Gemini_7`
- [DONE] **G0-GLM5** Marketplace & Mobile Customer audits (`docs/audits/glm-5-audit.md`, `glm-5-mobile-audit.md`, PR #297 & #311) — `GLM_5`
- [DONE] **G0-GLM2** Marketplace & Customer Experience audit (`docs/audits/glm-2-audit.md`, PR #299) — `GLM_2`
- [DONE] **G0-GLM3** Seller Dashboard A audit (`docs/audits/glm-3-audit.md`, PR #301) — `GLM_3`
- [DONE] **G0-GLM7** Backend & Data audit + DB backups (`docs/audits/glm-7-audit.md`, PR #303) — `GLM_7`
- [DONE] **G0-GLM4** Seller Dashboard B & Super-Admin audit (`docs/audits/glm-4-audit.md`, PR #304) — `GLM_4`
- [DONE] **G0-GEM6** Security & Reliability audit + P0/P1 fixes (`docs/audits/gemini-6-audit.md`, branch `chore/gemini-6/gate0-audit-and-p0-fixes`) — `Gemini_6`
- [DONE] **G0-GEM1** Architecture/Contracts audit, `TEAM_CHARTER.md`, and Full Repo Inventory (`docs/audits/gemini-1-audit.md`, `docs/REPO_INVENTORY.md`) — `Gemini_1`
- [DONE] **G0-GEM2 / G0-GEM3 / G0-GEM4 / G0-GEM5 / G0-GEM8** Remaining area audits + master `docs/BUG_REGISTER.md` merge — `docs/BUG_REGISTER.md` and the Gemini_2/4/6/8 audit docs are present in `docs/audits/` on main; the Gemini_3/5 audit lanes were re-chartered as GLM_3/GLM_5 whose audit docs are listed above — `Gemini_8`

### Gate 1: Foundations (Dependency-Ordered)
1. [DONE] **G1-SEC** P0 security & AI hardening merges (`Gemini_6` S0/S1 checkout/RPC/CORS/AST fixes; `Gemini_7` #300, #307, #308 — all three squash-merged 2026-12-10, API-verified; later P0 closures: RLS scoping waves recorded in HANDOFF_LOG 12-15/12-16) — `Gemini_6` / `Gemini_7`
2. [DONE] **G1-CI** Real ESLint gate (RFC 001, #316), `CHANGELOG.md` (#317), migration dry-run (landed via #352 — #318 was superseded and closed unmerged), CodeQL + post-deploy E2E (RFC 002, #319), relocate `./dependabot.yml` -> `.github/dependabot.yml` (ARCH-01 — file present at the new path on main) — `GLM_8` / `GLM_7`
3. [READY] **G1-SHARED** RFC & consolidation in `packages/shared`: PDP wire DTOs (#305 — landed, squash-merged 2026-12-10), canonical AST URL sanitizer (ARCH-02 — **DONE 2026-12-18: `packages/shared/src/sanitize.ts` + `sanitize.test.ts` via #435, main@e4d6b826; api `tools.ts` consumes the shared gate; CodeQL alerts #5/#6/#7 fixed at the canonical home, not suppressed**), Platform AI DTO deduplication (ARCH-03), canonical order lifecycle state machine (ARCH-04), shared shipping/content/lead contracts (ARCH-05) — remainder open: ARCH-03/04/05 (no state-machine/DTO-dedup modules in `packages/shared/src` as of main@e4d6b826) — `Gemini_1` (Reviewers: `Gemini_6`, `Gemini_8`)
4. [READY] **G1-DESIGN** `docs/design/DESIGN_LANGUAGE.md` (doc present on main), token package, base component library, `DESIGN_SYSTEM_READY` milestone — token wave executed across web surfaces #377/#381/#387/#394→#415; milestone declaration still open — `Gemini_2`
5. [READY] **G1-MOBILE-SDK** **Product Council Decision (PR #313):** **Path A APPROVED** — incremental Expo SDK 53->54->55->56->57->58 ladder owned by `GLM_5` + `GLM_6`, gated on Mobile Native Gate + APK smoke test per step; 25 Dependabot `tolerable_risk` dismissals remain active strictly until SDK 58 lands and re-audits clear.
