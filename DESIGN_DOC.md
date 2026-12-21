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

## 3. Database Schema & Multi-Tenant RLS (`supabase/migrations/`)

**32 tables live** — 28 created by `0001_initial_schema.sql`, 4 added by later migrations (`order_status_events` @ 2005, `product_review_votes` @ 2006, `admin_action_log` @ 2016, `store_posts` @ 2026). No migration drops a table. Strict foreign keys, search/filter indexes, and RLS policies throughout:
- **Identity**: `profiles` (synced via `on_auth_user_created`, `sakiburrahmannnn@gmail.com` assigned `super_admin`).
- **Stores & Websites**: `stores`, `store_websites` (`draft_ast`, `published_ast`, `published_at`).
- **Catalog**: `collections`, `collection_products`, `products` (`physical` | `digital` | `service`, `wholesale_tiers`, `service_slots`, `search_vector`), `product_variants`.
- **Commerce**: `shipping_profiles`, `discounts`, `carts` (supports `user_id` or `guest_token`), `cart_items`, `orders` (idempotent via `(idempotency_key, store_id)`), `order_items`, `order_returns`, `quote_requests`, `order_status_events` (@ 2005, per-order status timeline).
- **Engagement**: `product_reviews`, `product_review_votes` (@ 2006, helpfulness), `store_reviews`, `product_qna`, `wishlists`, `store_follows`, `store_posts` (@ 2026, seller blog/news).
- **AI, Chat & Operations**: `store_ai_configs`, `chat_conversations` (`mode: ai | human | escalated`), `chat_messages`, `lead_submissions`, `store_contents`, `notifications`, `store_analytics_events`, `device_tokens`, `admin_action_log` (@ 2016, append-only audit sink).

**Migration timeline** (applied in order on top of `0001_initial_schema.sql`; filenames are the source of truth):
`0002`–`0005` stock-restore RPC + pgvector + RLS hardening + privacy grants → `2001` atomic order-writes RPC → `2002` superseded RPCs → `2003` semantic-search filters (pgvector) → `2004` guest store chat + query-path indexes (two files share the prefix — tracked as ARCH-06) → `2005` order status events (timeline) → `2006` review helpfulness votes → `2007` exact `/admin/overview` aggregates → `2008` lock admin GMV function to `public` execute → `2009` chat autostop removal → `2010`+`2010b` verified-purchase review stamps + insert reconcile guard → `2011` create-order atomicity/RLS lock + suggest trgm fallback → `2012` migration-history RLS lock + full RLS coverage sweep → `2013` restore-drill schema drop → `2014` shipping-profiles RLS scoping → `2015` admin overview daily rollups → `2016` admin action audit sink → `2017` quote `converted` status → `2018` product size guide → `2019` variants RLS scoped to parent product visibility → `2020` semantic search scoped to parent store visibility → `2021` trigger `search_path` hardening → `2022` store contact channels → `2023` store business info (address/phone/hours/social) → `2024` store map coordinates → `2025` contact-click analytics event type → `2026` store blog posts (`store_posts`).

---

## 4. Exact HTTP API Contract (`apps/api` — Base `/api/v1`)

> Regenerated from the actual route registrations in `apps/api/src/routes/*` (104 endpoints, 15 modules, all mounted flat under `/api/v1` in `src/index.ts`) — docs synced @ `6e3e8b2` (2026-12-06). When adding endpoints, update this section in the same PR.

All responses use standard envelopes:
- Success: `{ "ok": true, "data": ..., "meta"?: { "page", "limit", "total", "totalPages" } }`
- Error: `{ "ok": false, "error": { "code": "STRING_CODE", "message": "...", "details"?: ... } }`

Auth conventions: `Authorization: Bearer <supabase-jwt>` for authenticated calls; guest continuity uses `X-Guest-Token: <token>` (cart, chat). Identity resolution and RLS-scoped Supabase access happen server-side on every protected route.

### Health & Taxonomy (public)
- `GET /health` -> `{ status: "ok", timestamp }`
- `GET /keepalive` -> free-tier keep-alive probe target (GitHub Actions cron)
- `GET /taxonomy` -> the 13-category `BUSINESS_TAXONOMY`

### Marketplace, Discovery & Stores Directory (public)
- `GET /marketplace/home` -> `{ featuredStores, trendingProducts, bestSellingProducts, newArrivals, categoryCounts }`
- `GET /products` (query: `q, categoryId, subcategoryId, storeId, fulfillmentType, minPriceCents, maxPriceCents, minRating, sort, page, limit`)
- `GET /products/facets` -> live facet counts (category/subcategory/price buckets/brands) for the search UI
- `GET /search/suggest?q=` -> debounced autocomplete suggestions
- `GET /products/compare?ids=id1,id2,...` (2–4 products side-by-side)
- `GET /products/:idOrSlug` -> product + store summary + variants + reviews + Q&A + crossSellProducts
- `GET /products/:idOrSlug/related` -> cross-sell / "Frequently Bought Together" candidates (also feeds cart upsells)
- `GET /stores` (query: `q, categoryId, subcategoryId, minRating, sort, page, limit`) -> Stores Directory (matches store name, description, or product titles/brands)
- `GET /stores/:slug` -> store + published `store_website` + collections + products + store reviews + AI availability

### Public Lead Forms & Analytics (public, rate-limited)
- `POST /stores/:slug/leads` -> Lead/Contact form submission (`SubmitLeadFormSchema`), creates `lead_submissions` + seller `notifications`
- `POST /analytics/events` -> records `page_view`, `product_view`, `add_to_cart`, `checkout_start`
- `POST /analytics/track` -> storefront analytics events (`stores.ts`)

### Auth, Profile & Notifications (public where noted)
- `POST /auth/sign-up` -> server-side sign-up (Zod-validated, signup rate-limiter)
- `GET /me` -> current user profile + owned stores (requires auth)
- `PATCH /me` -> `UpdateProfileSchema`
- `POST /me/become-seller` -> upgrades profile role to `seller`
- `POST /me/device-token` -> registers Expo push token
- `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read` (require auth)

### Engagement: Wishlist, Following, Reviews, Q&A (auth required)
- `GET /me/wishlist`, `POST /me/wishlist/:productId`, `DELETE /me/wishlist/:productId`
- `GET /me/recently-viewed`
- `GET /me/following`, `POST /stores/:storeId/follow`, `DELETE /stores/:storeId/follow`
- `POST /products/:productId/reviews` (`CreateReviewSchema`), `POST /stores/:storeId/reviews` (`CreateReviewSchema`)
- `POST /products/:productId/reviews/:reviewId/votes`, `DELETE /products/:productId/reviews/:reviewId/votes` (review helpfulness votes)
- `POST /products/:productId/qna` (`CreateQnaQuestionSchema`)

### Cart, Discount Validation, Checkout, Orders, Returns & Quotes
- `GET /cart` (`Authorization: Bearer <jwt>` or `X-Guest-Token`) -> items grouped by store + server-calculated totals
- `POST /cart/items` (`AddCartItemSchema`), `PATCH /cart/items/:itemId` (`UpdateCartItemSchema`), `DELETE /cart/items/:itemId`
- `POST /cart/merge` (`MergeGuestCartSchema`, requires auth) -> merges guest cart into the authenticated cart
- `POST /discounts/validate` -> server-side promo-code validation (rate-limited bucket)
- `POST /checkout` (`CheckoutSchema`, requires auth) -> validates stock atomically via `decrement_stock_atomic`, computes authoritative prices/discounts/shipping/tax server-side, creates per-store orders idempotently with compensation rollback, unlocks digital download URLs, clears cart, notifies sellers
- `GET /orders`, `GET /orders/:orderId` (customer orders)
- `POST /orders/:orderId/cancel` (before shipment), `POST /orders/:orderId/returns` (`CreateReturnRequestSchema`)
- `POST /quotes` (`CreateQuoteRequestSchema`, B2B wholesale)

### Storefront Chat, Store AI & Human Handoff (auth OR guest token)
- `GET /stores/:storeId/chat` -> fetches or initializes the customer's (or guest's) conversation + messages
- `POST /stores/:storeId/chat/messages` (`SendChatMessageSchema`) -> appends message; if `requestHuman` is true or mode is `human`, notifies seller and switches/keeps `human` mode; otherwise invokes **Store AI** (Gemini) with store catalog + the customer's orders for that store + Store AI config rules; auto-escalates and notifies seller when uncertain.

### Platform AI (Customer Assistant; public, rate-limited)
- `POST /ai/platform` (`PlatformAIRequestSchema`: text + optional `imageBase64`) -> Gemini (multimodal when an image is provided) + live catalog/store search; returns `PlatformAIResponse` with structured `actions` (`navigate_to_product`, `navigate_to_search`, `navigate_to_stores`, `navigate_to_store`, `add_to_cart`, `open_cart`, `open_compare`); conversational small talk is guarded away from forced navigation.

### Seller Onboarding & Dashboard (auth + store-ownership verified on every route)
- `POST /stores` (`CreateStoreSchema`) -> becomes seller if needed, creates store + default `store_websites` + `store_ai_configs` + `shipping_profiles`
- `GET /seller/stores`, `PATCH /seller/stores/:storeId` (`UpdateStoreSchema`)
- `GET /seller/stores/:storeId/overview` -> KPIs, setup checklist, recent orders, live visitor count
- Products & Collections: `GET /seller/stores/:storeId/products`, `POST /seller/stores/:storeId/products`, `PATCH /seller/stores/:storeId/products/:productId`, `DELETE /seller/stores/:storeId/products/:productId`, `GET /seller/stores/:storeId/collections`, `POST /seller/stores/:storeId/collections`, `PATCH /seller/stores/:storeId/collections/:collectionId`, `DELETE /seller/stores/:storeId/collections/:collectionId`
- Orders & Returns & Quotes: `GET /seller/stores/:storeId/orders`, `PATCH /seller/stores/:storeId/orders/:orderId/status` (`UpdateOrderStatusSchema`), `GET /seller/stores/:storeId/returns`, `PATCH /seller/stores/:storeId/returns/:returnId` (`ResolveReturnRequestSchema`), `GET /seller/stores/:storeId/quotes`, `PATCH /seller/stores/:storeId/quotes/:quoteId` (`RespondQuoteRequestSchema`)
- Abandoned Carts: `GET /seller/stores/:storeId/abandoned-carts`, `POST /seller/stores/:storeId/abandoned-carts/:cartId/nudge`
- Customers & Leads: `GET /seller/stores/:storeId/customers` (per-store customers, order history, lifetime spend + `lead_submissions`), `PATCH /seller/stores/:storeId/leads/:leadId`
- Chats & Handoff: `GET /seller/stores/:storeId/chats`, `GET /seller/stores/:storeId/chats/:conversationId`, `POST /seller/stores/:storeId/chats/:conversationId/takeover`, `POST /seller/stores/:storeId/chats/:conversationId/resume-ai`, `POST /seller/stores/:storeId/chats/:conversationId/reply`
- Discounts: `GET /seller/stores/:storeId/discounts`, `POST /seller/stores/:storeId/discounts`, `PATCH /seller/stores/:storeId/discounts/:discountId`, `DELETE /seller/stores/:storeId/discounts/:discountId`
- Markets & Shipping: `GET|PUT /seller/stores/:storeId/shipping` (`UpsertShippingProfileSchema`)
- Contents & Media: `GET /seller/stores/:storeId/contents`, `POST /seller/stores/:storeId/contents`, `DELETE /seller/stores/:storeId/contents/:contentId`, `POST /seller/stores/:storeId/media` (Supabase Storage upload)
- Product Q&A answering: `POST /seller/stores/:storeId/qna/:qnaId/answer`
- Analytics & Live View: `GET /seller/stores/:storeId/analytics` (revenue timeseries, top products, conversion funnel, live visitors), `GET /seller/stores/:storeId/low-stock` (low-stock alerts)

### Visual Website Editor & Seller AI (auth + ownership)
- `GET|PUT /seller/stores/:storeId/website` (`UpdateStoreWebsiteSchema` — saves `draftAst`, optionally publishes to `publishedAst`)
- `GET|PUT /seller/stores/:storeId/ai-config` (`UpdateStoreAIConfigSchema` — Store AI persona/rules/capabilities)
- `POST /seller/stores/:storeId/ai` (`SellerAIRequestSchema`) -> Seller AI reads analytics/catalog/AST, executes tool mutations (update draft AST sections/theme, create discount, add/update product) and returns updated state

### Platform Super-Admin Console (`requireSuperAdmin` — `role === 'super_admin'`)
- `GET /admin/overview` -> total users, stores, orders, GMV, flagged reviews/Q&A
- `GET /admin/stores`, `PATCH /admin/stores/:storeId` (`AdminModerateSchema`)
- `GET /admin/products`, `PATCH /admin/products/:productId`
- `GET /admin/moderation`, `PATCH /admin/moderation/:kind/:id`
- `GET /admin/users`, `PATCH /admin/users/:userId` (role/suspension management)

---

## 5. AI Provider Abstraction (`apps/api/src/ai/`)

All Gemini calls go through an internal `AIProvider` interface (`generateStructured`, `generateMultimodal`) backed by Google AI Studio (`GEMINI_API_KEY` stored exclusively in Cloudflare Worker Secrets). No client bundle ever accesses `GEMINI_API_KEY`.
