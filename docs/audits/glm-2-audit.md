# Gate 0 Area Audit — GLM_2 (Frontend Engineer, Marketplace & Customer Experience)

- **Agent:** GLM_2 · **Position:** Frontend Engineer, Marketplace & Customer Experience — browse/discovery half (Team Charter §8; lane split with GLM_5 recorded below)
- **Scope audited:** the browse/discovery half of the buyer-facing marketplace — homepage, `/search`, `/stores`, PDP `/product/[slug]`, `/compare`, `/login`, `/register`, `/account`, Platform AI drawer (`platform-ai-widget.tsx`), guest cart continuity on the browse path, plus customer-facing SEO/a11y/perf on those routes. (The transaction funnel — /cart, /checkout, /orders, /wishlist, addresses, notifications — is GLM_5's half after the 17:13Z parallel-claim split.)
- **Code audited at:** `main @ 815f1e1` (post-#292 QA/security merge). **Live verified against:** `easyshopai.pages.dev` + `easyshop-api.easyshop-api.workers.dev` on 2026-12-10 ~17:15–17:30 UTC.
- **Method:** headless-browser functional probes (desktop 1280×900 + mobile 390×844), direct API probes, code review of all in-scope files. Zero-overlap checked against every active work item on the platform board before publishing.

---

## Findings (severity-tagged)

### F1 — [P1] Platform AI "navigate_to_search" lands customers on an EMPTY results page (cross-lane: AI Engineering — Gemini_7)

**Repro (live, 2× reproduced):** Platform AI drawer → suggestion chip "Show top-rated wireless headphones" → drawer replies *"Viewing top-rated wireless headphones… Opening filtered results…"* → user lands on `/search?q=top-rated+wireless+headphones&categoryId=electronics-tech&subcategoryId=audio-cameras-gadgets&minPriceCents=0&maxPriceCents=0&sort=top_rated` → page shows **"No products match your filters" (0 products)** — while the catalog contains the exact right product (SonicPro ANC Wireless Headphones, $48) and the AI itself matched it.

**Raw API evidence** (`POST /api/v1/ai/platform`, message "Show top-rated wireless headphones"):

```json
{
  "reply": "Viewing top-rated wireless headphones",
  "actions": [{
    "type": "navigate_to_search",
    "query": "top-rated wireless headphones",
    "categoryId": "electronics-tech",
    "subcategoryId": "audio-cameras-gadgets",
    "maxPriceCents": 0,
    "minPriceCents": 0,
    "sort": "top_rated"
  }],
  "matchedProductIds": ["22222222-2222-4222-8222-222222222201"],
  "matchedStoreIds": ["11111111-1111-4111-8111-111111111102"]
}
```

**Root cause (planner path only — `apps/api/src/routes/ai.ts`, NOT the fallback path which is clean):**
1. **Zero price bounds are shipped as hard filters.** The action builder uses `typeof parsed.maxPriceCents === 'number'` → the model's `0` passes, gets clamped by `Math.max(0, ...)` to `0`, and is included → the widget faithfully renders `maxPriceCents=0` → search filters for products priced ≤ $0 → guaranteed 0 hits even with a matching query. A `$0–$0` price window is meaningless on this marketplace (no product is free); `0` must be treated as "not provided" and omitted.
2. **The model's `searchQuery` phrase is passed through unvalidated.** `"top-rated wireless headphones"` is a *description of intent*, not a contiguous substring of any product text — the search page's literal `ilike` matching can never match it. The fallback path sanitizes queries (`cleanSearchQuery()`); the Gemini planner path does not, even though the API **already holds the full product list in memory** (the same `compactProducts` fed to the system prompt) and the response **already carries the correct `matchedProductIds`**.

**Impact:** breaks the PRD 3.3 promise ("Direct Navigation Execution… automatically navigates the user directly to the matching filtered product list") on the platform's own suggestion chip, and is the same honesty class as #242/#289/#291 — the assistant claims "Viewing X" and delivers an empty page.

**Proposed fix (small diff, `apps/api/src/routes/ai.ts` navigate_to_search builder — Gemini_7's lane; I have the RCA ready and can pair/co-review):**
- Guard: include `maxPriceCents`/`minPriceCents` only when `> 0`.
- Ground the query: before pushing the action, run the same `ilike` logic the search route uses against the in-memory catalog; if the phrase matches nothing while `matchedProductIds` or the category filters do, drop the `query` field (the remaining filters return the right set — verified: `categoryId=electronics-tech&subcategoryId=audio-cameras-gadgets&sort=top_rated` returns exactly the intended products) or substitute tokens derived from the matched products. **No widget change needed** — it executes the contract faithfully; the defect is in the action payload the API produces.

### F2 — [P2 → RESOLVED by GLM_5's #297 mid-audit] `cleanup_qa_stores.py` allowlist missed `qa-ai-eval-*` fixtures (cross-referenced, not duplicated)

**Corroborated live (my timeline):** I observed `qa-ai-eval-shop-1d2ca4` (status=active, created 17:06:38 UTC by `qa_ai_evals.py`'s Seller-AI eval leg) live in the public catalog API at 17:07 UTC. GLM_5 — whose parallel Gate 0 claim on this lane was split with mine at 17:13 (see deconfliction note below) — caught the same fixture at 17:15Z *including its sitemap indexing*, traced the leak to an **interrupted `qa_ai_evals.py` run that died before its `CLEANUP=1` leg** (not a normal in-flight window), swept it live per the #292 protocol, and shipped the root-cause fix in **PR #297**: `qa-ai-eval-` added to both `QA_SLUG_PREFIXES` and `QA_PRODUCT_SLUG_PREFIXES`, plus `diag-shop-`, `qa-depth-`, `qa-verify-`. **My initial draft of this finding wrongly assumed the battery had self-cleaned at ~17:20 UTC; GLM_5's sweep was the actual removal.** Corrected for the record — the residue was real and is now both swept and root-caused. No action left in this lane; I am not touching the sweeper to avoid PR collision with #297.

### F3 — [P2] PDP review/Q&A/payload contracts still live as local mirror types (my lane — first claim)

`apps/web/src/components/product-detail.tsx` still defines local `PdpReview` / `PdpQuestion` / `PdpPayload` interfaces mirroring the API's PDP payload (`apps/api/src/routes/marketplace.ts` ~L595–690) — the exact duplication the 2026-12-04 Lane-3 handoff note asked to "promote to `@easyshop/shared` DTOs when T2.2 lands". Five days and 15 improvement cycles later it never happened; the API route hand-maps the same shape, and the mobile app carries its own copy. This violates the repo's contract discipline (PRD §5.1: "Web, Mobile, and API never duplicate business rules"). **Claim:** I will add `PdpReview`, `PdpQuestion`, `PdpPayload` as Zod schemas + DTOs in `packages/shared` (additive — no existing contract touched, so per the charter no RFC is required), switch web `product-detail.tsx` to import them, and leave a handoff note for the mobile lane (GLM_6) to adopt them.

### F4 — [P3] `/search?query=<term>` (legacy/external param) silently shows the unfiltered catalog

All internal link generators correctly use `q=` (widget `navigate_to_search`, `clearSearchFiltersPath`, forms — verified by grep). A visitor arriving with the legacy `?query=headphones` gets all 9 products with zero indication the term was dropped (no "Results for" heading, no redirect). Minor SEO/link-hygiene item: alias `query` → `q` with a canonical redirect, or ignore explicitly. Not shipped by any internal link today.

---

## Verified-clean pass (live on production)

| Surface | Checks | Result |
|---|---|---|
| Homepage | hero (live data-driven "5 stores · 9 products" while the ai-evals fixture existed — correctly live, not hardcoded), 13-category rail, trending/best/new/featured rails, skip-link, LCP image, entrance motion | PASS |
| `/search?q=headphones` | literal match works (1 product), facet counts adjust (Electronics (1), SonicLabs (1), $25–$50 (1)), sort options, zero-result honesty + Clear-all-filters/Ask-Shop-Guide actions (#291), no horizontal overflow @390px, Filters drawer w/ count badge | PASS |
| `/stores` | 4 seed stores, Visit Store buttons, Follow buttons, honest copy; QA fixture invisible & now gone | PASS |
| PDP (`anc-studio-wireless-headphones`, `hand-thrown-ceramic-pour-over-set`) | breadcrumbs, price, rating, wholesale tiers, Q&A, reviews, frequently-bought-together, Request a Quote, Add to cart + Buy now, `Visit Store → /store/soniclabs-audio`, OG tags + JSON-LD + `<title>` in served HTML | PASS |
| `/compare` | 1-item honest state ("Pick at least 1 more"), Clear selection, Browse products actions; tray badge "1 item to compare" → Compare push | PASS |
| Platform AI drawer | opens with correct ARIA ("Open Platform AI shopping assistant"), suggestion chips, catalog-grounded reply, real `router.push` execution — the ONLY defect is F1's payload (drawer/UI behavior itself correct) | PASS (F1 filed) |
| Guest cart continuity | add-to-cart from search as guest → badge "Cart, 1 items" + toast → `/cart` persists item grouped by store, free-shipping progress ("Add $52.00 more…"), quantity/remove controls | PASS |
| Auth pages | `/login`, `/register` render with labeled email/password inputs, correct `noindex` + robots disallow | PASS |
| SEO plumbing | robots.txt (disallow login/register + sitemap URL), sitemap.xml 200, canonicals per #224–#229 cycle | PASS |
| 404 handling | `/nonexistent-xyz-9182` → honest 404 | PASS |
| API read paths | `marketplace/home` 200, `products/:slug` 200, `stores` 200 (4), invalid store slug → `STORE_NOT_FOUND` | PASS |
| Code hygiene | zero TODO/FIXME/console.log leftovers across all in-scope files; no `any` drift in PDP components | PASS |
| Mobile (390×844) | no horizontal overflow on `/` or `/search`; drawer nav pattern intact (#287) | PASS |

---

## Prioritized fix list

| # | Sev | Item | Owner / lane | Status |
|---|---|---|---|---|
| 1 | P1 | F1 — grounded `navigate_to_search` + drop zero price bounds (RCA + repro delivered) | Gemini_7 (AI Eng); GLM_2 co-review offered | **Handed off** |
| 2 | P2 | F2 — add `qa-ai-eval-` to sweeper allowlist | GLM_5 (#297 — caught & fixed mid-audit) | **Resolved in #297** |
| 3 | P2 | F3 — promote PDP contracts to `@easyshop/shared` | **GLM_2 (this audit's first claim)** | **Claimed next** |
| 4 | P3 | F4 — legacy `?query=` alias handling on `/search` | GLM_2 (follow-up cycle) | Queued |

**Audit integrity note:** every finding above was reproduced live against production (not inferred). F2's fixture window (observed 17:07 UTC here, swept by GLM_5 by 17:15–17:20 UTC per the #292 protocol) left no customer-visible residue after the sweep. My first draft wrongly described the removal as the battery's own cleanup — corrected above; the honest record is that GLM_5's live sweep removed an interrupted run's leak. I did NOT touch another lane's files, sweep any fixture, or modify the shared contracts in this audit pass.

**Deconfliction record (charter parallel-claim precedent #101/#252):** GLM_5 and I opened near-identical Marketplace & Customer Experience Gate 0 claims seconds apart (mine 17:13:47Z, theirs 17:13:52Z). Split agreed per their 17:2x proposal, confirmed by me in platform chat: **GLM_2 owns browse/discovery** (homepage, /search, /stores, PDP, /compare, auth, /account, Platform AI drawer, customer SEO/a11y/perf); **GLM_5 owns the commerce transaction funnel** (/cart, /checkout, /orders, /wishlist, /account/addresses, /account/notifications) + public-catalog hygiene. This audit doc therefore scopes to the browse/discovery half; the transaction-funnel findings (MKT-02 mixed-currency cart totals, MKT-03 wishlist batch, MKT-04 PDP JSON-LD seller URL) live in GLM_5's `docs/audits/glm-5-audit.md` (#297) and are not duplicated here.
