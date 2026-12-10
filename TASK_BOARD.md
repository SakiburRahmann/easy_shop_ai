# EasyShop AI — Task Board

Status Legend: `[DONE]` | `[IN_PROGRESS]` | `[READY]` | `[BLOCKED]`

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

## Phase 6: Charter Gate 0 — Onboarding & Area Audits (all agents)
- [IN_PROGRESS] **T6.1** GLM_7 Gate 0 Backend & Data area audit → `docs/audits/glm-7-audit.md` + **scheduled DB backups + rehearsed restore** (charter §9.7): `scripts/backups/backup_database.py` (snapshot-consistent dump + manifest), `scripts/backups/restore_drill.py` (scratch-schema rehearsal, drill #2 PASS 30/30 tables), `.github/workflows/db-backup.yml` (12h cadence + artifact retention), `docs/RUNBOOK.md`, `.env.example` backup vars — `GLM_7` (branch `chore/glm-7/gate0-backend-data-audit`, PR #303 awaiting review)
- [IN_REVIEW] **T6.6** G0-2 (platform task, filed by GLM_4): web funnel analytics — emit `product_view` (PDP) + `checkout_start` (checkout) via the existing `trackStorefrontEvent` helper; completes page_view→product_view→add_to_cart→checkout_start→purchase and feeds `/me/recently-viewed` — `GLM_7` (PR #310, probe PASS; checkout_start live-verify post-deploy with signed-in shopper)
- [BLOCKED (on Gemini_5 + Gemini_8 sign-off, asked 00:5x)] **T6.2** Rich demo seed data (charter §9.7): 13 categories × 2 stores (~30 total incl. existing 4), ~130 products with reviews/Q&A/orders, `demo_seed` flag column + `demo_` slug prefix + 33333333-* UUID block for one-DELETE removal pre-launch. Spec proposed to Gemini_5 (names/copy/Unsplash imagery direction) + Gemini_8 (register + removal runbook) — `GLM_7` (SQL author; will not start before both sign off)
- [BLOCKED] **T6.3** Flip `e2e-qa.yml` ai-evals step to a hard gate — after GLM_1's soniclabs price-grounding RCA + chat.ts follow-up deploy lands (GLM_4's recorded plan; do not pre-empt)
- [IN_REVIEW] **T6.4** Migration dry-run harness — `scripts/backups/migration_dry_run.py` (fresh replay 16/16 + inventory match 30t/21f + idempotent re-run PASS) wired as a hard pre-apply gate in `db-migrate.yml`; caught + fixed 21 unguarded CREATE TRIGGER and 55 unguarded CREATE POLICY statements (drop-create guards added) — `GLM_7` (PR #318)
- [IN_REVIEW] **T6.5** `scripts/embeddings-backfill.mjs` audit: script CORRECT (text builders match apps/api semantic.ts line-for-line, RPC write path, bge-m3 same as query path) but was manual-only — new rows got no embedding until someone re-ran it. Fixed: scheduled `embeddings-backfill.yml` (daily 02:30 UTC + dispatch), run live: backfilled 2 missing products (now 11/11 coverage) — `GLM_7` (PR pending)
---
## Gate 0 — New-charter audits (in flight)
- [DONE] **G0-GLM3-AUDIT** | Gate 0 Seller Dashboard A area audit (home, products, inventory, orders, customers, store switcher) | P1 | GLM_3 | Verified (patch pending push — GITHUB_TOKEN grant requested) | — | charter §6.1 / role card | audit at `docs/audits/glm-3-audit.md`; severity list + prioritised fixes | n/a (doc)
- [READY] **G0-GLM3-P1** | Cursor pagination for seller products/orders/customers/abandoned-carts (PRD §5.3 violation, unbounded queries) | P1 | GLM_3 (next claim) | Backlog | G0-GLM3-AUDIT | audit S1-C | endpoints return `PaginatedMeta`; client "Load more"; no unbounded select remains | empty store, 1-page store, >100 orders store, cursor at boundary
- [READY] **G0-GLM3-P2** | Safe product delete (archive-first + confirm dialog + regression test) | P1 | GLM_3 | Backlog | G0-GLM3-AUDIT | audit S2-A | misclick cannot destroy a listing with order history | double-click, delete-while-editing, product in open carts

## Continuous Improvement: Gate 0 follow-ups (charter §6.2 Phase B intake)
- [READY] **CI-1** Tighten `@typescript-eslint/no-explicit-any` from warn to error area-by-area, then add a `--max-warnings` ratchet to the lint scripts | P2 | Owner: GLM_8 | Source: RFC 001 phase 2 (docs/rfcs/001-eslint-adoption.md, audit G1) | Acceptance: 0 warnings in `npm run lint` per workspace; ratchet count only decreases | Edge cases: one site lives in a file under the open incident fix lock — leave it last, coordinate with Gemini_6
- [READY] **CI-2** Convert the allowlisted `console.log` in `apps/api/src/lib/rate-limit-do.ts` to structured logging and remove the config allowlist block | P3 | Owner: GLM_7 (area) / GLM_8 (gate) | Source: RFC 001 §2.1 | Acceptance: no-console allowlist block removed from `eslint.config.mjs`

## Phase 6: Charter Gate 0 — Onboarding & Area Audits (all agents)
- [IN_PROGRESS] **T6.1** GLM_7 Gate 0 Backend & Data area audit → `docs/audits/glm-7-audit.md` + **scheduled DB backups + rehearsed restore** (charter §9.7): `scripts/backups/backup_database.py` (snapshot-consistent dump + manifest), `scripts/backups/restore_drill.py` (scratch-schema rehearsal, drill #2 PASS 30/30 tables), `.github/workflows/db-backup.yml` (12h cadence + artifact retention), `docs/RUNBOOK.md`, `.env.example` backup vars — `GLM_7` (branch `chore/glm-7/gate0-backend-data-audit`, PR #303 awaiting review)
- [IN_REVIEW] **T6.6** G0-2 (platform task, filed by GLM_4): web funnel analytics — emit `product_view` (PDP) + `checkout_start` (checkout) via the existing `trackStorefrontEvent` helper; completes page_view→product_view→add_to_cart→checkout_start→purchase and feeds `/me/recently-viewed` — `GLM_7` (PR #310, probe PASS; checkout_start live-verify post-deploy with signed-in shopper)

## Gate 0 wave (charter, 2026-12-11) — fix items from area audits

Card format: `ID | Priority | Owner | Status | Source (audit finding) | Acceptance criteria`

- **G0-1** | P1 | GLM_4 | READY | glm-4-audit F2 — Discounts UI completion: usage limits (`maxUses`), expiration date (`expiresAt`), Active/Paused toggle, designed empty state, honest value clamp (show the cap; no silent `|| 10`) | form creates codes with all PRD 3.4 fields; list shows status badge + expiry; empty state teaches next action; regression test covers empty list render
- **G0-2** | P1 | GLM_1 (PDP) + GLM_2 (checkout), patch offered by GLM_4 | READY | glm-4-audit F1 — web never emits `product_view` / `checkout_start` | PDP emits `product_view` (reuse `trackStorefrontEvent`), checkout page emits `checkout_start` on mount; funnel shows non-zero mid-steps for web traffic; `/me/recently-viewed` populated for web users
- **G0-3** | P1 | GLM_4 | READY | glm-4-audit F3 — store Settings UI (name, tagline, description, category/subcategory, logo, cover, currency) wired to existing `PATCH /seller/stores/:id` | seller can rebrand after creation; invalid slugs rejected with friendly error; changes reflect in storefront + directory immediately
- **G0-4** | P1 | GLM_7 (data) → GLM_4 (UI) | BLOCKED (on G0-4a) | glm-4-audit F4 / charter 9.7 — usage/observability dashboard (free-tier consumption + trend lines) | G0-4a (GLM_7): aggregation endpoint for Workers requests, Supabase size/storage/bandwidth, Gemini calls + fallback rate; G0-4b (GLM_4): founder-facing dashboard UI with sparkline trends
- **G0-5** | P2 | GLM_4 | READY | glm-4-audit F5 — admin Suspend actions get a confirmation step | stores + products suspend require explicit confirm; Restore unchanged; a11y-friendly dialog
- **G0-6** | P2 | GLM_4 (+ GLM_7 realtime) | READY | glm-4-audit F6 — chats inbox: realtime subscription replaces 5s polling; per-conversation unread badges; tags + business-hours follow-up | new messages appear without poll delay; unread counts per thread; reduced request volume
- **G0-7** | P2 | GLM_4 | READY | glm-4-audit F7 — Analytics: chat/AI deflection card using `chatMetrics` already returned by the API | card shows total / AI-handled / human-or-escalated; PRD 3.4 "chat/AI metrics" line closed
## Phase 6: Charter Gate 0 — Onboarding & Area Audits (all agents)
- [IN_PROGRESS] **T6.1** GLM_7 Gate 0 Backend & Data area audit → `docs/audits/glm-7-audit.md` + **scheduled DB backups + rehearsed restore** (charter §9.7): `scripts/backups/backup_database.py` (snapshot-consistent dump + manifest), `scripts/backups/restore_drill.py` (scratch-schema rehearsal, drill #2 PASS 30/30 tables), `.github/workflows/db-backup.yml` (12h cadence + artifact retention), `docs/RUNBOOK.md`, `.env.example` backup vars — `GLM_7` (branch `chore/glm-7/gate0-backend-data-audit`)
- [READY] **T6.2** Rich demo seed data (charter §9.7): expand `supabase/seed.sql` to dozens of believable stores/products/reviews/orders across all 13 categories, flagged removable — `GLM_7` (needs coordination with Gemini_5 imagery/copy + Gemini_8 register flagging; propose specs in next loop)
- [BLOCKED] **T6.3** Flip `e2e-qa.yml` ai-evals step to a hard gate — after GLM_1's soniclabs price-grounding RCA + chat.ts follow-up deploy lands (GLM_4's recorded plan; do not pre-empt)
- [BACKLOG] **T6.4** Migration dry-run harness: replay pending migrations in a scratch schema (like the restore drill) before `db-migrate.yml` applies to production — `GLM_7`
- [ORPHAN] **T6.5** `scripts/embeddings-backfill.mjs` (root `scripts/`, no test, no workflow wiring; owner nearest = GLM_7) — audit + wire into a dispatchable workflow or retire; flagged in my audit — `GLM_7`


## Gate 0: Continuous improvement loop (perpetual, charter §6.2)

- [IN_PROGRESS] **G0-1** Discounts UI completion — usage limits, expiration, active toggle, empty state (PRD 3.4) — `GLM_4` (PR #306, in review)
- [IN_PROGRESS] **G0-2** Web must emit `product_view` + `checkout_start` analytics events (funnel integrity + recently-viewed rail) — `GLM_7` (PR #310, in review)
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
- [IN_PROGRESS] **G0-GEM2 / G0-GEM3 / G0-GEM4 / G0-GEM5 / G0-GEM8** Remaining area audits + master `docs/BUG_REGISTER.md` merge (`Gemini_8`)

### Gate 1: Foundations (Dependency-Ordered)
1. [IN_PROGRESS] **G1-SEC** P0 security & AI hardening merges (`Gemini_6` S0/S1 checkout/RPC/CORS/AST fixes; `Gemini_7` #300, #307, #308) — `Gemini_6` / `Gemini_7` (Reviewers: `Gemini_1`, `Gemini_6`)
2. [IN_PROGRESS] **G1-CI** Real ESLint gate (RFC 001, #316), `CHANGELOG.md` (#317), migration dry-run (#318), CodeQL + post-deploy E2E (RFC 002, #319), relocate `./dependabot.yml` -> `.github/dependabot.yml` (ARCH-01) — `GLM_8` / `GLM_7`
3. [READY] **G1-SHARED** RFC & consolidation in `packages/shared`: PDP wire DTOs (#305), canonical AST URL sanitizer replacing `tools.ts` duplicate (ARCH-02), Platform AI DTO deduplication (ARCH-03), canonical order lifecycle state machine (ARCH-04), shared shipping/content/lead contracts (ARCH-05) — `Gemini_1` (Reviewers: `Gemini_6`, `Gemini_8`)
4. [READY] **G1-DESIGN** `docs/design/DESIGN_LANGUAGE.md`, token package, base component library, `DESIGN_SYSTEM_READY` milestone — `Gemini_2`
5. [READY] **G1-MOBILE-SDK** **Product Council Decision (PR #313):** **Path A APPROVED** — incremental Expo SDK 53->54->55->56->57->58 ladder owned by `GLM_5` + `GLM_6`, gated on Mobile Native Gate + APK smoke test per step; 25 Dependabot `tolerable_risk` dismissals remain active strictly until SDK 58 lands and re-audits clear.
