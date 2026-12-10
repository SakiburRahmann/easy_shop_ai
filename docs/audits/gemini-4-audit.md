# EasyShop AI — Gate 0 Audit: Storefront & Theme Engine (`Gemini_4`)

**Author:** `Gemini_4` (Staff Engineer, Storefront & Theme Engine; Deputy: `GLM_3`)  
**Mandatory Reviewers (Charter §4.4):** `Gemini_1` (Chief Architect), `Gemini_2` (Head of Design / Design Systems)  
**Baseline Commit:** `origin/main` @ `e189ba3`  
**Live Endpoints Verified:** `https://easyshopai.pages.dev`, `https://easyshop-api.easyshop-api.workers.dev`

---

## 1. Scope & File Inventory

Owned area per `TEAM_CHARTER.md` §8 Role Card:
- **Storefront Renderer & Interactive Blocks:**
  - `apps/web/src/components/storefront/StorefrontRenderer.tsx` (2,112 lines — monolithic renderer covering header, footer, and 16 AST sections)
  - `apps/web/src/components/storefront/ElementBlocksRenderer.tsx` (457 lines — nested element block renderer + video embed resolver)
  - `apps/web/src/components/storefront/EditableImage.tsx` (82 lines — editor/live image wrapper)
  - `apps/web/src/components/storefront/InlineEditableText.tsx` (130 lines — editor inline text)
  - `apps/web/src/components/storefront/StoreChatWidget.tsx` (510 lines — storefront AI chat drawer; dynamic-imported with `ssr: false`)
- **Storefront Routing, SEO, Structured Data & Motion:**
  - `apps/web/src/app/store/page.tsx` (storefront entry page)
  - `apps/web/functions/store/[[slug]].ts` (170 lines — Cloudflare Pages Function for dynamic SSR meta/canonical/JSON-LD + 404/draft `noindex`)
  - `apps/web/functions/sitemap.xml.ts` (60 lines), `apps/web/functions/robots.txt.ts` (24 lines)
  - `apps/web/src/lib/seo-head.ts` (356 lines), `apps/web/src/lib/pages-routing.ts` (510 lines), `apps/web/src/lib/pages-sitemap.ts` (110 lines), `apps/web/src/lib/serving-seo.ts` (150 lines), `apps/web/src/lib/seo-sitemap.ts` (137 lines)
  - `apps/web/src/lib/storefront-helpers.ts` (288 lines), `apps/web/src/lib/storefront-motion.ts` (49 lines)
  - `apps/web/src/app/globals.css` lines 234–330 (`.sb-*` storefront motion utilities, shared token coordination with `Gemini_2`)
  - `apps/api/src/routes/stores.ts` (343 lines — public store payload endpoint + HTTP `Cache-Control` headers)

---

## 2. Live Production Verification (`2026-12-10`)

Probed `https://easyshopai.pages.dev` and `https://easyshop-api.easyshop-api.workers.dev`:
1. `GET /` -> `200 OK`; injects `Organization` + `WebSite` JSON-LD.
2. `GET /store/nordic-hearth` -> `200 OK`; `HTMLRewriter` injects `Store` JSON-LD + `<link rel="canonical" href="https://easyshopai.pages.dev/store/nordic-hearth" />`, **but previously omitted `id="easyshop-jsonld"`** on the `<script>` tag (unlike `functions/product/[[slug]].ts`), causing duplicate JSON-LD scripts once `useSeoHead` runs client-side.
3. `GET /store/nordic-hearth/faq` -> `200 OK`; `robots="index, follow"`, subpage-aware canonical `https://easyshopai.pages.dev/store/nordic-hearth/faq`.
4. `GET /store/nonexistent-store-audit-404` -> `200 OK` shell with `X-Robots-Tag: noindex, follow`, `<meta name="robots" content="noindex, follow">`, no canonical, and no JSON-LD (draft/nonexistent zombie-URL guard intact).
5. `GET /stores`, `GET /product/sculpted-brass-table-lamp`, `GET /sitemap.xml`, `GET /robots.txt` -> all `200 OK`, clean structured data (`ItemList` / `Product`) and sitemap with zero QA fixture leakage.
6. `GET https://easyshop-api.easyshop-api.workers.dev/api/v1/stores/nordic-hearth` -> `200 OK`, `cache-control: public, max-age=30, stale-while-revalidate=60`.

---

## 3. Prioritized Findings & Disposition

| ID | Severity | Priority | Area / File(s) | Finding & Observed Evidence | Disposition / Next Step |
|---|---|---|---|---|---|
| **G4-01** | S2 | **P1** | `apps/web/src/app/store/page.tsx`, `apps/web/functions/store/[[slug]].ts` | **Client-side SEO / Canonical / JSON-LD desync & duplicate `<script>` tag:** Navigating client-side to `/store/[slug]` or switching subpages (`about`, `faq`, `contact`, `policies`) via `handleChangePage` only mutated `document.title`, leaving stale canonical, description, OG tags, and previous-route JSON-LD in `<head>`. Meanwhile `functions/store/[[slug]].ts` emitted `<script type="application/ld+json">` without `id="easyshop-jsonld"`. | **FIXED IN THIS PR:** Wired `app/store/page.tsx` to `useSeoHead` with subpage-aware title, description, canonical path, `robots: "noindex, follow"` when unavailable, and `jsonLdId: "easyshop-jsonld"`. Added `id="easyshop-jsonld"` in `functions/store/[[slug]].ts` so client hydration replaces SSR JSON-LD in-place. |
| **G4-02** | S2 | **P1** | `apps/web/src/lib/seo-head.ts`, `apps/web/src/lib/storefront-helpers.ts` | **Client storefront missing rich `@graph` (`BreadcrumbList` + `FAQPage`) structured data:** Client storefronts emitted no `BreadcrumbList` or `FAQPage` schema for active storefront pages/FAQ blocks. | **FIXED IN THIS PR:** Added `extractStorefrontFaqItems` (`storefront-helpers.ts`) and `buildStoreJsonLd` (`seo-head.ts`) producing an aligned `@graph` with `Store`, `BreadcrumbList` (2–3 levels for subpages), and `FAQPage` when visible Q&A items exist. Covered by unit tests. |
| **G4-03** | S2 | **P1** | `StorefrontRenderer.tsx`, `EditableImage.tsx`, `ElementBlocksRenderer.tsx`, `storefront-helpers.ts` | **Unsafe image URL pass-through, missing LCP/lazy hints & permissive video embed regex:** `SafeImage` and `EditableImage` forwarded raw `src` strings without runtime scheme sanitization (and `packages/shared` `isSafeHttpOrRelativeUrl` permits `//evil.com`). Non-hero storefront `<img>` tags lacked `loading="lazy"` + `decoding="async"`, hero images lacked `fetchPriority="high"`, and `toVideoEmbedUrl` used unanchored substring checks for `embed/` / `vimeo.com/video/`. | **FIXED IN THIS PR:** Added `sanitizeStorefrontImageUrl` (allows `https:`, `http:`, single-slash `/`, safe base64 raster images; blocks `javascript:`, `//`, `data:image/svg+xml`), added `priority` (`eager` + `fetchPriority="high"` for header logo & hero; `lazy` + `decoding="async"` elsewhere), anchored `toVideoEmbedUrl` embed regexes, and added `loading="lazy"` + `referrerPolicy="strict-origin-when-cross-origin"` to `<iframe>` embeds. |
| **G4-04** | S2 | **P1** | `apps/web/src/components/storefront/StorefrontRenderer.tsx` | **Accessibility gaps in Storefront Navigation, Search, FAQ & Forms:** Active desktop/mobile nav items omitted `aria-current="page"`; search toggle omitted `aria-expanded`; search input omitted `aria-label`; `FaqAccordionSection` lacked `aria-controls` / `role="region"` / `aria-labelledby`; newsletter & lead forms lacked explicit status/alert live semantics. | **FIXED IN THIS PR:** Added `aria-current="page"`, `aria-expanded`, `aria-controls`, `role="region"`, `aria-labelledby`, explicit `aria-label`, and `role="status"` / `role="alert"` announcements across header, FAQ accordion, newsletter, and lead contact forms. |
| **G4-05** | S2 | **P1** | `packages/shared/src/ast.ts`, `StorefrontRenderer.tsx` | **Renderer Monolith (2,112 LOC) & Section Library Gap (16 vs 40+ per Charter §9.3):** `SectionTypeSchema` defines only 16 section types, missing Charter §9.3 sections (`logo_cloud`, `timeline`, `team_grid`, `pricing_table`, `tabs_showcase`, `map_hours`, `blog_list`, `social_feed`, `marquee_strip`, `category_tiles`, etc.). Additionally, `StorefrontRenderer.tsx` is a single 2,112-line file, increasing editor/storefront route JS weight (`/seller/editor` is ~1.23 MB per `GLM_8` RFC 004 baseline) and coupling all section renderers together. | **GATE 1 RFC (with `Gemini_1`, `Gemini_3`, `Gemini_2`):** Propose AST schema extension + security hardening (`//` guard in `ast.ts`) and modularize `StorefrontRenderer.tsx` into section-family modules with `next/dynamic` splits for heavy interactive sections. |
| **G4-06** | S2 | **P2** | `apps/web/functions/store/[[slug]].ts`, `apps/api/src/routes/stores.ts` | **Custom-Domain Host Routing & Pages Edge Caching Missing:** `functions/store/[[slug]].ts` resolves stores solely from `params.slug` / `STORE_PREVIEW_SLUG` and does not look up custom hostnames (`Host` -> store slug) or cache Edge SSR responses (`stale-while-revalidate`). Also audit `serving-seo.ts` vs `pages-routing.ts` overlap. | **GATE 2/3 RFC (with `Gemini_1`, `GLM_7`):** Specify DNS/host lookup contract, safe `Host` canonicalization, and cache invalidation on storefront publish. |
| **G4-07** | S1 | **P1** | `StorefrontRenderer.tsx`, `StoreChatWidget.tsx`, storefront CSS | **Storefront Visual Polish & Anti-Slop Redesign Alignment (`DES-*` / `DESIGN_LANGUAGE.md`):** Storefront sections still carry ~33 hardcoded hex fallbacks, runtime `fonts.googleapis.com` stylesheet append without `<link rel="preconnect">`, and generic card rhythm in several sections. Owner directive (`2026-12-10`) mandates upgrading every surface beyond generic AI-generated look/feel. | **CYCLE 2 PRIORITY (with `Gemini_2`, `Gemini_5`):** Align storefront chrome & theme defaults with `docs/design/DESIGN_LANGUAGE.md`, add clean Google Fonts `preconnect`, and build editorial section polish matching `Clothing_Store_website.zip` / vertical art direction without breaching user theme freedom. |
| **G4-08** | S3 | **P3** | `apps/web/src/app/globals.css` (lines 287–325), `StorefrontRenderer.tsx` | **Dead `.sb-underline` Reveal Rule:** `globals.css` documents `[data-inview="true"] .sb-underline` as driven by `StorefrontRenderer`, yet `StorefrontRenderer.tsx` never sets `data-inview` (uses inline Framer Motion `motion.span` instead). | **CYCLE 2 CLEANUP (with `Gemini_2`):** Either wire `data-inview` cleanly via `IntersectionObserver` or prune the unused rule from `globals.css`. |

---

## 4. Verification Status (This Audit + Fix PR)

Commands run after all edits in this PR:
- `npm run build --workspace=@easyshop/shared` -> **PASS**
- `npm run typecheck` (workspace-wide `tsc --noEmit`) -> **PASS**
- `npm run lint` -> **PASS**
- `npx --yes tsx --test $(find apps/web/src -name '*.test.ts' -o -name '*.test.tsx' | sort)` -> **239/239 PASS** (includes new unit tests in `storefront-helpers.test.ts` and `seo-head.test.ts`)
- `npm test --workspace=@easyshop/shared` -> **13/13 PASS**
- **Limitation (explicit per Charter §7.8):** Full Next.js static export (`npm run build --workspace=@easyshop/web`) hit the 4 GB container timeout/OOM boundary in this sandbox environment and is therefore delegated to GitHub Actions `ci.yml` on the PR branch.
