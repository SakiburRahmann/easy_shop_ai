# Design & UX Competitive Teardowns (project §9.1)

> **Methodology note:** Synthesized from product-design and front-end engineering teardowns of established production platforms (not scraped from live sessions in this container). Every principle extracted here informs `docs/design/DESIGN_LANGUAGE.md` without copying any proprietary code, copy, or brand assets.

---

## 1. Marketplace Surface (Amazon, Etsy, Daraz)

- **Information Hierarchy & Density (Amazon / Daraz):**
  - Price, rating count, fulfillment type/speed, and primary action (`Add to cart`) scan in a single vertical eye pass without decorative filler.
  - Facet sidebars keep active filters immediately clearable (`Clear all` chip row) and show live facet counts `(N)` before clicking.
  - PDPs pair a clean left gallery with a high-clarity right buy-box (`Sold by` store provenance link, variant matrix with immediate stock/price update, quantity stepper, primary + secondary actions).
- **Editorial Craft & Maker Provenance (Etsy):**
  - Serif display headings (`Source Serif 4`) soften dense commerce grids and signal independent brands rather than generic drop-ship templates.
  - Store cards foreground the merchant's visual identity (cover + square emblem + preview thumbnails + follower trust + `Visit Store` CTA).
- **Anti-Slop Takeaway:** Zero gradient pills, zero decorative emoji tiles, strict 1-line/2-line clamping with consistent card heights so rows align horizontally.

---

## 2. Seller Admin Surface (Shopify Polaris, Stripe Dashboard, Linear)

- **Calm Spatial Restraint (Shopify Polaris / Stripe):**
  - Neutral canvas (`#fafafa` light / `#09090b` dark) with crisp 1px borders (`#e4e4e7` / `#27272a`) instead of heavy drop shadows.
  - Data tables and lists prioritize scannability: tabular numerals (`tabular-nums`), explicit status badges (semantic green/amber/red/neutral), sticky or clear bulk action bars, and pagination (`Load more` or cursor controls) with explicit remaining counts.
  - Destructive actions (deleting products, revoking codes) always use two-step confirmation or archive-first defaults.
- **Command Speed & Keyboard Clarity (Linear):**
  - Persistent sidebar navigation + quick command search (`Jump to orders, products, AI...`) + immediate inline feedback without modal fatigue.
  - Empty states teach the seller the next concrete step (`Add your first product`, `Create a discount code`) rather than showing `"No data"`.

---

## 3. Storefront Themes & Visual Editor (Shopify OS 2.0, Odoo Website Builder, Framer, Wix Studio, Webflow)

- **OS 2.0 Schema-Driven Themes (Shopify Theme Store):**
  - Theme cards show **live miniature renderings** of the actual AST rather than deceptive mockups, paired with full interactive desktop/mobile preview before applying.
  - Each vertical category requires distinct typographic voice, palette story, and layout rhythm — never "same hero + 3 cards in a different hue."
- **Child-Simple WYSIWYG Editing (Odoo Website Builder / Framer / Wix Studio):**
  - Click directly on canvas text or images to edit inline; floating contextual section toolbar stays unobtrusive (`Move Up/Down`, `Hide`, `Duplicate`, `Delete`).
  - Left structure rail (Sections / Design / Header / Catalog) + Center live viewport (Desktop / Tablet / Mobile switcher) + Right Inspector (typed controls, undo/redo, clear `Draft` vs `Published Live` state).
  - Editor chrome must remain neutral and quiet (`Ink & Zinc`) so it never fights the merchant's chosen storefront palette.

---

## 4. Micro-Interaction & Visual Craft (Apple, Vercel, Airbnb, Notion)

- **Restrained Motion (Vercel / Apple / Airbnb):**
  - Motion clarifies state transitions (`150ms` tactile press `scale(0.98)`, `250ms` card lift `-2px`, `300ms` drawer/modal ease-out `cubic-bezier(0.22, 1, 0.36, 1)`).
  - Never animate the LCP hero headline/image into `opacity: 0` on initial paint; always honor `prefers-reduced-motion: reduce`.
- **Clean Microcopy (Notion / Stripe):**
  - Error messages always state **what happened** and **how to recover** — never `"Something went wrong"`.
  - Form validation appears inline near the invalid field with `role="alert"` or `aria-describedby` linkage.

---

## 5. Owner Reference Pack Synthesis (`Screenshot_2026-12-09_*` & `Clothing_Store_website.zip`)

Direct synthesis of the reference artifacts uploaded by the project owner:

1. **Shopify (`shopify.com/bd` — Screenshots `165129`, `165415`, `165606`):**
   - **High-Contrast Editorial Hero:** Large-scale display type (`48px–64px`, crisp negative tracking, zero decorative glow) paired with real photography and two clear, non-competing CTAs (`Primary solid` + `Secondary outlined agent trigger`).
   - **Sidekick AI Integration:** AI appears as an intentional, clean floating prompt bar (`"Create a collection of my best selling products"`) rather than an intrusive pill colliding with hero body copy (directly validating `DES-01`).
   - **Structured Onboarding & Grounded Footer:** Numbered step rhythm (`01` / `02` / `03`) and a quiet, high-contrast 4-column footer keep hierarchy effortless.
   - **Platform Constraint Note:** Where reference marketing shots use violet accents for Sidekick, EasyShop AI keeps the **Ink & Teal** semantic system (`#18181b` / `#0f766e`) strictly free of purple/violet gradients per project §6.4.

2. **Amazon (`amazon.com` — Screenshot `171056`):**
   - **Scoped Category Search:** Single top search input prefixed with an explicit category scope dropdown (`All ▾`) reduces zero-result queries and makes browse immediate.
   - **4-Column Merchandising Bento:** Structured category grids (`Discover luxury brands`, `Save on Amazon Devices`) present dense product imagery with clear price/discount callouts (`20% off · Limited time deal`) instead of generic rounded placeholder cards.

3. **Fashion Lookbook Template (`Clothing_Store_website.zip` — Coza Store):**
   - **Theme Store Cadence Blueprint:** Top utility bar + whisper-quiet sticky navigation (`01`), full-bleed editorial slider (`02`), 3-column collection lookbook banners (`Women` / `Men` / `Accessories`) (`03`), and an inline-filterable gallery grid with Quick View & wishlist triggers (`04`).
   - **Takeaway for Theme Presets:** Clothing/Boutique themes (`maintainer` / `maintainer`) should adopt this airy white-space gallery cadence, serif/sans editorial pairing (`Playfair Display` / `Montserrat` / `Plus Jakarta Sans`), and sharp hover CTAs — rather than reusing generic boxed card layouts across verticals.
