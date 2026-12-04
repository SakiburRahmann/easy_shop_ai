# EasyShop AI — System Architecture & Engineering Design Document

## 1. Architecture Overview (100% Free-Tier Compliant)

EasyShop AI is a unified Web + Mobile hybrid marketplace, multi-shop seller dashboard, no-code visual website builder, and full-workflow Agentic AI platform built on zero-cost infrastructure:

- **Monorepo**: `npm` workspaces (`packages/shared`, `apps/api`, `apps/web`, `apps/mobile`).
- **Web Frontend (`apps/web`)**: Next.js 15+ (App Router, strict TypeScript, Tailwind CSS) exported statically (`output: 'export'`) and hosted on **Cloudflare Pages** (`easyshopai.pages.dev`) with lightweight Cloudflare Pages Functions for Open Graph social-share meta injection on `/store/[slug]` and `/product/[slug]`.
- **Backend API & AI Proxy (`apps/api`)**: Stateless **Cloudflare Workers** (`easyshop-api.easyshop-api.workers.dev`) using Hono + `@easyshop/shared` Zod validation + Supabase REST/PostgREST client + server-side **Google AI Studio (Gemini API)** provider abstraction.
- **Database, Auth, Realtime & Storage (Supabase)**:
  - PostgreSQL (`svalsqonflrvtmvrnafa.supabase.co`) with Row Level Security (RLS), atomic stock decrement RPC, generated full-text `tsvector` indexes, and aggregate triggers.
  - Supabase Auth (JWT verified server-side on protected API routes).
  - Supabase Realtime (`chat_messages`, `chat_conversations`, `notifications`, `orders`).
  - Supabase Storage (`store-assets`, `product-media`, `chat-attachments`). Zero Cloudflare R2 usage.
- **Mobile App (`apps/mobile`)**: Expo / React Native (`apps/mobile`) sharing `@easyshop/shared` contracts and connecting to the exact same `apps/api` + Supabase backend.

---

## 2. Shared Contracts (`@easyshop/shared`)

All validation, taxonomy, pricing rules, AI tool schemas, and storefront AST schemas live in `packages/shared/src`:
- `taxonomy.ts`: Exact 13 business categories & subcategories (`BUSINESS_TAXONOMY`).
- `ast.ts`: `PageBuilderASTSchema` (theme tokens, header, footer, multi-page `pages[]`, 14 safe `PageSection` types, animations, URL sanitization preventing `javascript:` XSS).
- `ai.ts`: Structured schemas for `PlatformAI` navigation actions, `StoreAI` escalation/action proposals, and `SellerAI` AST/catalog mutations.
- `pricing.ts`: Authoritative server-side unit price (variant + wholesale tier), discount code, shipping threshold, and tax computation (`calculateStoreCheckoutTotals`).
- `schemas.ts` & `types.ts`: Request/response Zod schemas and TypeScript DTOs.

---

## 3. Database Schema & Multi-Tenant RLS (`supabase/migrations/0001_initial_schema.sql`)

28 tables with strict foreign keys, search/filter indexes, and RLS policies:
- **Identity**: `profiles` (synced via `on_auth_user_created`, `sakiburrahmannnn@gmail.com` assigned `super_admin`).
- **Stores & Websites**: `stores`, `store_websites` (`draft_ast`, `published_ast`, `published_at`).
- **Catalog**: `collections`, `collection_products`, `products` (`physical` | `digital` | `service`, `wholesale_tiers`, `service_slots`, `search_vector`), `product_variants`.
- **Commerce**: `shipping_profiles`, `discounts`, `carts` (supports `user_id` or `guest_token`), `cart_items`, `orders` (idempotent via `(idempotency_key, store_id)`), `order_items`, `order_returns`, `quote_requests`.
- **Engagement**: `product_reviews`, `store_reviews`, `product_qna`, `wishlists`, `store_follows`.
- **AI, Chat & Operations**: `store_ai_configs`, `chat_conversations` (`mode: ai | human | escalated`), `chat_messages`, `lead_submissions`, `store_contents`, `notifications`, `store_analytics_events`, `device_tokens`.

---

## 4. Exact HTTP API Contract (`apps/api` — Base `/api/v1`)

All responses use standard envelopes:
- Success: `{ "ok": true, "data": ..., "meta"?: { "page", "limit", "total", "totalPages" } }`
- Error: `{ "ok": false, "error": { "code": "STRING_CODE", "message": "...", "details"?: ... } }`

### Health & Public Marketplace
- `GET /api/v1/health` -> `{ status: "ok", timestamp }`
- `GET /api/v1/taxonomy` -> `BUSINESS_TAXONOMY`
- `GET /api/v1/marketplace/home` -> `{ featuredStores, trendingProducts, bestSellingProducts, newArrivals, categoryCounts }`
- `GET /api/v1/products` (query: `q, categoryId, subcategoryId, storeId, fulfillmentType, minPriceCents, maxPriceCents, minRating, sort, page, limit`)
- `GET /api/v1/products/compare?ids=id1,id2,...` (2–4 products side-by-side)
- `GET /api/v1/products/:idOrSlug` -> product + store summary + variants + reviews + Q&A + crossSellProducts
- `GET /api/v1/stores` (query: `q, categoryId, subcategoryId, minRating, sort, page, limit`) -> Stores Directory (matches store name, description, or product titles/brands)
- `GET /api/v1/stores/:slug` -> store + published `store_website` + collections + products + store reviews + AI availability
- `POST /api/v1/stores/:slug/leads` -> public Lead/Contact form submission (`SubmitLeadFormSchema`), creates `lead_submissions` + seller `notifications`
- `POST /api/v1/analytics/events` -> records `page_view`, `product_view`, `add_to_cart`, `checkout_start`

### Auth, Profile, Wishlist & Follows (Authenticated unless noted)
- `GET /api/v1/me` -> current user profile + owned stores
- `PATCH /api/v1/me` -> `UpdateProfileSchema`
- `GET /api/v1/me/notifications`, `POST /api/v1/me/notifications/:id/read`
- `GET /api/v1/me/wishlist`, `POST /api/v1/me/wishlist/:productId`, `DELETE /api/v1/me/wishlist/:productId`
- `GET /api/v1/me/following`, `POST /api/v1/stores/:storeId/follow`, `DELETE /api/v1/stores/:storeId/follow`
- `POST /api/v1/me/device-tokens` -> registers Expo push token

### Cart, Checkout, Orders, Returns & Quotes
- `GET /api/v1/cart` (uses `Authorization: Bearer <jwt>` or `X-Guest-Token: <token>`) -> items grouped by store + calculated totals
- `POST /api/v1/cart/items` (`AddCartItemSchema`)
- `PATCH /api/v1/cart/items/:itemId` (`UpdateCartItemSchema`)
- `DELETE /api/v1/cart/items/:itemId`
- `POST /api/v1/cart/merge` (`MergeGuestCartSchema`, requires auth) -> merges guest cart into authenticated user cart
- `POST /api/v1/checkout` (`CheckoutSchema`, requires auth) -> validates stock atomically via `decrement_stock_atomic`, computes authoritative prices/discounts/shipping/tax server-side, creates per-store orders idempotently, unlocks digital download URLs, clears cart, notifies sellers
- `GET /api/v1/orders` (customer orders)
- `GET /api/v1/orders/:orderId`
- `POST /api/v1/orders/:orderId/cancel` (before shipment)
- `POST /api/v1/orders/:orderId/returns` (`CreateReturnRequestSchema`)
- `POST /api/v1/quotes` (`CreateQuoteRequestSchema`)
- `POST /api/v1/products/:productId/reviews` (`CreateReviewSchema`)
- `POST /api/v1/stores/:storeId/reviews` (`CreateReviewSchema`)
- `POST /api/v1/products/:productId/qna` (`CreateQnaQuestionSchema`)

### Storefront Chat, Store AI & Human Handoff (Auth Required)
- `GET /api/v1/stores/:storeId/chat` -> fetches or initializes customer's conversation + messages
- `POST /api/v1/stores/:storeId/chat/messages` (`SendChatMessageSchema`) -> appends customer message; if `requestHuman` is true or mode is `human`, notifies seller and switches/keeps `human` mode; otherwise invokes **Store AI** (Gemini API) with store catalog + customer's orders for that store + Store AI config rules; auto-escalates and notifies seller if uncertain.

### Platform AI (Customer Assistant)
- `POST /api/v1/ai/platform` (`PlatformAIRequestSchema`: text + optional `imageBase64`) -> queries Gemini (multimodal if image provided) + searches live catalog/stores, returns `PlatformAIResponse` with structured `actions` (`navigate_to_product`, `navigate_to_search`, `navigate_to_stores`, `navigate_to_store`, `add_to_cart`, `open_cart`, `open_compare`).

### Seller Dashboard, Visual Editor & Seller AI (Auth + Store Ownership Verified)
- `POST /api/v1/stores` (`CreateStoreSchema`) -> upgrades profile to `seller` if needed, creates store + default `store_websites` + `store_ai_configs` + `shipping_profiles`
- `GET /api/v1/seller/stores` -> all stores owned by current user
- `PATCH /api/v1/seller/stores/:storeId` (`UpdateStoreSchema`)
- `GET /api/v1/seller/stores/:storeId/overview` -> KPIs, setup checklist, recent orders, live active visitor count
- `GET /api/v1/seller/stores/:storeId/products`, `POST ...`, `PATCH .../:productId`, `DELETE .../:productId`
- `GET /api/v1/seller/stores/:storeId/collections`, `POST ...`, `PATCH .../:collectionId`, `DELETE .../:collectionId`
- `GET /api/v1/seller/stores/:storeId/orders`, `PATCH .../:orderId/status` (`UpdateOrderStatusSchema`)
- `GET /api/v1/seller/stores/:storeId/returns`, `PATCH .../:returnId` (`ResolveReturnRequestSchema`)
- `GET /api/v1/seller/stores/:storeId/quotes`, `PATCH .../:quoteId` (`RespondQuoteRequestSchema`)
- `GET /api/v1/seller/stores/:storeId/abandoned-carts`, `POST .../:cartId/nudge`
- `GET /api/v1/seller/stores/:storeId/customers` (per-store customers, order history, lifetime spend + `lead_submissions`)
- `PATCH /api/v1/seller/stores/:storeId/leads/:leadId`
- `GET /api/v1/seller/stores/:storeId/chats`, `GET .../:conversationId`, `POST .../:conversationId/takeover`, `POST .../:conversationId/resume-ai`, `POST .../:conversationId/reply`
- `GET /api/v1/seller/stores/:storeId/discounts`, `POST ...`, `PATCH .../:discountId`, `DELETE .../:discountId`
- `GET /api/v1/seller/stores/:storeId/shipping`, `PUT ...` (`UpsertShippingProfileSchema`)
- `GET /api/v1/seller/stores/:storeId/contents`, `POST ...`, `DELETE .../:contentId`
- `GET /api/v1/seller/stores/:storeId/website`, `PUT ...` (`UpdateStoreWebsiteSchema` — saves `draftAst` and optionally publishes to `publishedAst`)
- `GET /api/v1/seller/stores/:storeId/ai-config`, `PUT ...` (`UpdateStoreAIConfigSchema`)
- `POST /api/v1/seller/stores/:storeId/ai` (`SellerAIRequestSchema`) -> Seller AI reads analytics/catalog/AST, executes tool mutations (update draft AST sections/theme, create discount, add/update product) and returns updated state
- `GET /api/v1/seller/stores/:storeId/analytics` -> revenue timeseries, top products, conversion funnel, live visitors

### Platform Super-Admin Console (`role === 'super_admin'`)
- `GET /api/v1/admin/overview` -> total users, stores, orders, GMV, flagged reviews/Q&A
- `GET /api/v1/admin/stores`, `PATCH /api/v1/admin/stores/:storeId` (`AdminModerateSchema`)
- `GET /api/v1/admin/products`, `PATCH /api/v1/admin/products/:productId`
- `GET /api/v1/admin/moderation`, `PATCH /api/v1/admin/moderation/:kind/:id`

---

## 5. AI Provider Abstraction (`apps/api/src/ai/`)

All Gemini calls go through an internal `AIProvider` interface (`generateStructured`, `generateMultimodal`) backed by Google AI Studio (`GEMINI_API_KEY` stored exclusively in Cloudflare Worker Secrets). No client bundle ever accesses `GEMINI_API_KEY`.
