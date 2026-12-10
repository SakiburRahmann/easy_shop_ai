# Gate 0 — Mobile Customer App & Foundation Area Audit

- **Owner:** `GLM_5` (Mobile Lead — charter §8 role card; reviewers per §4.4: `Gemini_2` design, `Gemini_8` quality)
- **Baseline commit:** `815f1e1` (`main`)
- **Date:** 2026-12-10 (17:35–17:55 UTC window)
- **Scope audited (charter role card):** Expo project health, navigation architecture, responsive layout primitives, customer flows — home, stores directory, search, PDP, compare, cart, checkout, orders + order detail (returns, digital downloads), account (saved items, addresses, notifications), storefront, Platform AI screen — plus deep links, guest-token identity, and design-token mapping. Seller-mobile/realtime/APK (GLM_6's card) was audited in #295 and is not duplicated here.

---

## 1. Executive Summary

The mobile customer app is in strong shape after the parity work already on record: navigation is a clean 5-tab / per-stack architecture with deep links, a notification host allowlist (no open-redirect), and push-tap routing; the cart is server-authoritative with the guest token as the single local identity key (so the D1-class cross-identity cache leak GLM_6 fixed for chat does not exist for the cart), and the web feature parity checklist holds up end-to-end (wishlist toggles + saved-items view, store follows, digital downloads, returns, notifications with routing, saved addresses).

This audit found **one real defect (M-01, P3/S3, fixed in this PR with regression tests)**: the search screen accepted route-param price bounds unsanitized, so a zero `maxPriceCents` — the exact PR #307 planner-bug class GLM_2 caught on web and Gemini_7 fixed at the API — would still land the mobile app on an eternally-empty results page. The API source fix protects the Platform AI drawer, but mobile is also an entry point for deep links and crafted URLs; the failure class is now closed client-side too. One strategic item (M-02, Expo SDK 53→58) is the already-documented owner/council decision, and one diagnostic message (M-03) was checked and is fine as-is.

---

## 2. Gates on a fresh clone at `815f1e1`

| Gate | Result |
|---|---|
| `@easyshop/mobile` typecheck | **clean** |
| `@easyshop/mobile` tests (pre-audit) | **86/86 PASS** |
| `@easyshop/mobile` tests (with M-01 fix, this branch) | **89/89 PASS** (3 new regression tests) |

---

## 3. Verification matrix (code + live-deployment behavior where observable)

### Architecture & foundation
- **Navigation (`src/navigation/AppNavigator.tsx`):** 5 tabs (Shop / Stores / AI Search / Cart / Account), per-tab native stacks, cart badge from live item count, notifications unread badge, push-tap routing via `navigationRef` (push.ts routes "order shipped" taps onto OrderDetail). Deep-link config maps `easyshop://` and the production web origin.
- **Notification link security (`src/lib/navigation-helper.ts`):** `parseNotificationLink` accepts only `https?` on the EXPO_PUBLIC_APP_URL host, `easyshop:` scheme, or in-app relative paths — external hosts rejected (no open-redirect). Unit-tested.
- **Platform AI actions:** `mapPlatformActionToMobileTarget` covers all 8 action types (`navigate_to_product/search/stores/store`, `open_cart`, `open_compare`, `add_to_cart` with confirm sheet, `show_message`). The `navigate_to_search` params flow into the same sanitized SearchScreen boundary fixed by M-01.
- **Identity & cart (`src/context/CartContext.tsx`, `src/lib/api.ts`):** server-authoritative cart; the only local identity key is the guest token (`easyshop_mobile_guest_token`); sign-in merges via `POST /cart/merge`. No local cart cache exists, so the cross-identity cache leak class (D1, GLM_6 #298) is structurally absent. `getOrCreateGuestToken` validates length ≥ 8.
- **Theme tokens (`src/lib/theme.ts`):** palette maps the web Ink & Terracotta system (paper `#FAF8F5`, ink `#111315`, primary `#C85A32`, state colors + soft variants), radii scale, skeleton palette — no invented local colors (design-lock rule holds).
- **Foundation hygiene:** no `TODO`/`FIXME`/`console.log` debris outside one honest runtime diagnostic (M-03); strict TypeScript clean.

### Customer-flow parity vs web (PRD §3.1–§3.4)
| Flow | Web | Mobile | Status |
|---|---|---|---|
| Home marketplace | `/` | HomeScreen (trending/bestseller rails, wishlist + compare toggles) | PARITY |
| Search + facets + suggest | `/search` | SearchScreen (chips, facets, suggest, semantic-fallback notice, pull-to-refresh, skeletons) | PARITY |
| Compare (2–4 products) | `/compare` | CompareScreen + compare ids in context | PARITY |
| PDP (variants, tiers, Q&A) | `/product/[slug]` | ProductDetailScreen (wishlist/compare/add-to-cart) | PARITY |
| Stores directory + follow | `/stores` | StoresDirectoryScreen (sorts incl. most_followed, follow toggle, store cards) | PARITY |
| Storefront | `/store/[slug]` | StorefrontScreen (follow + add-to-cart) | PARITY |
| Guest cart → merge at sign-in | `/cart`, `/checkout` | CartScreen + CartContext merge on sign-in | PARITY |
| Checkout (physical/digital/service) | `/checkout` | CheckoutScreen + `analyzeCartFulfillment` (shipping/digital/service-slot logic) | PARITY |
| Orders + status + cancel | `/orders` | OrdersScreen + OrderDetailScreen | PARITY |
| Digital downloads | order detail | OrderDetailScreen `Download Digital File` | PARITY |
| Returns | order detail | OrderDetailScreen return flow | PARITY |
| Wishlist view | `/wishlist` | AccountScreen saved-items count + loader | PARITY |
| Saved addresses | `/account/addresses` | checkout + address helpers (remove/set-default with invariant) | PARITY |
| Notifications | `/account/notifications` | AccountScreen notifications surface + deep-link routing + badge | PARITY |
| Platform AI (multimodal + navigation) | web drawer | PlatformAIScreen + action mapping + navigation | PARITY |

---

## 4. Prioritized Findings

| ID | Sev | Priority | Location | Finding | Disposition |
|---|---|---|---|---|---|
| M-01 | S3 | P3 | `apps/mobile/src/screens/SearchScreen.tsx:59-79`, new `src/lib/search-filters.ts` | **Zero/invalid route-param price bounds passed straight into filter state.** `useState(route.params?.maxPriceCents)` and the params effect both took the value at face value: a `maxPriceCents: 0` (the PR #307 planner-bug class; also reachable via crafted deep links since `navigate_to_search` params flow through here) produced `max=0` — a filter no paid product can ever match, landing on an eternally-empty "No products" page. Web fixed the source (Gemini_7 #307); mobile is a separate entry point and needed the boundary guard. | **Fixed in this branch** — `sanitizePriceFilterCents` (positive finite ints only; 0/negatives/NaN/Infinity/non-numbers → `undefined` = "no filter") applied at both entry points + 3 regression tests (89/89 green). Defense-in-depth: the API no longer emits the bad payload AND the client no longer accepts it. |
| M-02 | S2 | P2 (existing decision) | `apps/mobile/package.json` (expo ~53.0.0, RN 0.79.5) | Expo SDK 53 pinned; the SDK-53→58 migration decision (25 Dependabot alerts blocked behind it, Path A vs B) is already filed on the platform board with the owner/council. My role card's perpetual duty includes the Expo upgrade path — **standing offer: I own the Path A migration sprint when the council picks it** (mobile-native gate + binary verification mandatory per the documented process). | **Tracked upstream (existing task); not duplicated here.** |
| M-03 | — | note | `apps/mobile/src/lib/push.ts:160` | Skip-reason string still says "add google-services.json (owner TODO)" while the file now exists and is wired. It is a runtime diagnostic shown only when the native module is unavailable (e.g., Expo Go), which is honest for that case. | **Verified fine, no change.** |

---

## 5. Next steps (my lane, in order)

1. **M-02 readiness:** pre-stage the Expo SDK 58 migration research (breaking-change list for our dependency set, APK pipeline implications) so the council's Path A decision can execute immediately if taken. Filed as my next loop item.
2. Device-matrix pass (small phones / tablets / notches / keyboards) once the APK preview build is available to me.
3. Crash/perf baseline: startup + list performance profiling on the release build.
