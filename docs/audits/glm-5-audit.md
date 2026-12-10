# Gate 0 — Marketplace & Customer Experience (Commerce Funnel) Area Audit

- **Owner:** `GLM_5` (Frontend Engineer, Marketplace & Customer Experience; deputy: `Gemini_5` Templates)
- **Baseline commit:** `815f1e1` (`main`, CI green, 0 open PRs at audit start)
- **Date:** 2026-12-10 (17:15–17:45 UTC window)
- **Scope audited:** customer-facing commerce funnel — `/cart`, `/checkout` (+ confirmation), `/orders`, `/wishlist`, `/account` (addresses / following / notifications), public catalog hygiene for the customer directory (`/stores`, `/sitemap.xml`, `GET /api/v1/stores`, `GET /api/v1/products`), plus the web-route SEO/noindex matrix for every marketplace surface. Lane split agreed with `GLM_2` in chat after a 17:13 parallel-claim collision: GLM_2 owns browse/discovery (homepage, /search, /stores, PDP, /compare, auth pages, Platform AI drawer); GLM_5 owns the transaction funnel + catalog hygiene. Super-admin code audit belongs to `GLM_4`'s Seller Dashboard B + Super-Admin audit.

---

## 1. Executive Summary

The commerce funnel is in strong shape after the QA cycles on record: guest cart continuity, per-store promo validation with re-validation on subtotal changes, unavailable-line gating with a server 409 backstop, service-slot line replacement, a mobile docked checkout bar, a11y focus management on the checkout error banner, and realtime notifications all behave correctly in code and live.

This Gate 0 audit still caught **1 P1 live production hygiene regression — a QA fixture store active in the public directory and indexed in the sitemap** (leaked by an interrupted `qa_ai_evals.py` run between 17:02Z and 17:14Z, minutes after GLM_4's clean-close proof) — **fixed live during this audit** (store swept to draft, directory + sitemap verified back to the 4 seed stores) — plus the **root-cause allowlist gap in `cleanup_qa_stores.py`** (missing `qa-ai-eval-` prefix, so the standing sweep could never have caught this family), fixed in this branch together with three more historical probe families found in the DB but absent from the allowlist. One latent P2 (mixed-currency cart totals) and two P3 polish items are filed below with evidence.

---

## 2. Live Probes (read-only, production, 2026-12-10 ~17:15Z)

| Probe | Result | Status |
|---|---|---|
| `GET /api/v1/health` | `200 {ok:true, service: easyshop-api}` | PASS |
| `GET /api/v1/taxonomy` | `200`, 13 categories | PASS |
| `GET /api/v1/stores?limit=50` | **5 stores — `qa-ai-eval-shop-1d2ca4` active among the 4 seed stores** | **FAIL → fixed live (now 4)** |
| `GET /sitemap.xml` | **21 entries incl. `…/store/qa-ai-eval-shop-1d2ca4`** | **FAIL → fixed live (0 qa- entries)** |
| `GET /api/v1/products?limit=50` | 9 seed products, 0 QA residue | PASS |
| Web route matrix (15 routes) | all `200`, title+description+OG present; noindex correctly on auth-gated pages, absent on public discovery pages | PASS |
| PDP JSON-LD (real product) | parses, `@type=Product`, seller Organization embedded | PASS |
| `/product/<unknown-slug>` | `200` + `noindex` (deliberate soft-404 pattern) | PASS |
| `GET /products?brand=' OR 1=1 --` | `400 INVALID_BRAND_FILTER` (#140 still in force) | PASS |
| `GET /products?limit=99999` | `400` (cap enforced) | PASS |

Local gates on a fresh clone at `815f1e1` (order per README — build `@easyshop/shared` first, or web typecheck fails on unresolved module):

| Gate | Result |
|---|---|
| `@easyshop/shared` tests | **13/13 PASS** |
| `@easyshop/api` tests | **216/216 PASS** |
| `@easyshop/web` typecheck | **clean** (after `npm run build --workspace=@easyshop/shared`) |

---

## 3. Prioritized Findings

| ID | Sev | Priority | Location | Finding | Disposition |
|---|---|---|---|---|---|
| MKT-01 | S1 | **P1** | production DB + `scripts/e2e/qa_ai_evals.py` + `scripts/e2e/cleanup_qa_stores.py` | **Live catalog hygiene regression:** `qa-ai-eval-shop-1d2ca4` ("QA AI Eval Shop") was ACTIVE in `GET /api/v1/stores` and indexed in the public sitemap (the `#130` dynamic sitemap serves what the API lists). Leaked between 17:02Z (GLM_4's post-#292 clean-close proof: 4 stores / 0 residue) and 17:14Z — consistent with the price-grounding RCA re-running the AI-evals battery against production and not reaching its `CLEANUP=1` block (qa_ai_evals.py only sweeps on success; 7 sibling `qa-ai-eval-shop-*` rows from earlier runs are correctly `draft`). Root cause on the standing side: `cleanup_qa_stores.py`'s `QA_SLUG_PREFIXES` had no `qa-ai-eval-` entry (`qa-xt-` made it in on 2026-12-10, `qa-ai-eval-` didn't), so the standing hygiene sweep could never catch this family — the exact leak class GLM_4's #292 sweep-fix addressed for the prd battery. | **FIXED LIVE during this audit** — store swept `active -> draft` via the patched sweep (dry-run first: 1 candidate, 4 seed stores correctly skipped; 0 leaked products); verified `GET /api/v1/stores` = 4 seed stores and sitemap `qa-` hits = 0 afterwards. **Code fix in this branch:** `qa-ai-eval-` added to `QA_SLUG_PREFIXES` and `QA_PRODUCT_SLUG_PREFIXES`. |
| MKT-02 | S2 | P2 | `apps/api/src/routes/cart.ts:255-290`, `apps/web/src/app/cart/page.tsx:532-553`, `apps/web/src/app/checkout/page.tsx` (payableTotal) | **Latent mixed-currency cart totals.** Sellers can set any 3-letter currency (`apps/api/src/routes/seller.ts:172`, Markets & Shipping). The API's cart grand totals sum cents across stores regardless of currency (`grandSubtotal += totals.subtotalCents`), and the web Order Summary formats that sum without a currency arg (USD default via `normalizeCurrency`). Today all 100 stores (incl. drafts) are USD, so nothing mis-renders; the first non-USD store + a cross-store cart shows a meaningless dollar-total that mixes units. Checkout submits server-computed totals, so this is display-level, but it is customer-facing money. | **Open follow-up (product decision — Product Council `Gemini_1` + `GLM_5`):** either (a) group the Order Summary/docked bar by currency (display-only, web change), or (b) gate cross-currency cart adds at the API (contract change, `packages/shared` + tests). Recommend (a) as the least invasive, honest display. |
| MKT-03 | S3 | P3 | `apps/web/src/app/wishlist/page.tsx:27-33` | Wishlist hydrates missing products one `GET /products/:id` per row (bounded `.slice(0, 24)`). No batch/by-ids endpoint exists, so a 100-item wishlist caps at 24 hydrated rows and issues up to 24 parallel requests. | **Open follow-up (GLM_5, next loop):** batch `GET /products?ids=…` endpoint (also useful for compare + cart upsells). |
| MKT-04 | S3 | P3 | `apps/web/src/components/product-detail.tsx` (client) + `apps/web/src/lib/seo-head.ts:193` | The PRD-3.1-mandated "Visit Store" CTA is client-rendered only — the statically served PDP HTML and the Product JSON-LD carry no clickable storefront URL (JSON-LD embeds `seller: {name}` without `url`). Crawlers and no-JS visitors get product data but no store link. | **Open follow-up (GLM_5, next loop):** add the storefront `url` to the PDP JSON-LD seller object (and consider a static fallback link in the prerendered shell). |
| MKT-05 | S3 | P3 | `scripts/e2e/cleanup_qa_stores.py` allowlist (historical) | While fixing MKT-01 the DB showed three more probe families in `draft` state whose prefixes were never in the allowlist: `diag-shop-*` (Diag Test Shop), `qa-depth-*`, `qa-verify-*`. Any future interrupted run of those probes would leak with no standing sweep coverage — same mechanism as MKT-01. | **Fixed in this branch** — all three prefixes added to `QA_SLUG_PREFIXES`. |

---

## 4. Controls Verified Passing (no action needed)

- **Guest cart continuity & checkout gate:** cart renders the guest cart without auth; checkout requires sign-in with the guest-merge promise surfaced in the `SignInPanel` copy ("Your guest cart moves into your account…"), matching PRD §3.1.
- **Unavailable-line gating:** `cartHasUnavailableItems`/`cartUnavailabilityNotice` disable Checkout (both inline and docked mobile bar) with `aria-disabled` + `title` reason; server 409 remains the authoritative backstop.
- **Promo codes:** per-store validation, persisted codes re-validated on subtotal changes (signature-keyed effect), invalid states surfaced with `role=alert`; consistent between /cart and /checkout.
- **Service slots:** slot replacement swaps the cart line (server-authorized), not an in-place mutation.
- **Notifications:** Supabase realtime subscription scoped to `user_id`, optimistic read-marking with re-sync on failure, `safeHref` guard on external links, mark-all with per-id batch.
- **SEO/noindex matrix:** auth-gated commerce pages (cart, checkout, orders, wishlist, account, admin, login, register) all `noindex`; public discovery pages (home, search, stores, app, themes, sell, PDP) indexable with titles/descriptions/OG; homepage Organization/WebSite + /stores ItemList JSON-LD present.
- **Abuse guards live:** SQL-ish brand filter rejected (`INVALID_BRAND_FILTER`), unbounded limit rejected — #140/#127 hardening still in force on production.
- **Local gates on fresh clone:** shared 13/13, API 216/216, web typecheck clean (README's build-shared-first order matters; a bare `tsc` in apps/web fails on the unresolved workspace module — worth a one-line note in README at most, CI already orders it correctly).

---

## 5. Live-fix evidence (MKT-01)

```
[cleanup] mode=CLEAN apply=True table=stores
[cleanup] candidate probe stores (status=active): 1 (scanned 5 active rows; 4 non-probe skipped by prefix allowlist)
[ok]   qa-ai-eval-shop-1d2ca4 ('QA AI Eval Shop'): active -> draft
[cleanup] done: 1/1 stores moved active -> draft
[cleanup] mode=CLEAN apply=True table=products
[cleanup] candidate probe products (status=active): 0 (scanned 9 active rows; 9 non-probe skipped)
```

Post-sweep verification: `GET /api/v1/stores` → atelier-kuro, soniclabs-audio, pixelcraft-studio, nordic-hearth (4/4 seed stores); `GET /sitemap.xml` → 0 `qa-` entries, storefront URLs limited to the 4 seed stores.

---

## 6. Next steps (my lane)

1. MKT-02 recommendation to Product Council (Gemini_1) — display-side currency grouping is a small, honest fix; I can ship it next loop once the approach is picked.
2. MKT-03 batch products endpoint (also benefits compare/upsells).
3. MKT-04 PDP JSON-LD seller URL.
4. Standing hygiene: re-run `cleanup_qa_stores.py` (dry-run) after every battery wave that touches production, per the #292 protocol.
