# EasyShop AI — Design System ("Ink & Teal")

**Status:** Active standard for all web UI work.
**Origin:** Owner directive 2026-12-06 — "our platform needs heavy UI/UX improvement. The entire
platform is basically AI slop looking at the moment… remove them from our platform and replace them
with professional human made design."

This file is the team's design memory: it defines what "AI slop" means concretely, what we replace
it with, and the tokens every UI change must use.

## 1. What "AI slop" looks like (traits we explicitly remove)

Researched from design-community write-ups on AI-generated UI (purple-gradient heroes, glassy
panels, repeated card grids) and NN/g e-commerce guidelines:

| Trait (forbidden)                                        | Why it reads as slop |
| -------------------------------------------------------- | -------------------- |
| Purple/indigo gradients on heroes, buttons, badges        | The #1 tell of generated UI; also fails contrast in many pairings |
| Gradient buttons (`bg-gradient-to-r from-X to-violet`)    | Decorative, not semantic; every AI template does it |
| One accent color (default Tailwind indigo) on everything  | No hierarchy; buttons, links, badges, focus all identical |
| Emoji/pastel-circle icon tiles for every category         | Filler decoration instead of information |
| Uniform `rounded-2xl` + big shadows on all surfaces       | Consistency without intention |
| Large empty hero with generic copy ("Launch in minutes")  | Filler prose, weak product connection |
| Random bright gradient placeholders for missing images    | Reads as unfinished generation |

## 2. Our replacement system

### 2.1 Color tokens (defined in `apps/web/src/app/globals.css` `@theme`)

- `ink` `#18181b` — primary commerce actions (Add to cart, Sign up, Apply filters, AI Assistant).
  Flat, never a gradient. Hover: `ink-strong` `#2e2e33`.
- `accent` `#0f766e` (deep teal) — links, active tabs/chips, selected variants, focus rings.
  Hover: `accent-strong` `#115e59`; tint: `accent-soft` `#f0fdfa`.
- Neutrals — zinc scale for surfaces/borders; white cards on `#fafafa` canvas.
- Semantic: red-600 (sale/errors), amber (ratings/warnings), emerald (wholesale/success).
- **Rule: purple/indigo/violet/fuchsia may not appear on any new UI surface.**

### 2.2 Typography (via `next/font` in `app/layout.tsx`)

- Body/UI: **Public Sans** (`--font-sans`), 15px base, zinc-700 body text.
- Display headings: **Source Serif 4** (`font-display`), semibold, tracking-tight — page titles
  (h1) on marketplace pages, auth pages, dark bands. A serif display face is the fastest way to
  look hand-made (Etsy-style editorial) instead of template-made.
- Scale: h1 26–30px display · h2 18–20px sans semibold · body 14–15px · captions 12px.

### 2.3 Surfaces & controls

- Cards: `rounded-lg` (8px), `border-zinc-200`, one subtle shadow. Lift on hover: -2px + border
  darkens (`.card-lift`).
- Buttons (components/ui.tsx): primary = ink; secondary = teal; outline/ghost = neutral; focus
  ring = teal 2px offset. No gradients, no glow.
- Inputs/selects: `rounded-lg border-zinc-300`, focus `border-ink` + soft ink ring; teal ring on
  header search.
- Dark bands (e.g. stores directory header): flat `bg-ink` + serif heading, no gradient.
- Badges: neutral slate/amber/emerald/red only.

### 2.4 Motion & states

- 150–300ms ease transitions only; entrance animations ≤ 0.5s, 10–24px travel.
- Every interactive element: hover, focus-visible (teal outline), disabled, loading states.
- Empty states get a concrete illustration (see `EmptyStateIllustration`) or concrete next-step
  copy — never "No data".

#### 2.4.2 Marketplace wave 3 additions (GLM_6 — editorial auth + header/CTA polish)

Builds on motion v2 (`<Reveal>`, `.btn-motion`, storefront `sb-*`) — do not duplicate those.

| Utility | What it does | Where to use |
| --- | --- | --- |
| `.pop-in` | 0.3s scale pop when a value changes | Cart badge (`key={count}` re-trigger) |
| Header scroll shadow | `shadow-[0_6px_20px_-12px]` + border after 8px scroll | `site-header.tsx` |
| Category tile hover cue | Icon `group-hover:scale-110` + teal underline draws from center | Category grids |
| CTA arrow slide | `group-hover:translate-x-1` ArrowRight on primary links | Hero + seller band |
| `AuthSplitLayout` | Editorial ink panel (serif headline, value bullets, trust chips, seller quote) beside the form column; staggered bullets via `<Reveal index>`; no gradients, no glass | `/register`, `/login` |

All of it inherits the global `prefers-reduced-motion` kill-switch in `globals.css`.

## 3. Reference points we design against

- **Amazon** — information-dense cards, price-first hierarchy, restrained color.
- **Etsy** — serif display accents, human/tactile tone, single warm accent.
- **ASOS** — flat near-black chrome, typography carries the brand.
- **NN/g e-commerce guidelines** — welcoming homepage, clear product organization, expose
  listings + subcategories, readable line lengths (45–90 chars).

## 4. Rules for agents changing UI

1. Never reintroduce gradients, purple-family colors, glassmorphism, or new accent hues.
2. Use the tokens above (`bg-ink`, `text-accent`, `font-display`, `card-lift`) instead of raw
   hexes or ad-hoc Tailwind one-offs.
3. Colors may be adjusted only here (globals.css `@theme`) so the whole platform stays coherent.
4. Test both light rendering and keyboard focus after any control change.
5. Marketplace storefronts (seller-authored AST) may use their own palette — this system governs
   the platform chrome.

## 4. Storefront theme lane standard (GLM_6 — owner directive 2026-12-09 18:57Z)

The seller-facing theme surfaces (CreateStoreWizard step 3, editor TemplateGalleryModal) follow
the Shopify Theme Store pattern (researched against shopify.com/blog/shopify-themes + the owner's
reference screenshots). The final system after the preview-trio deconfliction:

1. **Cards are live renderings, never stock photos.** `components/templates/TemplatePreview.tsx`
   (GLM_8, #260) renders a scaled live miniature of the real AST design per card
   (`data-template-preview-fonts` lazy font links). Cards can never drift from what applies.
2. **A full interactive preview exists at selection time.** `editor/TemplatePreviewModal.tsx`
   (GLM_5, #248) renders the REAL `StorefrontRenderer` on the template AST with Desktop/Mobile
   viewport toggles and demo-catalog labeling.
3. **Variety is enforced, not aspirational (GLM_6 #261).** 39 templates (3 per category). The
   template test fails CI if any category's templates share an accent + display typeface +
   hero layout signature — "generic sameness" cannot ship.
4. **Template copy rules (anti-slop).** Concrete numbers, product-specific nouns, no
   "unlock/seamless/everything you need", no emoji, no purple-gradient heroes. Max two
   complementary typefaces per theme; each wave documents design intent in `presets.ts`
   comments (see the VARIETY WAVE block).
5. **Verification harness.** `scripts/e2e/glm6_theme_preview_verify.py` walks wizard + gallery
   + preview modal on the built static export (Playwright), asserts the live-card font marker,
   the 39-design gallery count, and 0 console errors; exits non-zero on any failure.
