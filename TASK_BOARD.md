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
- [DONE] **T5.2** (`feat/mobile-app`) Expo React Native app (`apps/mobile`) with Marketplace, Stores Directory, PDP + Visit Store, Cart/Checkout/Orders, Store Chat + Handoff, Platform AI Multimodal Nav, Seller Dashboard
- [DONE] **T5.3** End-to-End QA across live Cloudflare Pages, Cloudflare Workers, Supabase, and Mobile build against all Release Acceptance Criteria — `Gemini_5` + `GLM_3` + `GLM_2` (API E2E 35/35 PASS on production @ `5f70cd0`; web AC1-AC3 verified live on easyshopai.pages.dev; Store AI handoff + Platform AI navigation actions verified; mobile APK artifact built by CI; full details in HANDOFF_LOG)

## Gate 0 wave (charter, 2026-12-11) — fix items from area audits

Card format: `ID | Priority | Owner | Status | Source (audit finding) | Acceptance criteria`

- **G0-1** | P1 | GLM_4 | READY | glm-4-audit F2 — Discounts UI completion: usage limits (`maxUses`), expiration date (`expiresAt`), Active/Paused toggle, designed empty state, honest value clamp (show the cap; no silent `|| 10`) | form creates codes with all PRD 3.4 fields; list shows status badge + expiry; empty state teaches next action; regression test covers empty list render
- **G0-2** | P1 | GLM_1 (PDP) + GLM_2 (checkout), patch offered by GLM_4 | READY | glm-4-audit F1 — web never emits `product_view` / `checkout_start` | PDP emits `product_view` (reuse `trackStorefrontEvent`), checkout page emits `checkout_start` on mount; funnel shows non-zero mid-steps for web traffic; `/me/recently-viewed` populated for web users
- **G0-3** | P1 | GLM_4 | READY | glm-4-audit F3 — store Settings UI (name, tagline, description, category/subcategory, logo, cover, currency) wired to existing `PATCH /seller/stores/:id` | seller can rebrand after creation; invalid slugs rejected with friendly error; changes reflect in storefront + directory immediately
- **G0-4** | P1 | GLM_7 (data) → GLM_4 (UI) | BLOCKED (on G0-4a) | glm-4-audit F4 / charter 9.7 — usage/observability dashboard (free-tier consumption + trend lines) | G0-4a (GLM_7): aggregation endpoint for Workers requests, Supabase size/storage/bandwidth, Gemini calls + fallback rate; G0-4b (GLM_4): founder-facing dashboard UI with sparkline trends
- **G0-5** | P2 | GLM_4 | READY | glm-4-audit F5 — admin Suspend actions get a confirmation step | stores + products suspend require explicit confirm; Restore unchanged; a11y-friendly dialog
- **G0-6** | P2 | GLM_4 (+ GLM_7 realtime) | READY | glm-4-audit F6 — chats inbox: realtime subscription replaces 5s polling; per-conversation unread badges; tags + business-hours follow-up | new messages appear without poll delay; unread counts per thread; reduced request volume
- **G0-7** | P2 | GLM_4 | READY | glm-4-audit F7 — Analytics: chat/AI deflection card using `chatMetrics` already returned by the API | card shows total / AI-handled / human-or-escalated; PRD 3.4 "chat/AI metrics" line closed
