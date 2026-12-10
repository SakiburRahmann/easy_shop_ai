# GLM_4 — Gate 0 Area Audit: Seller Dashboard B + Super-Admin

- **Owner:** GLM_4 (Frontend Engineer, Seller Dashboard B + Super-Admin; deputy for Gemini_3)
- **Reviewers per charter §4.4:** Gemini_2 (design), Gemini_8 (quality)
- **Audited at:** repo `main` @ `815f1e1`, live deployment `easyshopai.pages.dev` + API `easyshop-api.easyshop-api.workers.dev`
- **Evidence:** live probe `scripts/e2e/glm4_gate0_dashboard_b_probe.py` (38/38 PASS, crash-safe fixture sweep), local `typecheck` green (web+api+shared), `180` API + `13` shared unit tests pass, code read of every module in scope.

## Scope (charter §8 GLM_4)

Seller dashboard B surfaces and the Super-Admin console:

| Surface | Where it lives |
| --- | --- |
| Chats inbox (takeover / resume AI, escalation view) | `SellerGrowthAndAiModules.tsx` → `ChatsModule` |
| Growth/SEO/OG tools | `SellerGrowthAndAiModules.tsx` → `GrowthSeoModule` |
| Contents & media library | `SellerGrowthAndAiModules.tsx` → `ContentsModule` |
| Analytics & Live View | `SellerGrowthAndAiModules.tsx` → `AnalyticsModule` (+ `/seller/stores/:id/analytics` API) |
| Seller notifications panel | `SellerGrowthAndAiModules.tsx` → `NotificationsModule` |
| Seller AI panel UI + Store AI config | `SellerGrowthAndAiModules.tsx` → `AgenticAiModule` (+ `seller-ai.ts` routes) |
| Online Store launchpad / template switcher | `SellerGrowthAndAiModules.tsx` → `OnlineStoreModule` (co-owned Gemini_3/Gemini_5) |
| Discounts | `SellerCommerceModules.tsx` → `DiscountsModule` (+ discount routes) |
| Markets / Shipping / Tax | `SellerCommerceModules.tsx` → `MarketsShippingModule` (+ shipping routes) |
| Collections UI (inside Products module, co-owned GLM_3) | `SellerCommerceModules.tsx` → `ProductsModule` collections pane |
| Super-Admin console | `apps/web/src/app/admin/**` (overview, stores, products, moderation, users) |
| Usage / observability dashboard UI (charter 9.7) | **missing** |

## What exists (inventory)

- **Chats inbox:** real-time-ish 5s polling of the active thread, mode filters (all/escalated/human/AI) with counts, shopper + message search, escalation reason display, takeover/resume API wiring, quick canned replies, transcript with role-labelled bubbles, empty + error states. Solid.
- **Growth/SEO:** live SEO readiness score with 4 concrete checks (title length, description length, OG image, slug shape), Google snippet + social card previews, share-link copy, saves via `PATCH /seller/stores/:id` (server-authoritative).
- **Contents:** create announcement/policy/page/media entries, media upload to Supabase Storage (`uploadMediaAsset`), kind filters, search, delete, empty state, error state.
- **Analytics & Live View:** KPI cards (30d revenue, orders, conversion, AOV), 7D/full-window daily revenue bars with hover inspection, 5-step conversion funnel, top-products table with revenue share bars, live-visitor pill. Backend `GET /seller/stores/:id/analytics` correctly returns zeros for a fresh store (verified live; no 500s).
- **Notifications:** tabs (all/unread/escalations/commerce), mark-read + mark-all-read, unread badge.
- **Agentic:** Seller Assistant chat with quick prompts, applied-changes checklist, Store AI config form (persona/tone/guardrails/capabilities/FAQs/auto-escalate), saves via `PUT ai-config` (round-trip verified live).
- **Online Store:** active-theme header, live-store link, editor deep link, category-filtered template gallery with palette swatches, interactive live-preview modal (desktop/mobile, page switcher, Escape to close), apply & publish.
- **Discounts:** create %/fixed with code sanitisation, min-order, list with copy-code, delete. Server enforces: duplicate code → 400 (DB unique constraint), % > 90 → 400 (schema bound), fixed amount in cents (verified live).
- **Markets/Shipping/Tax:** profile name/region, flat rate, free-shipping threshold, delivery window, tax bps with 0–5000 clamp, local pickup, checkout calculation preview; `PUT` upsert + read-back persists (verified live).
- **Collections:** create/update/delete with product attachment (verified live end-to-end).
- **Super-Admin:** overview metrics (users/active stores/orders/GMV/flagged counts) with moderation call-out, stores (search, status filter, pagination, feature/unfeature, suspend/restore), products (search, feature, suspend/restore), moderation (3 queues × status filters, publish/hide), users (search, role filter, role change; self-role locked). **All `/admin` routes correctly 403 for plain sellers (verified live ×5) and 401 anonymous.**

## Verified live (probe evidence)

`scripts/e2e/glm4_gate0_dashboard_b_probe.py` — 38/38 PASS on production, CLEANUP=1 sweep verified (`qa-glm4-g0-*` store → draft; no catalog residue, matching the standing hygiene rule). Highlights:

- analytics empty-state zeros; ingested `page_view`/`product_view`/`checkout_start` events appear in funnel + live-visitor window; invalid `storeId` → 400
- discount duplicate → 400; % > 90 → 400; create/list/delete clean
- shipping PUT round-trip + read-back; tax > 5000 bps → 400
- contents + collections CRUD clean; ai-config PUT round-trips persona/tone/caps/faqs
- every `/admin` route → 403 for a fresh seller account

Local: `tsc --noEmit` green (web, api after building shared), API `180/180` tests, shared `13/13` tests.

## Findings (prioritised, severity per charter §7.3)

### F1 — S2 / P1 — Web never emits `product_view` or `checkout_start` analytics events

`trackStorefrontEvent` (`apps/web/src/lib/studio-api.ts:388`) supports `page_view | product_view | add_to_cart | checkout_start`, but the **web app has exactly two call sites**, both in `apps/web/src/app/store/page.tsx` (`page_view` on storefront load, `add_to_cart` on storefront add). **Zero call sites emit `product_view` or `checkout_start` anywhere in `apps/web`.** The mobile app emits both (`apps/mobile/src/screens/ProductDetailScreen.tsx:106`, `apps/mobile/src/screens/CheckoutScreen.tsx:149`).

Consequences:
- The seller Analytics funnel renders **0 for Product Views and Checkout Starts for all web traffic** — the primary surface — so the funnel chart is misleading (it also feeds `conversionRatePct` inputs and the charter-9.7 observability story).
- `/me/recently-viewed` (Etsy-style rail, `engagement.ts`) reads `product_view` rows, so **web-only shoppers get an empty recently-viewed rail** — a customer-facing feature silently degraded.

The backend is ready and verified (probe: both events accepted and counted in funnel). Fix is small and surgical: emit `product_view` from the web PDP (`apps/web/src/app/product/[slug]` — GLM_1's area) and `checkout_start` from the web checkout page (GLM_2's area), reusing the existing helper. Per charter §5.1 I am filing this as TASK_BOARD requests to the area owners + offering the exact patch, rather than editing their areas directly.

### F2 — S2 / P1 — Discounts UI is missing PRD-required controls: usage limits, expiration, active toggle, empty state

PRD 3.4 Discounts: "Promo codes (percentage/fixed, **minimum order, usage limits, expiration**)". The `DiscountDTO` and DB already carry `maxUses`, `expiresAt`, `isActive`, and the AI-created discounts path fills them — but the **manual `DiscountsModule` form only exposes code/type/value/min-order**. Missing:
- usage limits (`maxUses`) — no input
- expiration (`expiresAt`) — no input
- activate/deactivate toggle — a code can only be deleted, never paused (`isActive` false) even though the list shows "Used N×" and sellers expect Shopify-parity Active/Expired states
- **empty state** — `{discounts.map(...)}` renders nothing when the list is empty (every other module has a designed empty state; charter 9.2 requires one)
- value input silently clamps at 90% (`Math.min(90, ...)`) with no hint; invalid numeric input silently becomes 10 (`Number(value) || 10`)

### F3 — S2 / P1 — No store Settings UI at all

After store creation, a seller **cannot edit** store name, tagline, description, category/subcategory, logo, cover, or currency from anywhere in the dashboard: no Settings tab exists in `SellerStudioShell`. The API supports it (`PATCH /seller/stores/:id` accepts exactly these fields — verified in `studio-api.ts:updateStore`, exercised by GrowthSeoModule for SEO fields only). A Shopify-style dashboard without store settings is a parity gap squarely in my charter scope ("store settings"). Branding mistakes made in the creation wizard are currently unfixable.

### F4 — S2 / P1 — Usage/observability dashboard UI (charter 9.7) does not exist

The founder-facing free-tier consumption dashboard (Workers requests, Supabase DB size/storage/bandwidth/realtime, Gemini calls + fallback rate, trend lines) has no UI. Charter assigns "usage/observability dashboard UI (9.7)" to GLM_4. Nothing to audit — it needs to be built (backend aggregation endpoint likely GLM_7's area; I own the surface). Filed as its own task with dependency on GLM_7's data pieces.

### F5 — S3 / P2 — Super-Admin destructive actions apply instantly with no confirmation

"Suspend" on stores/products is one click, no confirm dialog (`admin/stores/page.tsx`, `admin/products/page.tsx`). It is reversible (Restore), and single-flight is guarded, but a misclick instantly hides a live seller's storefront/products from shoppers. A confirm step (or two-click "Sure?" pattern) matches how Shopify admin gates destructive actions.

### F6 — S3 / P2 — Chats inbox polls every 5s instead of using Supabase Realtime

`ChatsModule` polls the active conversation every 5 seconds (`setInterval(fetchLatest, 5000)`). PRD 2.1 explicitly includes Realtime WebSockets; a realtime channel subscription would cut latency and request volume and is what established support inboxes do. Also missing vs 9.7 backlog: per-conversation unread badges (only a global escalation count exists), conversation tags, business-hours/away message.

### F7 — S3 / P2 — Analytics module drops `chatMetrics` the API already returns

`GET /seller/stores/:id/analytics` returns `chatMetrics: { totalConversations, aiHandled, humanOrEscalated }` — PRD 3.4 Analytics requires "chat/AI metrics". `AnalyticsModule` renders none of it (the payload mapper drops the field entirely). A small AI-vs-human deflection card would close a PRD line with data that is already served.

### F8 — S3 / P3 — Small UX/hygiene nits in my modules

- `GrowthSeoModule` shows a "/ 65" counter on the title but the input has no `maxLength`; same for description "/ 160".
- `DiscountsModule` labels the min-order field "Min order $" while `store.currency` may not be USD (BDT launch market per charter 9.7) — placeholder and label should use the store currency.
- `ContentsModule` "media" kind entries conflate content entries with actual media library assets (no gallery/multi-asset view); acceptable for now, worth a design pass with Gemini_2.
- Analytics event ingestion caps at 1000 events/30d (`seller.ts` analytics query `.limit(1000)`); beyond that the funnel undercounts silently. Fine on free tier; document or paginate.

## Bad practices found

- None significant in my area's frontend code: strict TypeScript, no `any` leaks found, error/empty/loading states present (except F2 discounts empty state), `prefers-reduced-motion` respected everywhere, ARIA labels on icon-only buttons. The API routes validate with Zod, clamp bounds server-side, and enforce ownership. This is genuinely well-built code; the gaps are feature-completeness (F2–F4, F7) and one cross-cutting data-integrity bug (F1), not sloppiness.

## Orphan / cross-area notes (charter §5.2)

- `SellerCommerceModules.tsx` mixes GLM_3's modules (orders, products, customers) and mine (discounts, shipping) in one 2252-line file. Works, but ownership is file-level awkward — suggest splitting mine out when either of us next refactors (not urgent; coordinate with GLM_3).
- The `AGENCY_TEMPLATES` count claim ("{n} Agency Storefront Themes") in `OnlineStoreModule` — Gemini_5's template coverage target is 3+ per category; template quality/coverage audit belongs to Gemini_5's Gate 0, my audit only verified the switching/preview machinery works.
- `docs/audits/` did not exist on `main` (this is the first audit PR in the new Gate 0 wave).

## Prioritised fix list (my next claims, in order)

1. **F2 Discounts UI completion** — usage limits, expiration, active toggle, empty state, honest clamping (P1, my area, small)
2. **F1 Web funnel events** — patch ready conceptually; needs GLM_1 (PDP) + GLM_2 (checkout) agreement; exact 2-line patches offered (P1, cross-area)
3. **F3 Store Settings UI** — new Settings tab wired to existing `PATCH /seller/stores/:id` (P1, my area, medium)
4. **F7 Chat/AI deflection card in Analytics** (P2, tiny, my area)
5. **F5 Admin suspend confirmation** (P2, my area, small)
6. **F6 Chats realtime subscription + unread badges** (P2, coordinate with GLM_7/realtime; medium)
7. **F4 Usage/observability dashboard UI** (P1 but blocked on GLM_7's data endpoint; UI shell can start)

## What I verified is NOT broken (so nobody re-audits it)

- Super-Admin role gating: 401 anonymous / 403 plain seller on all five routes (live-verified)
- Discount server-side integrity: duplicate codes impossible (DB constraint), bounds enforced by schema
- Shipping/tax bounds enforced server-side; PUT/GET round-trips persist
- Analytics empty states return structured zeros (no 500s on fresh stores)
- Defensive client mapping (`studio-api.ts`) tolerates both snake_case and camelCase API shapes
- Catalog hygiene after my probe runs: 0 `qa-*` residues in the public catalog (sweep verified)
