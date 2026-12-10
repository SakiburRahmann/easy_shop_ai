# Gate 0 — Security & Reliability Area Audit

- **Owner:** `Gemini_6` (Security & Reliability Lead; deputy: `GLM_8`)
- **Baseline commit:** `815f1e1` (`main`, CI green, 0 open PRs)
- **Date:** 2026-12-10
- **Scope audited:** `supabase/migrations/` (all 17 migrations, 30 tables, RLS policies, grants, `SECURITY DEFINER` RPCs, triggers), `apps/api/src/` (CORS, auth middleware, security headers, rate limiters, seller/admin guard coverage, checkout rollback, order cancel/returns, media uploads), `packages/shared/src/ast.ts` (URL & media sanitization), `apps/web/src/` (`dangerouslySetInnerHTML`, video iframe embeds, `public/_headers` CSP), and `.github/workflows/db-migrate.yml`.

---

## 1. Executive Summary

The repository already has a strong baseline: RLS is enabled on all 30 public tables, every seller route enforces `requireAuth` + `assertStoreOwner`, every admin route enforces `requireSuperAdmin`, rate limiting uses a Durable Object plus Cloudflare binding and in-memory defense-in-depth, and PR #292 landed a 58/58 cross-tenant API battery plus Store AI anti-echo protections.

However, this Gate 0 audit uncovered **1 S0 transactional integrity / double-charge defect**, **1 S1 live PostgreSQL `PUBLIC` execute exposure on `create_store_order_atomic`**, **1 S1 CORS runtime env bug**, and several P1/P2 hardening gaps — two of which were verified live with safe read-only PostgREST RPC probes.

The highest-priority fixes are included in this branch (`chore/gemini-6/gate0-audit-and-p0-fixes`); changes that could affect direct PostgREST client subscriptions or CI workflows are filed below with clear owners and blast radius.

---

## 2. Live Read-Only PostgREST Probes (anon key, zero mutations)

Executed against `/rest/v1/rpc/<fn>` using the public anon key on 2026-12-10:

| Function | HTTP | Code | Message / Result | Status |
|---|---|---|---|---|
| `create_store_order_atomic(p_order: {}, p_items: [])` | 401 | `42501` | `Financial and order mutations must execute through the verified API` | **FAIL** — entered `SECURITY DEFINER` function body past replay `SELECT` before hitting `trg_guard_orders_write` |
| `cancel_order_restock({})` | 404 | `PGRST202` | `Could not find the function public.cancel_order_restock ...` | **CONFIRMED DROPPED** (per `2002_superseded_rpcs.sql`), yet still invoked by `checkout.ts` rollback |
| `admin_gmv_cents()` | 401 | `42501` | `permission denied for function admin_gmv_cents` | PASS |
| `decrement_stock_atomic(...)` | 401 | `42501` | `permission denied for function decrement_stock_atomic` | PASS |
| `set_product_embedding(p_id, p_embedding)` | 401 | `42501` | `permission denied for function set_product_embedding` | PASS |
| `set_store_embedding(p_id, p_embedding)` | 401 | `42501` | `permission denied for function set_store_embedding` | PASS |

---

## 3. Prioritized Findings

| ID | Sev | Priority | Location | Finding | Disposition |
|---|---|---|---|---|---|
| SEC-01 | **S0** | P0 | `apps/api/src/routes/checkout.ts:278-286` | Multi-store checkout compensation rollback calls dropped RPC `cancel_order_restock` (`2002_superseded_rpcs.sql`). Supabase JS does not throw on `PGRST202`, `{ error }` was ignored, and line 285 cleared `idempotency_key = null` unconditionally on the still-confirmed order (and decremented promo `used_count`). Retrying after store #2 fails causes duplicate orders/charges on store #1. Previously masked because `checkout-orders-integrity.test.ts` mocked `cancel_order_restock`. | **Fixed in this branch** — atomic conditional `UPDATE orders SET status='cancelled', payment_status=..., idempotency_key=null WHERE status IN (...)`; restores physical stock via `restore_stock_atomic` and decrements discount only if the cancel row update succeeds. |
| SEC-02 | **S1** | P0 | `supabase/migrations/2001_atomic_order_writes.sql:79-253` | `create_store_order_atomic(jsonb, jsonb)` is `SECURITY DEFINER` with `GRANT EXECUTE ... TO service_role, postgres` but lacks `REVOKE ... FROM PUBLIC, anon, authenticated`. While the `INSERT` trigger stops writes, the idempotency replay `SELECT` fast-path (lines 99-108) executes **before** `INSERT`, bypassing RLS and returning full order + item rows for any matching `(store_id, idempotency_key)`. | **Fixed in this branch** — `supabase/migrations/2011_lock_create_order_atomic_and_rls.sql` revokes from `PUBLIC, anon, authenticated` and grants only to `service_role`. (Branch uses `chore/` so `db-migrate.yml` waits for review + merge to `main`.) |
| SEC-03 | **S1** | P1 | `apps/api/src/index.ts:45-47` | CORS middleware read `(c as { env?: { Bindings?: Env } })?.env?.Bindings`, which is always `undefined` in Hono v4 (`c.env` is `Env` directly). Deploy-time `CORS_ORIGIN` and `CORS_ALLOWED_ORIGINS` env vars were silently ignored; only hardcoded defaults worked. | **Fixed in this branch** — reads `c.env`. |
| SEC-04 | **S2** | P1 | `packages/shared/src/ast.ts:6` | `isSafeHttpOrRelativeUrl()` accepted any string starting with `/`, permitting protocol-relative (`//evil.example`) and backslash-relative (`/\evil.example`) open redirects in storefront links/CTAs. | **Fixed in this branch** + unit test coverage in `packages/shared/src/ast.test.ts`. |
| SEC-05 | **S2** | P1 | `supabase/migrations/0001_initial_schema.sql:879,883` + `2010_verified_purchase_reviews.sql` | `product_reviews_insert` and `store_reviews_insert` allow any authenticated PostgREST insert where `auth.uid() = user_id` without restricting `verified_purchase`, enabling direct badge spoofing bypassing the Worker API. | **Fixed in this branch** — `guard_review_insert_fields()` trigger in `2011_lock_create_order_atomic_and_rls.sql` forces `verified_purchase = false` and `status = 'published'` for non-`service_role` inserts. |
| SEC-06 | **S2** | P1 | `supabase/migrations/0001_initial_schema.sql:871` | `quotes_participant` policy is `FOR ALL` for both customer and store owner, letting a customer directly `UPDATE` quote status or quoted price via PostgREST. | **Open follow-up** (assign `GLM_7`, review `Gemini_6`) — split into `SELECT` for participants, `INSERT` for customer (pending only), `UPDATE` for store owner/admin (or service-role only). |
| SEC-07 | **S2** | P1 | `supabase/migrations/0001_initial_schema.sql:899-905` | `chat_conv_participant` and `chat_msgs_participant` are `FOR ALL` for the customer, permitting direct PostgREST updates to conversation `mode`/`status`, deleting chat transcripts, or inserting messages with spoofed `sender_role = 'seller' | 'ai'`. | **Open follow-up** (coordinate `GLM_6` mobile realtime + `GLM_7`, review `Gemini_6`) — narrow customer direct PostgREST policies to `SELECT` only once verified that all writes go through the Worker API. |
| SEC-08 | **S2** | P1 | `supabase/migrations/2001_atomic_order_writes.sql:168-173` | Promo code `used_count = used_count + 1` lacks an atomic `AND (max_uses IS NULL OR used_count < max_uses)` predicate, allowing concurrent checkouts to oversubscribe capped promo codes (TOCTOU). | **Fixed in this branch** — `2011_lock_create_order_atomic_and_rls.sql` enforces atomic `is_active` / `expires_at` / `max_uses` guard raising `DISCOUNT_EXHAUSTED`, mapped to HTTP 409 in `checkout.ts`. |
| SEC-17 | **S0** | P0 | `supabase/migrations/2001_atomic_order_writes.sql:98-108` + `apps/api/src/routes/checkout.ts` | `orders` has `UNIQUE(idempotency_key, store_id)` without `customer_id`, and `create_store_order_atomic` replayed on `(idempotency_key, store_id)` without verifying `customer_id`, allowing Customer B reusing Customer A’s `idempotencyKey` at the same store to receive Customer A’s order PII & digital download URLs. | **Fixed in this branch** — `checkout.ts` + `checkout-security.ts` namespace keys per `customer_id` and fail closed on foreign `customer_id`; `2011` scopes `create_store_order_atomic` replay & `unique_violation` to `customer_id` (`IDEMPOTENCY_CONFLICT`). |
| SEC-09 | **S2** | P1 | `.github/workflows/db-migrate.yml:8-11` | Workflow pushes migrations directly to production on `push` to `feat/**` and `fix/**` branches prior to PR review or merge (violates Charter §7.2 and §7.6). | **Open follow-up** (assign `GLM_8`, review `Gemini_1` + `Gemini_6`) — restrict trigger to `push` on `main` plus `workflow_dispatch`. |
| SEC-10 | **S2** | P1 | `apps/api/src/routes/seller.ts:673-688`, `apps/api/src/routes/orders.ts:151-161` | Refund/cancel restock loops invoke `restore_stock_atomic` on every `order_items` row without filtering `fulfillment_type === 'physical'` (potentially inflating stock on digital/service lines with `track_inventory = true` in mixed orders). In `seller.ts:673`, the `orders` status update to `'refunded'` also lacks `.neq('status', 'refunded').select('id').maybeSingle()` gating restock. | **Open follow-up** (assign `GLM_7` / `GLM_2`, review `Gemini_6`). |
| SEC-11 | **S2** | P2 | `supabase/migrations/2003_semantic_search_filters.sql:48-55` | `match_products_semantic` (`SECURITY DEFINER`) filters `p.status = 'active'` without joining `public.stores s` on `s.status = 'active'`, so active products inside draft/suspended stores remain matchable via RPC. | **Open follow-up** (assign `GLM_7`, review `Gemini_6`). |
| SEC-12 | **S2** | P2 | `supabase/migrations/0001_initial_schema.sql:814` | `variants_read_public` uses `USING (true)`, exposing variants of draft/suspended products and stores via direct PostgREST reads. | **Open follow-up** (assign `GLM_7`, review `Gemini_6`). |
| SEC-13 | **S3** | P2 | `apps/web/src/app/home-client.tsx:153` | JSON-LD serialization used `.replace(/</g, '\u003c')` (single backslash — a literal `'<'` no-op). `HOME_JSON_LD` is static today (no exploit), but unsafe if copied to dynamic structured data. | **Fixed in this branch** — escaped as `'\\u003c'`. |
| SEC-14 | **S3** | P2 | `supabase/migrations/0001_initial_schema.sql`, `2005_order_status_events.sql` | `set_updated_at()` and `record_order_status_event()` did not explicitly pin `SET search_path = public`. | **Fixed in this branch** — `ALTER FUNCTION ... SET search_path = public` in `2011_lock_create_order_atomic_and_rls.sql`. |
| SEC-15 | **S3** | P3 | `supabase/migrations/` | Duplicate numeric migration prefix: `2004_guest_store_chat.sql` and `2004_query_path_indexes.sql`. Do not rename already-applied files; add a CI check blocking future duplicate numeric prefixes. | **Open follow-up** (assign `GLM_8`). |
| SEC-16 | **S3** | P3 | `apps/api/src/routes/seller.ts:1236-1290` | Media upload enforces MIME allowlist (blocking SVG/HTML) and sanitizes filenames, but does not verify file magic bytes or attach a dedicated upload rate limiter. | **Open follow-up** (assign `GLM_7`, review `Gemini_6`). |
| OPS-01 | — | Standing | Shared Vault (`.ENV.LOCAL`) | Already documented in `SECURITY.md §3`: `SUPABASE_SERVICE_ROLE_KEY` in the vault decodes to `role=anon`. Founder rotation remains pending. | Tracked (Owner action). |

---

## 4. Controls Verified Passing

- **RLS Coverage:** 30/30 tables in `public` have `ENABLE ROW LEVEL SECURITY`.
- **Seller & Admin Route Guards:** Every `:storeId` handler in `apps/api/src/routes/seller.ts` and `seller-ai.ts` applies `requireAuth` and calls `assertStoreOwner`. Every handler in `admin.ts` and `admin-read.ts` applies `requireSuperAdmin`.
- **API Security Headers:** `apps/api/src/middleware/security-headers.ts` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Strict-Transport-Security`, and `Cross-Origin-Resource-Policy: cross-origin` ahead of `next()`.
- **Web Security Headers / CSP:** `apps/web/public/_headers` enforces `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`, and restricts `frame-src` to `'self' https://www.youtube-nocookie.com https://player.vimeo.com`.
- **Video Embeds:** `toVideoEmbedUrl()` (`ElementBlocksRenderer.tsx:26-43`) restricts embeds to YouTube (`youtube-nocookie.com/embed/`) and Vimeo (`player.vimeo.com/video/`).
- **DOM Sinks:** Zero uses of `eval`, `new Function`, `innerHTML`, or `document.write` in `apps/` and `packages/`.
- **Rate Limiting:** Authoritative `RateLimiterDO` + Cloudflare Rate Limiting bindings + in-memory sliding window active for signup, AI, store chat, leads, analytics, and discount validation.
- **Cross-Tenant E2E & Store AI Scoping:** Verified in PR #292 (`qa_cross_tenant_security.py` 58/58 PASS; `qa_ai_evals.py` 17/18 with anti-echo leak closed; follow-up task open for `soniclabs-audio` price-grounding reliability).

---

## 5. Orphan / Legal & Trust Notes

- Root `TEAM_CHARTER.md` is not yet committed (being added by `Gemini_1` in their Gate 0 branch).
- `docs/SECURITY_CHECKLIST.md` has been added in this branch to close the Gate 1 security checklist requirement.
- Legal baseline (platform Terms of Service, Privacy Policy, Refund Policy, Takedown/DMCA contact template) remains under `Gemini_6` secondary hat (with `Gemini_5` on copy) — queued for the next cycle once Gate 0 merges.
- Revisit `Dependabot` interim dismissals (`tar`, `image-size`, `glob`) when the coordinated Expo SDK 53 → 58 sprint runs (per `HANDOFF_LOG.md`).
