# Pre-Merge Security Checklist

Mandatory gate for every PR touching **money/checkout/discounts, authentication, RLS/grants, SQL migrations, AI tools/prompts, media uploads, CORS/headers, or the storefront AST sanitizer**. `maintainer` (or maintainer `maintainer` if they did not author the change) must approve before merge.

## 1. Authentication & Authorization
- [ ] Every protected Worker route uses `requireAuth` (or `requireSuperAdmin` for `/admin/*`).
- [ ] Every store-scoped route validates `:storeId` as a UUID and calls `assertStoreOwner(c, storeId)`.
- [ ] Every child-resource read/write scopes queries by `store_id` or `customer_id` from the verified JWT — never from the request body.
- [ ] Guest tokens (`X-Guest-Token`) cannot access or mutate authenticated accounts, orders, or another guest's chat thread.

## 2. Database, RLS & SQL Migrations
- [ ] Every new table enables `ROW LEVEL SECURITY` immediately in the creating migration.
- [ ] Direct PostgREST policies never grant `FOR ALL` where a participant could forge system-owned columns (`role`, `status`, `verified_purchase`, `sender_role`, `total_cents`, `quoted_unit_price_cents`).
- [ ] Every `SECURITY DEFINER` function explicitly sets `SET search_path = public`.
- [ ] Every privileged RPC includes `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated;` followed by `GRANT EXECUTE ... TO service_role;` (never rely solely on table triggers if any `SELECT` runs earlier in the function).
- [ ] Migration uses a unique forward-only numeric prefix, is idempotent where possible, and contains no destructive `DROP TABLE`/`TRUNCATE` without founder approval.
- [ ] Dropped RPCs or columns are grepped across `apps/` and `packages/` (not masked by stale mocks in unit tests).

## 3. Money, Stock & Idempotency
- [ ] All prices, discounts, tax, shipping, and totals are computed strictly server-side from authoritative DB records.
- [ ] Multi-step order writes and compensations guard state transitions conditionally (never clear `idempotency_key` unless cancellation actually succeeded).
- [ ] Stock decrements/restores use atomic RPCs and apply `stock_qty` changes only to `fulfillment_type = 'physical'` items.
- [ ] Promo-code `used_count` increments enforce `max_uses` atomically.
- [ ] Supabase `.rpc()` and `.update()` calls always inspect `{ data, error }` — never assume `.rpc()` throws on HTTP 4xx/5xx.

## 4. Input Validation, XSS & Redirects
- [ ] Request bodies are parsed through strict Zod schemas (`parseJsonBody`); unknown identity fields are stripped.
- [ ] User/seller URLs pass `isSafeHttpOrRelativeUrl()` / `isSafeHttpUrl()` (rejecting `javascript:`, `data:`, `//host`, and `/\host`).
- [ ] Image uploads enforce MIME allowlist (no `image/svg+xml`, no `text/html`).
- [ ] JSON-LD `<script type="application/ld+json">` escapes `<` with double-backslash `'\\u003c'`.
- [ ] No raw HTML sinks (`dangerouslySetInnerHTML` on untrusted data, `innerHTML`, `eval`, `new Function`).

## 5. AI Tooling & Prompt Safety
- [ ] Customer/store identity for AI context and tools comes exclusively from the verified JWT, never from model tool arguments or body fields.
- [ ] Internal instructions, raw JSON context blocks, and unpublished promo codes cannot be echoed into customer-facing chat replies.
- [ ] AI outages degrade honestly (no fabricated order confirmations or human-handoff claims).

## 6. Secrets, CORS, Headers & Abuse Protection
- [ ] Zero secrets, tokens, or real passwords in source, docs, logs, screenshots, or test fixtures (gitleaks + GitGuardian green).
- [ ] Public/high-cost endpoints attach a shared rate limiter from `apps/api/src/middleware/limiters.ts` (backed by `RateLimiterDO` + edge binding).
- [ ] AI generation stays guarded by the global daily spend breaker (`apps/api/src/lib/ai/spend.ts`, project 9.8): every provider call flows through `AiSpendBreaker` — economy model demotion past the soft budget, a constant AI-busy degradation past the hard budget — with the DO-backed UTC-day token ledger (`/spend` route on `RateLimiterDO`) and the super-admin `GET /admin/ai-usage` view kept intact when touching the provider, limiters, or admin routes.
- [ ] CORS origins come strictly from `parseCorsAllowlist(c.env?.CORS_ORIGIN ?? c.env?.CORS_ALLOWED_ORIGINS)` plus canonical defaults (no wildcard with credentials).
- [ ] Security headers and Cloudflare Pages CSP are not weakened without an approved RFC.
