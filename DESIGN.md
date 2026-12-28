# EasyShop AI — Atelier Design System

Atelier is the marketplace's visual language: warm, editorial, confident and
alive. It replaces the old Storefront Classic look completely. Think of a
well-made independent shop on a quiet street — cream paper, ink-black type,
one vermilion signal colour and considered motion.

## 1. Principles

1. **Editorial first.** Pages read like a considered magazine: oversized
   Fraunces headlines, numbered sections, generous space, clear hierarchy.
2. **Warm, not cold.** Bone paper and soot ink replace cool greys. One
   vermilion accent carries action and emphasis.
3. **Soft geometry.** Pills for actions, wide radii (`26–36px`) for cards,
   images and stages. Nothing is boxy.
4. **Motion with purpose.** Things rise, settle, count and slide to explain
   change and rhythm. Motion never delays reading and never blocks input.
5. **Content is always visible.** Scroll reveals start visible in HTML and
   only animate when a block is proven to be below the fold.

## 2. Tokens (`apps/web/src/app/globals.css`)

| Token | Value | Use |
| --- | --- | --- |
| `mist` | `#f2ede3` | Page background |
| `paper` | `#fbf8f2` | Cards, header, surfaces |
| `ink` / `pine` | `#17140f` | Text, dark stages, primary buttons |
| `muted` | `#736a5c` | Secondary text |
| `line` / `line-strong` | `#e6dfd2` / `#cfc5b4` | Hairlines, control borders |
| `ember` / `ember-strong` | `#c8390c` / `#a92d08` | Signal accent, CTAs, highlights |
| `ember-soft` / `ember-border` | `#fbe7df` / `#f1c2b2` | Error and discount surfaces |
| `butter` | `#e9b83f` | Stars, highlights on dark |
| `clay` | `#9a5b3c` | Warm secondary |

Legacy names (`pine`, `accent`, `zinc-*`) are aliased to Atelier values so
shared primitives stay consistent. `.dark` re-maps the same tokens.

**Type:** Fraunces (`font-display`, weights 400–700, italic for emphasis) and
Space Grotesk (`font-sans`). Never simulate weights; use the loaded cuts.

**Shape:** pills (`rounded-full`) for buttons, chips and inputs; cards
`rounded-[26px]`; stages `rounded-[36px]`.

**Depth:** no shadows at rest on most surfaces. Hover lifts cards with
`shadow-lift`. Floating hero cards use `shadow-float`.

## 3. Motion system

| Pattern | Where | Notes |
| --- | --- | --- |
| Hero word rise + staggered copy | Home hero | `motion/react`, one orchestrated entrance |
| Pointer tilt + scroll parallax | Home hero visual | Springs; disabled for reduced motion |
| Rotating seal | Hero badge, footer | CSS `spin-slow`; static when reduced |
| Marquee ribbon | Header, home, footer, sell | CSS transform, pauses on hover |
| Count-up numbers | Home stats | Starts in view; server renders final value |
| Scroll reveal | Sections, cards, tiles | `Reveal` component + `.reveal` CSS |
| Card hover | Cards | Lift, border deepen, image zoom, second-image crossfade, quick-add slide-in |
| Horizontal rails | Home product rails | Snap scroll with arrow controls |
| Press feedback | Every control | `scale(0.96)` on `:active` |
| Page enter | `template.tsx` | Opacity + 10px rise, ends at `transform: none` |

**Reduced motion:** `prefers-reduced-motion: reduce` disables all animation and
transitions in `globals.css`; JS components also read `useReducedMotion` and
skip pointer effects, marquee motion and count-ups.

**Timing:** 140–260ms for feedback; 500–950ms `cubic-bezier(0.22, 1, 0.36, 1)`
for entrances. Easing tokens: `--ease-out`.

## 4. Components

- **Header** — soot announcement marquee, sticky paper bar that shrinks from
  88px to 68px on scroll, pill search with inline ember action, pill nav with
  active ink fill, full-height mobile drawer with staggered serif links.
- **Footer** — serif marquee band, soot stage, oversized wordmark watermark.
- **ProductCard** — framed image (`p-2`), badge pills, compare toggle, quick-add
  pill that slides in on hover (always visible on touch), second image
  crossfade, price first.
- **CatalogCard / StoreCard** — same framed radius language, price-first and
  storefront-first hierarchy.
- **Buttons (`ui.tsx`)** — pills; primary ink → ember on hover, secondary
  ember, outline hairline, ghost.
- **SectionHeading** — numbered pill, label, large Fraunces title, optional
  count pill and round action link.
- **PageHeader** — paper panel with pill eyebrow, large display title and
  description; used by search, cart, orders, account and admin.

## 5. Hard rules

- No purple/indigo/violet/fuchsia Tailwind classes.
- No emoji as icons.
- No fake-liveness animations (`animate-ping`).
- No new `bg-gradient-to-*` classes without allowlist entry.
- No new raw 6-digit hex outside `globals.css`, `theme.ts`, `presets.ts`.
- Focus is always visible: 2px `ember` outline, 3px offset.
- Touch targets stay at least 40px tall; controls keep accessible names.
- Seller-authored storefront themes keep their own styling; marketplace chrome
  never leaks into `/store/*`.

## 6. Imagery

Editorial warm product and workshop photography, natural light, cream/wood
backdrops. Current hero and seller imagery live in `apps/web/public/images/`.

## 7. Gates

`python3 scripts/ci/check_design_prohibitions.py` plus
`npm run typecheck --workspace=@easyshop/web` and the production build.
