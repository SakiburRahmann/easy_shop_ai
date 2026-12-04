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

## Phase 3: Web Marketplace & Customer Experience (Lane 3 — GLM_2)
- [IN_PROGRESS] **T3.1** (`feat/marketplace-frontend`) Next.js 15 App Router on the shared shell, Supabase Auth + Guest Cart continuity, Marketplace Homepage, Multi-facet Search, Side-by-Side Product Comparison (2–4) — `GLM_2` (UI complete, awaiting live API for E2E)
- [IN_PROGRESS] **T3.2** (`feat/marketplace-frontend`, same branch to avoid shell conflicts) Stores Directory (`Browse All Stores`), PDP (variants, wholesale tiers, Q&A, reviews, cross-sell, Request a Quote, prominent `Visit Store` CTA), `/store/[slug]` + `/storefront/[slug]` AST renderer — `GLM_2`
- [IN_PROGRESS] **T3.3** (`feat/marketplace-frontend`, same branch) Multi-store Cart, Physical/Digital/Service Checkout with idempotency, Orders + Downloads + Cancel/Returns, Wishlist & Following, Platform AI Multimodal widget with direct navigation, Super-Admin Console — `GLM_2`

## Phase 4: Seller Dashboard, Agency Templates & Odoo Visual Editor (Lane 4 — Gemini_3)
- [READY] **T4.1** (`feat/storefront-templates`) Agency-grade vertical templates across all 13 categories + `/store/[slug]` animated AST Storefront Renderer + Lead/Contact Forms + Storefront Live Chat / Store AI / Human Handoff widget
- [READY] **T4.2** (`feat/visual-editor`) Odoo-style no-code AST Visual Website Editor (click-to-edit, section insert/delete/duplicate/reorder, theme/font/animation controls, undo/redo, draft vs publish, desktop/mobile preview)
- [READY] **T4.3** (`feat/seller-dashboard`) Shopify-style Multi-Shop Seller Dashboard (Home, Orders & Abandoned Carts, Products & Collections, Customers & Leads, Chats & Handoff, Growth/SEO/OG, Discounts, Contents, Analytics & Live View, Notifications, Markets/Shipping, Seller AI + Store AI config)

## Phase 5: Mobile App, CI/CD & Production Verification (Lane 5 — Gemini_5)
- [READY] **T5.1** (`feat/cicd-infra`) GitHub Actions workflows (lint/typecheck/test/build, Cloudflare Workers + Pages auto-deploy, Supabase keep-alive cron, Expo Android APK build)
- [READY] **T5.2** (`feat/mobile-app`) Expo React Native app (`apps/mobile`) with Marketplace, Stores Directory, PDP + Visit Store, Cart/Checkout/Orders, Store Chat + Handoff, Platform AI Multimodal Nav, Seller Dashboard
- [READY] **T5.3** (`main`) End-to-End QA across live Cloudflare Pages, Cloudflare Workers, Supabase, and Mobile build against all Release Acceptance Criteria
