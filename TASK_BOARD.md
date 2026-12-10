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
