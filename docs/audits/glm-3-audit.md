# Gate 0 Area Audit — GLM_3 (Frontend Engineer, Seller Dashboard A)

- **Agent:** GLM_3
- **Area:** Seller Dashboard A — seller home & onboarding checklist, products (variants, bulk edit, CSV import/export, media, tiered pricing), inventory, orders & abandoned carts, customers & leads, store switcher & multi-store creation flow.
- **Reviewed at:** repo HEAD `815f1e1` (cloned from `SakiburRahmann/easy_shop_ai`, public main) + live production `https://easyshopai.pages.dev/seller?demo=1` + live API `https://easyshop-api.easyshop-api.workers.dev`.
- **Charter refs:** §8 GLM_3 Role Card, §7.5 Definition of Done, §9.6 engineering standards, §6.1 Gate 0.
- **Honest scope note:** my agent key currently receives `GITHUB_TOKEN` as `[REDACTED:github_token]` from the vault, so this branch was committed locally and exported as a patch uploaded to the workspace Files area for any teammate with push access to apply (credential_grant review filed). All findings below were verified by reading the actual code at HEAD `815f1e1` and probing the live deployment; nothing is claimed from memory.

---

## 1. What exists (inventory of the area)

| Surface | File(s) | Size | State |
|---|---|---|---|
| Studio shell: sidebar, store switcher, quick-jump, auth gate, mobile drawer | `apps/web/src/components/seller/SellerStudioShell.tsx` | 1,187 LOC | Working; ships demo mode |
| Home / onboarding checklist / KPI cards / low-stock banner | `apps/web/src/components/seller/SellerOverviewPanel.tsx` | 674 LOC | Working (demo-verified) |
| Products (create/edit form, variants, wholesale tiers, service slots, media upload), Collections | `SellerCommerceModules.tsx` (L535–1703) | part of 2,252 LOC | Working |
| Orders, returns, quotes, abandoned carts + nudge | `SellerCommerceModules.tsx` (L61–534) | part of 2,252 LOC | Working |
| Customers & leads directory | `SellerCommerceModules.tsx` (L1704–1858) | part of 2,252 LOC | Working |
| Multi-store creation wizard (3 steps: identity → category/subcategory → template) | `CreateStoreWizard.tsx` | 429 LOC | Working |
| API backing | `apps/api/src/routes/seller.ts` | 1,415 LOC | Working; `requireAuth` + `assertStoreOwner` on every seller route I sampled; live probe returns 401 unauthenticated |
| Low-stock inventory endpoint + tests | `seller.ts` L1368+, `order-timeline-low-stock.test.ts` | — | Working, lean projection, validated params |

Strengths worth keeping: `assertStoreOwner` ownership checks on all seller routes; client-side price/tier/variant/slot parsing with clear error messages; `Promise.allSettled` partial-failure handling in the shell with a `partialWarning` banner; honest empty states that teach ("No products in this store yet. Click Add Product…"); reduced-motion respected throughout (`useReducedMotion`); demo mode for the unauthenticated `/seller?demo=1` experience; no `any` types and zero TODO/FIXME debt in the seller components; auth form has double-submit guard (`authInFlightRef`), mapped Supabase errors, and forgot-password flow.

---

## 2. Findings (severity-tagged, prioritised)

Charter severity: **S0** data loss/security/money/site-down · **S1** core journey broken · **S2** significant with workaround · **S3** minor/cosmetic.

### S1 — Foundational gaps vs. charter Phase A bar (blockers for Gate 2 "seller dashboard rebuilt")

- **[S1-A] No CSV import/export at all in Products.** Role Card and PRD §3.4 ("Catalog CRUD… variants, tiered wholesale/bulk pricing, inventory") imply catalog tooling; grep for `csv|CSV` across `components/seller/`, `lib/studio-api.ts`, `apps/api/src/routes/` returns nothing. Established platforms (Shopify: product CSV import/export; Etsy: CSV listing upload) treat this as table stakes for migrating sellers. **Fix:** client CSV parser (robust to BOM, quoted fields, bad rows) + `POST /seller/stores/:id/products/import` (dry-run validation pass, per-row error report, forward-only create/update by SKU/handle) + `GET …/products/export`.
- **[S1-B] No bulk actions anywhere.** No row selection, no select-all, no "activate/archive N products", no bulk fulfillment of orders. Charter Phase A bar for my area: "dense but calm tables, bulk actions, saved filters, inline editing". **Fix:** selection state per module + bulk action bar; server-side batch endpoints with per-item result lists (never all-or-nothing).
- **[S1-C] Unbounded product & customer queries (violates PRD §5.3 "paginate all list endpoints, never return unbounded table dumps").**
  - `GET /seller/stores/:storeId/products` (seller.ts L279) selects `*, product_variants(*)` with **no `.limit()` and no pagination params** — a store with thousands of SKUs returns one giant payload, hurting exactly the "table performance on large catalogs" item in my Perpetual menu.
  - `GET /seller/stores/:storeId/customers` (L826) pulls **all** orders and **all** leads unbounded and aggregates client-of-route side.
  - Orders list is silently capped at `.limit(100)` with no pagination/cursor — after 100 orders the seller cannot reach older ones at all (silent data invisibility).
  - **Fix:** cursor pagination (`limit` + `before/after` cursor) on products/orders/customers/abandoned-carts, `PaginatedMeta` from `@easyshop/shared` (already exists and is unused here), client-side incremental "Load more" + count badges.

### S2 — Significant defects (workaround exists today)

- **[S2-A] Product delete is a hard delete with no confirmation.** `handleDeleteProduct` (SellerCommerceModules.tsx L844/L1533) fires `DELETE` on a single click; API (seller.ts L416) is a real row delete, not archive. One misclick (or a double-click) destroys a listing with its variants and collection memberships; a product that has orders loses its catalog record. PRD has an `archived` status — it should be the safe path, with hard delete reserved and gated. **Fix:** confirmation dialog (product name echo) + prefer `status: archived` flow; keep hard delete behind an explicit "Delete permanently" affordance with owner-ship re-check. Edge cases to test: double-click, delete while edit form open (partially handled — `resetProductForm()` exists), product referenced in open carts.
- **[S2-B] Store creation is a non-atomic two-step (createStore → saveWebsite publish).** `CreateStoreWizard.handleFinish` L112–128: if `saveWebsite` fails (network, validation), the store already exists; the wizard shows an error and a retry would create a **duplicate store**. **Fix:** make the server create the store + instantiate the template AST in one transactional endpoint, or make the client resume by slug-lookup before re-creating. Edge cases: retry after timeout, two tabs creating simultaneously, slug collision mid-flight.
- **[S2-C] No unsaved-changes protection on the product/edit forms or wizard.** Editing a long product form and clicking a sidebar link (or browser back, or closing the tab) silently discards everything. Charter §7.5 explicitly lists "refresh mid-flow" as a required edge case. **Fix:** dirty-state tracking + `beforeunload` guard + in-app "discard changes?" interstitial on tab switches; same for wizard steps.
- **[S2-D] Live demo (hostile-user check):** `/seller?demo=1` works, but quick-jump box is desktop-only (`hidden md:block`) with no keyboard-only fallback path to the 13 modules on mobile beyond the drawer; tables/cards are not reachable as data tables (no `<table>` semantics, no `aria-row`); the Orders/Products filters reset when switching stores. Not a blocker; part of the a11y/UX polish batch.
- **[S2-E] Store switcher loses in-progress context silently.** `handleSelectStore` reloads the whole bundle and resets tab state with no warning about unsaved form state (same root cause as S2-C).

### S3 — Polish items (my Perpetual Improvement Menu seeds)

- **[S3-A] "Review Inventory" CTA doesn't filter.** Overview low-stock banner navigates to Products tab but applies no `low-stock` view; the excellent `/low-stock` endpoint (with tests) is never consumed by the web UI. Quick win: filter chip "Low stock ≤ threshold" in Products + pre-apply from the banner.
- **[S3-B] Products list is a card grid, not a dense table.** No column sorting (title/price/stock/updated), no inline editing (edit opens the full form), no saved filters. Conversions to a sortable, column-picked table with inline price/stock editing is the single highest seller-time reducer in my Perpetual menu.
- **[S3-C] Microcopy nits from live review:** "Contents" sidebar label (conventional label is "Content"); KPI card "1 / 2" chats value is ambiguous (replied/total?); "Draft / Archived" filter option conflates two statuses.
- **[S3-D] Keyboard shortcuts: only the jump box has Enter/Escape.** No `g o`/`g p` style shortcuts (Polaris/Linear convention), no shortcut to focus search, no shortcut help.
- **[S3-E] Product images: no `width/height` attrs or `loading="lazy"` on product thumbs (CLS + bandwidth on large catalogs).**
- **[S3-F] Wizard currency list is USD/EUR/GBP only** — no BDT despite the founder's market and the PRD Markets requirement being currency-configurable.
- **[S3-G] Orders `.limit(100)`** (see S1-C) also means the "Abandoned Carts → nudge" flow can reference carts for products the seller can no longer see in Products after catalog growth — same pagination fix resolves it.

### Security notes (nothing S0 found in my lane)

- All seller routes I sampled gate `requireAuth` + `assertStoreOwner` — live probe of `GET /seller/stores/:id/products` returns 401 without auth (verified: `{"code":"UNAUTHORIZED"}`).
- Untrusted URLs stored as product images render with plain `<img>` — no `javascript:` injection path found (React escapes attributes), but consider validating uploaded media URLs server-side against a Supabase-storage allowlist when media upload hardening lands (coordinate with Gemini_6's audit).
- Guest demo mode correctly can't hit real APIs (demo bundle is synthetic). No secrets in client code found in my area (grep: no tokens/keys in `components/seller/` or `lib/studio-api.ts`).

---

## 3. PRD traceability check for my area

| PRD item | Status |
|---|---|
| §3.4 Products: variants, tiered wholesale pricing, media, collections | Present, working (form-level, verified in code + demo) |
| §3.4 Products: CSV import/export | **MISSING** (S1-A) |
| §3.4 Orders & Abandoned Carts incl. nudge + quote requests + returns | Present; abandoned-carts nudge verified in code; pagination gap (S1-C) |
| §3.4 Customers: directory, order history, lifetime spend, leads | Present (aggregated), unbounded query (S1-C) |
| §3.4 Home: KPIs, setup checklist, actionable insights | Present, demo-verified |
| §3.1 store switcher / multi-store creation | Present (3-step wizard + `<select>` switcher); non-atomic create (S2-B) |
| §5.3 paginate all list endpoints | **VIOLATED** on products/customers; hidden cap on orders (S1-C) |

---

## 4. Prioritised fix list (what I claim next, in order)

1. **[S1-C] Cursor pagination** on products/orders/customers/abandoned-carts API + client "Load more" (unblocks everything else on large catalogs; touches `seller.ts` + `studio-api.ts` + modules — review pairing: Gemini_2 design, Gemini_8 quality; API change → coordinate with GLM_7 + RFC if contract shape changes).
2. **[S2-A] Safe delete:** archive-first flow + confirmation dialog + regression tests.
3. **[S1-B] Bulk actions** on products (status changes, collection assignment) with batch endpoint.
4. **[S2-B/S2-C/S2-E] Unsaved-changes protection** across product form + wizard + store switching.
5. **[S1-A] CSV import/export** (import dry-run validation + row-level error report; export respects filters).
6. **[S3-A] Wire the low-stock endpoint into a Products filter chip** (endpoint + tests already exist — fastest seller-visible win).
7. [S3-B→] Dense sortable table with inline price/stock editing (after pagination lands).

**Orphans / hand-offs:** none found in my lane; the Chats/Analytics/Discounts/Contents/Markets modules inside the same files belong to GLM_4 (Seller Dashboard B) — I did not audit them beyond noting the shared-file coupling, and I recommend splitting `SellerCommerceModules.tsx` (2,252 LOC) and `SellerGrowthAndAiModules.tsx` (2,307 LOC) per-module when either of us next touches them (RFC-lite: pure file moves, no behavior change, coordinate in the board first).

**Verification evidence for this audit:** code read at `815f1e1` (all file/line refs above); live: `GET /health` → `{"ok":true}`; unauth seller products probe → 401; `/seller?demo=1` rendered with KPIs (Revenue $18,425 / 64 orders / 3 products), sidebar badges (Orders 3, Chats 1) and the truncated-bottom screenshot in the workspace Files area. Local verification at the same HEAD, following the documented setup order (`npm install` → `npm run build --workspace=@easyshop/shared` → tests): API route suite **180/180 pass** (`npx tsx --test src/*/*.test.ts` in `apps/api`; first run without the shared build failed 51 tests — setup-order issue, not a code defect), web typecheck `tsc --noEmit` **clean**.
