# EasyShop AI — Unified Design Language & Token Architecture

**Maintained by:** EasyShop AI design
**Status:** Active Specification (Phase A foundation; complements and expands `DESIGN.md`)
**Applies to:** Web Marketplace, Seller Studio & Editor (`apps/web`), Mobile Customer & Seller Apps (`apps/mobile`), and platform chrome surrounding Storefronts.

---

## 1. Three-Surface Architecture

EasyShop AI serves three distinct product surfaces from one coherent token foundation:

| Surface | Design Character | Reference Standard | Rules |
|---|---|---|---|
| **1. Marketplace** (`/`, `/search`, `/stores`, `/product/[slug]`, `/compare`, `/cart`, `/checkout`, `/orders`, `/account`) | Dense, price-first, trustworthy editorial commerce | Amazon + Etsy + Daraz | `Playfair Display` display `h1`/`h2`, `Poppins` UI, Ink (`#18181b`) primary buy actions (reference black-button restraint), reference soft indigo (`#5a6ace`) links/selection/highlights, flat cards with 1px borders. *(Superseded 2026-12-16 from the Ink & Teal / Public Sans + Source Serif 4 spec by the 12-14 reference-pack revision — web PRs #374/#375/#376, mobile alignment PR shipping the same tokens to `apps/mobile`. Accent deepened `#717fe0` → `#5a6ace` 2026-12-28 per the DES-02 AA audit — see the token table.)* |
| **2. Seller Admin & Editor** (`/seller`, `/seller/editor`, `/admin`, `/themes`) | Calm, high-density, distraction-free merchant OS | Shopify Polaris + Stripe + Linear | Quiet neutral surfaces (`canvas`/`card`/`subtle`), `tabular-nums` for all metrics & money, semantic status badges only, zero decorative motion, Editor chrome never competes with storefront theme colors. |
| **3. Storefront Themes** (`/store/[slug]`) | Expressive, vertical-specific brand lookbooks | Shopify OS 2.0 Theme Store | Driven 100% by validated `PageBuilderAST` theme tokens (custom palette, max 2 fonts, `sb-*` animations). Platform wrapper/bar stays neutral. |

---

## 2. Color System (Light & Dark Mode Tokens)

**Hard prohibitions (all platform surfaces):** No purple/indigo/violet/fuchsia accents*, no gradient buttons (`bg-gradient-to-*`), no glassy blur panels over busy photos, no raw hardcoded hexes outside `globals.css` / `theme.ts` / AST theme pickers.

\* *Superseded for the reference-sourced brand token only (2026-12-16): the uploaded reference pack uses ONE soft indigo accent (originally `#717fe0`) and the 12-14 design revision mandates matching it. That specific hex family is the deliberate, documented brand accent (`--color-accent`); arbitrary/default Tailwind indigo remains banned everywhere else. Same supersession is recorded in `DESIGN.md`. The light value was deepened `#717fe0` → `#5a6ace` on 2026-12-28 (DES-02 AA audit: 3.46:1 on canvas / 3.61:1 under white on fills → 4.59/4.79, same hue family).*

### 2.1 Semantic Token Map

| Semantic Token | Light Mode (`:root`) | Dark Mode (`[data-theme="dark"]`) | Usage |
|---|---|---|---|
| `--surface-canvas` | `#fafafa` | `#09090b` | Page background |
| `--surface-card` | `#ffffff` | `#111113` | Cards, panels, inputs, drawers |
| `--surface-subtle` | `#f4f4f5` | `#18181b` | Table headers, secondary containers, skeletons |
| `--surface-elevated` | `#ffffff` | `#1c1c20` | Popovers, modals, dropdowns |
| `--text-primary` | `#18181b` | `#fafafa` | Headings, prices, primary labels (WCAG AAA/AA >= 12:1) |
| `--text-secondary` | `#52525b` | `#a1a1aa` | Descriptions, metadata, captions (WCAG AA >= 4.5:1) |
| `--text-muted` | `#71717a` | `#71717a` | Placeholders, disabled text |
| `--border-subtle` | `#e4e4e7` | `#27272a` | Card borders, dividers |
| `--border-strong` | `#d4d4d8` | `#3f3f46` | Input borders, interactive outlines |
| `--color-ink` | `#18181b` | `#fafafa` | Primary commerce CTA fill (inverted cleanly in dark mode) |
| `--color-ink-fg` | `#ffffff` | `#09090b` | Text on primary `--color-ink` button |
| `--color-accent` | `#5a6ace` | `#9aa5ff` | Links, active tabs, selected variants, focus rings (reference-pack soft indigo family, deepened 2026-12-28 for WCAG AA — 4.59:1 on canvas, 4.79:1 under white on fills; dark value = shipped web dark accent) |
| `--color-accent-strong` | `#4a58b8` | `#b3baff` | Hover state for accent controls (deepened 2026-12-28 to keep the hover step below the new accent) |
| `--color-accent-soft` | `#eef0fd` | `rgb(113 127 224 / 0.16)` | Selected tint / subtle accent highlight |
| `--status-success` | `#15803d` (`#f0fdf4` bg) | `#4ade80` (`#052e16` bg) | Active, delivered, wholesale tiers |
| `--status-warning` | `#b45309` (`#fffbeb` bg) | `#fbbf24` (`#451a03` bg) | Pending, low stock, ratings |
| `--status-danger` | `#dc2626` (`#fef2f2` bg) | `#f87171` (`#450a0a` bg) | Errors, expired, out of stock, destructive actions |

---

## 3. Typography Scale & Pairing

- **Web Fonts (`next/font`)** — *(superseded 2026-12-16 per the 12-14 reference-pack revision; CSS var names kept so the token layer is untouched)*:
  - `--font-sans`: `Poppins` (UI, body, labels, tables, buttons)
  - `--font-display`: `Playfair Display` (editorial display `h1`/`h2` on Marketplace, Auth, Stores Directory, Themes)
  - `--font-mono`: `JetBrains Mono` / system mono (`tabular-nums` index tags, SKUs, promo codes, timestamps)
- **Type Scale (4px / 8px rhythm):**
  - `Display / H1`: `28px–36px` (`1.75rem–2.25rem`), line-height `1.15`, tight tracking (`-0.02em`)
  - `Section / H2`: `20px–24px` (`1.25rem–1.5rem`), line-height `1.25`
  - `Card / H3`: `15px–16px` (`0.9375rem–1rem`), semibold
  - `Body`: `14px–15px` (`0.875rem–0.9375rem`), line-height `1.5` (45–80ch max measure)
  - `Caption / Eyebrow`: `11px–12px`, `tabular-nums` for prices/counts

---

## 4. Spacing, Radii, Elevation & Motion

- **Grid:** Strict 4px/8px base (`4, 8, 12, 16, 20, 24, 32, 48, 64px`).
- **Radii:**
  - `sm` (`6px`): badges, inner thumbnails, small chips
  - `md` (`8px`, `rounded-lg`): **default** for buttons, inputs, cards, alerts
  - `lg` (`12px`, `rounded-xl`): modals, drawers, major layout containers
  - `pill` (`9999px`): **only** for unread count dots or explicit status dots — never giant pill cards
- **Elevation:**
  - Flat `1px` border (`--border-subtle`) + minimal ambient shadow (`0 1px 2px rgb(0 0 0 / 0.04)`) on cards; `0 12px 32px -12px rgb(0 0 0 / 0.16)` only on popovers/modals.
- **Motion:**
  - `--motion-fast: 150ms`, `--motion-base: 250ms`, `--motion-slow: 350ms`; easing `cubic-bezier(0.22, 1, 0.36, 1)`.
  - GPU-only properties (`transform`, `opacity`, `border-color`, `background-color`).
  - Global `@media (prefers-reduced-motion: reduce)` must collapse animations & delays to `0ms`.

---

## 5. Component Library Contract (`apps/web/src/components/ui.tsx` & `ui/`)

Every web surface should compose shared primitives rather than ad-hoc HTML controls:
1. **Core (existing, audited):** `Button`, `ButtonLink`, `Badge`, `Card`, `Skeleton`, `SectionHeading`, `StarRating` (use `lucide-react` `Star`), `EmptyState`, `ErrorState` (contextual title + next-step recovery).
2. **Phase A Expansion (to ship & adopt):** `Input`, `Select`, `Textarea`, `FormField` (linked `<label>` + hint + `role="alert"` error), `Dialog` (focus trap, `Esc`, `aria-modal`), `Tabs`, `Toast`, `DataTable`, `Banner` (`info`/`warning`/`danger`).
3. **Icons:** Strictly `lucide-react` (`lucide-react-native` on mobile). Zero emoji icons and zero custom inline SVG icons for UI chrome.

---

## 6. Web-to-Mobile Token Mapping (`apps/mobile/src/lib/theme.ts`)

Mobile must mirror Web's **Ink & Teal** tokens (replacing the legacy terracotta `#C85A32` / warm cream `#FAF8F5` palette):
- `COLORS.bg` -> `#FAFAFA` (dark: `#09090B`)
- `COLORS.surface` -> `#FFFFFF` (dark: `#111113`)
- `COLORS.surfaceAlt` -> `#F4F4F5` (dark: `#18181B`)
- `COLORS.ink` -> `#18181B` (dark: `#FAFAFA`)
- `COLORS.inkSoft` -> `#3F3F46` (dark: `#D4D4D8`)
- `COLORS.inkMuted` -> `#52525B` (dark: `#A1A1AA`)
- `COLORS.primary` -> `#18181B` (primary commerce button)
- `COLORS.accent` -> `#0F766E` (dark: `#2DD4BF`)
- `COLORS.accentSoft` -> `#F0FDFA` (dark: `#042F2E`)
- `COLORS.border` -> `#E4E4E7` (dark: `#27272A`)
- **Touch targets:** Every tappable control on mobile >= `44x44px` (`hitSlop` where compact icons are used).

---

## 7. Accessibility & Microcopy Standards

- **Keyboard & Focus:** Every interactive element uses `:focus-visible` `2px` `--color-accent` outline with `2px` offset. Modals trap focus and restore it on close.
- **Heading Hierarchy:** Single `<h1>` per route; no skipped heading levels (`h1 -> h2 -> h3`).
- **Microcopy:** Specific, active, honest. Error states explain *why* and provide a direct action (`Try again`, `Clear filters`, `Sign in to continue`). Never `"Something went wrong"` alone, never lorem ipsum, never hype filler (`"unlock seamless synergy"`).
