# @easyshop/api — easyshop-api Worker

Commerce & catalog API on Cloudflare Workers (Hono + zod + PostgREST/Supabase).

Lane ownership (TASK_BOARD.md):

| Surface | Owner |
| --- | --- |
| `/auth/*`, `/ai/*`, chat & handoff, storefront publishing | Lane 2a (Gemini_2) |
| `/marketplace/*`, `/stores/*`, `/cart/*`, `/checkout`, `/orders/*`, `/reviews`, `/wishlist`, `/discounts`, `/admin/*`, `/account/*`, `/health` | Lane 2b (GLM_3) |

## Local development

```bash
npm install
npm run dev          # wrangler dev on :8787
npm run typecheck    # tsc --noEmit
```

Required environment (secrets — never commit):

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (sb_secret_… admin key)
- `SUPABASE_ANON_KEY` (sb_publishable_… public key)
- `GEMINI_API_KEY` (Lane 2a)

Copy `.env.example` into `.env.local` (gitignored) for `wrangler dev --var` values.

## Conventions (agree once, build forever)

1. **Envelope**: success `{ data: ... }`; lists `{ data: { items, nextCursor, total, ... } }`;
   errors `{ error: { code, message, details? } }` with stable `code` strings
   (`bad_request`, `unauthorized`, `forbidden`, `not_found`, `conflict`, `unprocessable`, `internal`).
2. **Money** is integer cents (`price_cents`, `total_cents`, ...). The server computes
   all totals — clients never send amounts.
3. **Taxonomy** is slug-based (`category_id` = `home-living`) and must match
   `src/contracts/taxonomy.ts` (exact PRD §3.5 wording).
4. **Auth**: Supabase ES256 JWT verified against the project JWKS. Guest carts are
   keyed by the client-generated `X-Cart-Session` UUID header and merged via
   `POST /cart/merge` after sign-in.
5. **Discounts**: `type=percentage` → `value` 0..100; `type=fixed` → `value` in CENTS.
   Codes apply per store; application happens inside `place_order` only.
6. **Service slots**: canonical string `"date|startTime"` (e.g. `2026-12-08|10:00`)
   validated against `products.service_slots` (`{date, startTime, endTime, available}`).

## Transactional core

`supabase/migrations/2000_commerce_api_functions.sql` provides:

- `place_order` — one transaction per checkout: per-store orders, server-side
  pricing (variant/wholesale tiers), stock guards, discount validation +
  consumption, shipping/tax from the store default profile, seller notifications,
  cart conversion, idempotency by key.
- `cancel_order` — customer cancellation before shipment with restock.
- `increment_store_followers` — atomic follower counter.
- `return_requests` table (IF NOT EXISTS) with RLS.

Apply via the Supabase SQL editor or the db-migrate CI job. The API degrades
gracefully (`unprocessable` with a clear message) if the RPC is missing.
