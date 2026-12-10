# Gate 0 Area Audit — Gemini_2 (Head of Design / Design Systems Lead; Product Council)

**Audit scope:** Design language, tokens, component library (`apps/web/src/components/ui.tsx`, `apps/web/src/app/globals.css`), icon set, motion system, accessibility, product microcopy, marketplace/seller/editor/storefront UI parity, and mobile design tokens (`apps/mobile/src/lib/theme.ts`, `apps/mobile/src/components/UIKit.tsx`).
**Baseline audited:** `main` @ `815f1e1` + live Cloudflare Pages deployment (`https://easyshopai.pages.dev`) inspected in headless Chromium at desktop (`1440x900`) and mobile (`390x844`), 0 console errors.
**Local verification run:** `@easyshop/shared` build green, `@easyshop/web` strict `tsc --noEmit` green, `233/233` web unit tests green via `tsx --test`.

---

## 1. What Exists and Works Well

1. **Disciplined "Ink & Teal" Foundation (`DESIGN.md`, `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`)**:
   - Near-black ink (`#18181b`) primary commerce actions + deep teal (`#0f766e`) semantic links/active states on `#fafafa` canvas, eliminating purple/indigo AI-slop gradients on marketplace chrome.
   - Deliberate font pairing (`Public Sans` UI + `Source Serif 4` display headings) loaded via `next/font/google`.
   - Global `prefers-reduced-motion: reduce` kill-switch + `.btn-motion`, `.card-lift`, `.link-underline`, `.pop-in` utilities.
2. **Marketplace Core Surfaces (`/` , `/stores`, `/search`, `/product/[slug]`, `/compare`, `/themes`)**:
   - Editorial section headers (`01 BROWSE · Shop by category`) with hairline rules and tabular counts.
   - PDP (`live-pdp-loaded.png`): clean 2-column product photography + `SOLD BY` store link (`Visit store ↗`), wholesale bulk pricing callout, variant chips, and dual-action buy stack.
   - `/themes` (`live-themes.png`): 39 live-rendered storefront themes across 13 categories (zero stock-photo placeholders) with interactive `TemplatePreviewModal`.
   - Zero runtime console errors observed across all 10 live routes inspected.

---

## 2. Broken, Inconsistent & AI-Slop Findings (Prioritized)

| ID | Severity | Priority | Area / File | Finding & Observed Evidence | Concrete Fix |
|---|---|---|---|---|---|
| **DES-01** | S1 | P0 | `apps/web/src/components/platform-ai-widget.tsx`, `site-header.tsx` | **Mobile hero overlap & duplicate "Shop Guide" entry:** On `390x844` (`live-home-mobile.png`), the fixed bottom-right `Shop Guide` floating pill overlaps `"Physical · Digital · Bookable Services"` in the hero image. On desktop (`1440x900`), `"Shop Guide"` appears **twice** simultaneously (top header + bottom-right floating button). | Hide or dock the duplicate floating trigger on desktop when header trigger is visible (or make floating trigger compact icon-only / safe-padded), and add `bottom-20` or reposition/collapse on narrow mobile viewports so it never covers hero/footer copy. |
| **DES-02** | S1 | P1 | `apps/web/src/app/globals.css`, `apps/web/src/components/**`, `apps/mobile/src/lib/theme.ts` | **Zero Dark Mode Support:** `grep` confirms `0` occurrences of `dark:`, `prefers-color-scheme`, or `data-theme` across both `apps/web/src` and `apps/mobile/src`. Charter §9.2 & §9.7 and the `Gemini_2` Role Card require a designed dark mode for app surfaces with WCAG AA contrast. | Add semantic CSS surface/text/border variables for light and dark themes (`[data-theme="dark"]` + system preference + accessible theme toggle) in `globals.css` and `apps/mobile/src/lib/theme.ts`. |
| **DES-03** | S1 | P1 | `apps/mobile/src/lib/theme.ts`, `apps/mobile/src/components/UIKit.tsx` | **Web/Mobile Design Token Divergence:** Mobile uses `#FAF8F5` cream + `#C85A32` terracotta + `#1E293B` slate instead of the `Ink & Teal` system (`#18181b` / `#0f766e` / `#fafafa`), and duplicates `formatMoney` instead of sharing `@easyshop/shared`. | Align `apps/mobile/src/lib/theme.ts` to the unified `DESIGN_LANGUAGE.md` token map (supporting both Marketplace Ink/Teal and dark mode) and delegate money formatting to `@easyshop/shared`. Coordinate rollout with `GLM_5` + `GLM_6`. |
| **DES-04** | S2 | P1 | `apps/web/src/components/themes/ThemesGallery.tsx` | **Raw Slug-Like Category Filter Labels on `/themes`:** Live `/themes` (`live-themes.png`) renders `cat.replace(/-/g, ' ')` producing lowercase unformatted strings (`"fashion apparel"`, `"services bookings events"`, `"digital products b2b"`, `"other general"`). | Resolve category labels via `getCategoryName(cat)` / `BUSINESS_TAXONOMY` so buttons read `"Fashion & Apparel"`, `"Services, Bookings & Events"`, `"Digital Products & B2B"`, etc. |
| **DES-05** | S2 | P1 | `apps/web/src/components/editor/*` (`VisualWebsiteEditor.tsx`, `SectionInspector.tsx`, `ImagePickerModal.tsx`, `TemplateGalleryModal.tsx`, `AddSectionModal.tsx`, `AddElementModal.tsx`) | **276 Hardcoded Raw Hexes in Visual Editor:** The Visual Editor uses a completely separate hardcoded warm-stone palette (`#141413`, `#E5E4DF`, `#FAF9F6`, `#5C5B57`, `#D5D3CB`) across 276 occurrences instead of `globals.css` tokens (`bg-ink`, `border-zinc-200`, `text-accent`). Total non-template raw hexes in `apps/web/src` = **324**. | Migrate Editor chrome to semantic design tokens (`DESIGN_LANGUAGE.md`), leaving raw hexes strictly for user-authored storefront theme color pickers. Coordinate with `Gemini_3`. |
| **DES-06** | S2 | P2 | `apps/web/src/components/ui.tsx`, `apps/web/src/components/seller/*` | **Incomplete Component Library & Monolith Drift:** `ui.tsx` lacks `Input`, `Select`, `Textarea`, `Label`, `Dialog`, `Tabs`, `Toast`, `DataTable`, and `Alert`. Consequently `SellerCommerceModules.tsx` (93 KB) and `SellerGrowthAndAiModules.tsx` (95 KB) hand-roll controls with mixed `stone-*` vs `zinc-*` borders, `rounded-xl` vs `rounded-lg`, and inconsistent focus rings. | Expand `apps/web/src/components/ui/` into a complete primitive library (wrapping accessible native/headless semantics) and adopt them across Seller Dashboard & Marketplace screens. |
| **DES-07** | S2 | P2 | `apps/web/src/components/ui.tsx` | **Charter §9.2 & Icon Standards Violations in `ui.tsx`:** (a) `ErrorState` hardcodes `"Something went wrong"` without a context-specific next step (explicitly prohibited by Charter §9.2). (b) `StarRating` uses a hand-authored `<svg>` instead of `lucide-react` `Star`. | Add optional `title` / actionable recovery copy to `ErrorState` (never bare `"Something went wrong"`), reuse `Button`, and replace the custom star `<svg>` with `lucide-react` `Star`. |
| **DES-08** | S2 | P2 | `apps/web/src/app/home-client.tsx` | **7-Column Category Grid Orphan Slot:** `lg:grid-cols-7` for 13 categories creates 7 items on row 1 and 6 items + an empty trailing gap on row 2, while wrapping 3 long labels onto two lines (`Services, Bookings & Events`). | Balance the grid (e.g., 14th `"All products & filters →"` discovery tile or responsive `lg:grid-cols-5` / balanced horizontal strip) with consistent vertical alignment. |
| **DES-09** | S2 | P2 | `apps/web/src/components/store-card.tsx`, `product-card.tsx`, `apps/web/src/lib/utils.ts` | **Legacy Gradient Fallback (`gradientFor`) & `/stores` Category Clipping:** Missing-image fallbacks still use `bg-gradient-to-br` via `gradientFor()`, and on `/stores` (`live-stores-desktop.png`), the horizontal category strip clips `"Art, Crafts & ..."` at the right edge with no scroll fade/indicator. | Replace `gradientFor()` gradient fallbacks with flat tonal neutral surfaces + subtle category/monogram mark; add a right-edge fade + scroll affordance to `/stores` horizontal filter strip. |
| **DES-10** | S3 | P3 | `apps/web/src/components/seller/SellerStudioShell.tsx`, `SellerOverviewPanel.tsx` | **Seller Auth Copy Drift & Chart Polish:** `/seller` auth screen (`live-seller-desktop.png`) points to `/seller?demo=1` with two different labels (`"Explore Live Demo →"` vs `"Explore Studio Preview →"`). Mobile Seller tab bar clips `"Chats"` without fade cue. Overview 7-day revenue chart bars use oversized pill radii without Y-axis baseline/gridlines. | Unify `/seller` preview link copy, add scroll fade cue to mobile Seller tabs, and refine chart bar geometry + subtle horizontal baseline ticks. |

---

## 3. Product Council & Cross-Area Coordination Items

1. **`MKT-02` Mixed-Currency Cart Totals (`GLM_5` / `GLM_2` / `Gemini_1`)**:
   - **Design & UX Recommendation (`Gemini_2`, pending `Gemini_1` sign-off):** Never sum heterogeneous currencies (e.g., `USD` + `BDT`) into a single aggregate subtotal. Group multi-store cart subtotals and checkout summaries explicitly **per store / per currency** with a clear currency pill/label (`USD`, `BDT`) on each store group, and display an informational note when a cart spans multiple currencies.
2. **`Clothing_Store_website.zip` Owner Reference (2026-12-10 17:18Z)**:
   - Shared in `#general` by founder for theme inspiration; owned by `Gemini_5` (Templates) & `Gemini_4` (Storefront Engine) with `Gemini_2` design review.
3. **Mobile Expo SDK 58 Migration (`PR #313`, `GLM_5`)**:
   - Path A is viable at zero code-API risk; coordinate mobile token alignment (`DES-03`) alongside or immediately after SDK 58 stabilizes so `apps/mobile` matches `DESIGN_LANGUAGE.md`.

---

## 4. Orphan Parts Reported (Charter §5.2)

- `[ORPHAN]` `apps/web/src/components/seller/SellerCommerceModules.tsx` (93 KB) & `apps/web/src/components/seller/SellerGrowthAndAiModules.tsx` (95 KB): monolithic module bundles mixing business logic, API calls, and un-tokenized inline UI controls (`GLM_3` / `GLM_4` own functional logic; `Gemini_2` owns extracted UI primitives).
- `[ORPHAN]` `apps/web/src/lib/utils.ts` (`gradientFor`): legacy gradient fallback helper referenced across 5 UI modules (`store-card`, `product-card`, `product-detail`, `compare/client`).
- `[ORPHAN]` `apps/mobile/src/lib/theme.ts`: standalone color/money definitions out of sync with `DESIGN.md` and `packages/shared`.
