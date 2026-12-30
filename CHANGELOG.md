# CHANGELOG — EasyShop AI

**Format:** One entry per release — a batch of merged, verified, deployed
work. Releases are defined by completion, not by the calendar; the date shown is
when the release's last merge landed. Every entry links the PRs in the batch.

**Pre-history:** PRs #1–#269 built Phases 1–5 (schema/seed/shared contracts,
API + three AIs, web marketplace + seller dashboard + visual editor + templates,
mobile app, CI/CD). It is not duplicated line-by-line here.

---

## 2026-12-09 (b) — templates, cart trust, QA hygiene

Deployed to easyshopai.pages.dev + easyshop-api Workers after merge; smoke
batteries green for each PR.

- **#261** Live theme previews at selection + full interactive preview modal + 13 new professional templates
- **#270** Storefront: isMobilePreview-driven header collapse — fixes logo/nav overlap (QA finding b)
- **#273** Crash-safe CLEANUP=1 self-sweep in seller-dashboard e2e — closes the fixture-leak class
- **#274** atexit-registered residue sweep in qa_api_e2e.py — same crash-leak class as #273
- **#275** Public catalog honors store status + PRD compliance battery (32 checks)
- **#277** Cart + checkout on Ink & Teal tokens — free-shipping meter, phone checkout bar
- **#276** Docs: security decision record (25 toolchain alerts dismissed tolerable_risk, per-family evidence)
- **#278** Store-status guard via `stores!inner` embeds (left-join filters never restricted the parent row)
- **#279** Public /themes page — Shopify-Theme-Store gallery for all 39 designs
- **#280** Cart surfaces draft/suspended-store items with an unavailable badge + gated checkout
- **#281** /sell ThemeShowcase live cards via shared post-paint lazy hook
- **#282** QA residue allowlist for throwaway verification stores
- **#283** Strip committed conflict markers from tracked docs + CI conflict-marker guard
- **#284** Header search combobox correctness — focus-out close, live SR status, ARIA listbox structure

## 2026-12-10 — compare/search UX, mobile seller parity, QA/security hardening

Deployed; production-verified by the standing batteries
(qa_api_e2e 60/60, seller 8/8, PRD 32/32) and the new cross-tenant security
battery 58/58.

- **#285** Mobile: Markets, Shipping & Tax tab in the seller dashboard — web module parity
- **#286** Deps: clear 3 css-what runtime advisories via root override to 8.1.0
- **#287** Web: predictive search suggestions in the mobile drawer (shared SearchSuggestPanel, ARIA combobox both fields)
- **#288** /compare mobile layout — stacked product cards + lowest-price chip
- **#289** /compare resilience — prune unavailable items with an honest notice, recoverable error state, selection-order columns
- **#290** E2E: /compare mobile post-deploy production probe (8/8 PASS on live Pages)
- **#291** /search zero-results gains one-click Clear-all-filters + Ask Shop Guide actions
- **#292** QA: cross-tenant security battery (58 checks, hard-fail) + Store AI honest-fallback fix (context-echo leak closed, guest no-order lie removed) + AI evals battery (17/18; price-grounding intermittency follow-up filed)

## 2026-12-11 — RFC foundation (001–004), hardening sweep

Deployed via the standing Worker/Pages pipelines; per-PR verification evidence
is recorded in each PR. The fixes below landed together with the RFCs that
structured the next two weeks (001–004; RFC 005 followed with the redesign on
12-14).

- **#316** RFC 001 — real ESLint gates across the monorepo, all first-run errors cleared
- **#319** RFC 002 — CodeQL + automated post-deploy E2E batteries
- **#326** RFC 003 — PR preview deployments (foundation for the redesign)
- **#332** RFC 004 — per-route JS bundle budget gate in CI
- **#294** CI/CD hardening — lint gap, CodeQL/RUNBOOK/CHANGELOG/preview-deploy gaps
- **#295** seller mobile / realtime / notifications / APK fixes
- **#296** AI engineering inventory
- **#297** marketplace QA — live qa-ai-eval sweep + allowlist root-cause fix
- **#299** Marketplace & Customer Experience fixes (P1 AI-nav RCA)
- **#301** Seller Dashboard A fixes
- **#304** Seller Dashboard B + super-admin fixes (+ live probe battery 38/38)
- **#325** architecture & contracts review, repository inventory, SDK-58 Path A decision
- **#336** QA baseline
- **#328** P0/P1 checkout/RPC/CORS/AST hardening + migration 2011
- **#298** Store-chat cache identity-scoped — cross-identity history leak closed
- **#302** Guest tokens + idempotency keys minted with expo-crypto entropy
- **#311** Route-param price bounds sanitized + mobile customer app fixes (M-01)
- **#323** Platform AI action boundary hardened + hostile deep-link battery
- **#300** Store AI capabilities enforced + prompt-injection boundaries + malformed-JSON guard (AI-01..03)
- **#307** Platform AI navigate_to_search 0-result trap prevented
- **#308** Schema-echo Store AI generations recovered — grounded reply unwrapped
- **#344** Seller AI mutations require explicit confirmation — dry-run contract + confirm sheet
- **#347** AI evals hard gate — merge-safe activation via EVALS_HARD_GATE repo variable
- **#348** Platform AI session turns persisted + conversational intent expanded (AI-07)
- **#338** Storefront SEO/JSON-LD, image perf, renderer a11y
- **#322** /search hostile ?sort= falls back to relevance instead of a lying zero-result page
- **#331** /stores + /search hostile-param hardening and error retry
- **#314** /search legacy ?query= alias 308s onto the canonical ?q= form
- **#343** 320px header overflow fixed + pluralized cart/notification aria-labels
- **#306** Discounts UI PRD 3.4 controls — usage limits, expiry, pause/resume, status badges
- **#339** Reopen path for closed stores — PATCH status draft→active + product un-archive
- **#329** Store Settings tab + analytics chat/AI-deflection card
- **#310** product_view (PDP) + checkout_start funnel analytics
- **#305** PDP read contracts — wire DTOs + zod mirrors with live-captured contract tests
- **#309** Seller dashboard goes realtime — live chat list + transcript + unread badges
- **#330** Chat polling becomes a realtime-aware fallback + seller reply busy-guard
- **#337** Mobile theme tokens aligned with Ink & Teal + Dark palette + contrast tests
- **#341** UI Kit primitives, Themes labels, Shop Guide dedupe, home grid balance
- **#349** DES-02 dual-theme token foundation + DES-09 zero-gradient sweep
- **#303** Scheduled DB backups with rehearsed restore
- **#320** apps/web real test script + image-size triage evidence
- **#340** Hostile sweep of the backend on live production — all guards hold
- **#313** SDK-58 migration decision brief — code exposure zero, Path A viable

## 2026-12-12 — first-load JS budgets restored (RFC-004)

- **#359** Code-split all 13 non-home studio tabs — /seller −212KB first-load JS
- **#363** /product −14KB first-load JS — trackStorefrontEvent split out of studio-api
- **#364** Guest /checkout stops shipping the seller API graph — storefront-analytics split, −14.1KB
- **#354** Seller dashboard realtime gets a status-aware polling fallback

## 2026-12-13 — seller operations: CSV import/export, bulk actions, safe delete

- **#368** Product CSV import (dry-run + row-level errors, all-or-nothing) + export
- **#356** Bulk product actions — batch status endpoint + list selection UI
- **#362** Unsaved-changes protection — product form, wizard, dialogs
- **#321** Safe delete for products — archive-first, purge only after archive
- **#315** Keyset pagination on all Seller Dashboard A feeds
- **#366** PDP shipping estimate — honest lead-time/threshold copy from the store profile (RFC 006)
- **#361** Wishlist N+1 batch hydration without the cancelled-guard deadlock
- **#360** /checkout first-load JS trimmed back under its pre-raise budget
- **#351** google-services.json no longer committed — restored from CI secret

## 2026-12-14 — design overhaul phase 1, mobile AI confirm gate, SEC-10

- **#374** Storefront design overhaul phase 1 — reference-pack typography, editorial hero, commerce sections
- **#375** Seller-studio design phase — single-accent coherence across the platform
- **#376** Design overhaul phase 2 — shared editorial PageHeader across commerce pages
- **#345** Seller notifications center on the mobile dashboard
- **#335** Seller AI mutation confirmation on mobile — proposedChanges dry-run + explicit apply
- **#350** RFC 005 design-prohibition gate in CI — the slop guard for the redesign
- **#352** Trigram typo-tolerance fallback for /search/suggest + migration dry-run harness + embeddings backfill schedule
- **#346** Order cancel/refund restock guarded + console exposure closed (SEC-10, ARCH-02)
- **#373** CSV formula injection neutralized on export (CWE-1236) + product SKU column
- **#365** Per-currency cart/checkout totals — multi-currency carts never display blended sums
- **#369** Low-stock restock queue chip wired into the dashboard
- **#371** Low-stock meta.count is the exact whole-store match count, not the capped page
- **#370** IMPORT_CONFLICT hint dead branch fixed — ApiClientError.code actually checked

## 2026-12-15 — RLS everywhere + design-language sweep + Expo 54

- **#384** RLS enabled on every public table + permanent coverage guard
- **#385** public._migration_history locked behind RLS — Supabase CRITICAL rls_disabled_in_public closed
- **#389** shipping_profiles RLS scoped to owner+service — anon SELECT dropped
- **#386** Leftover restore-drill scratch schema dropped
- **#378** Storefront chrome v2 — utility bar, dominant center search, category strip
- **#379** Catalog rebuilt to Amazon/Shopify-grade composition — CatalogCard, open filter rail, results toolbar, numbered pagination
- **#380** Admin console rebuilt to the reference design language — /admin + users/stores/products/moderation
- **#377** Customer order surfaces design sweep — orders, order detail, account subpages
- **#381** Customer/account token completion — wishlist sweep, auth-split card radius, font-display finish
- **#382** Seller editor suite + template cards off the retired warm-gray system
- **#383** Storefront chrome completion — stone residue eliminated platform-wide
- **#342** Expo SDK 53 → 54 — SDK-58 Path A ladder step 1

## 2026-12-16 — commerce anatomy: PDP, cart, order timeline

- **#394** PDP rebuilt to the reference anatomy — gallery thumb rail + stacked buy-box CTAs
- **#397** Cart rebuilt to the Amazon table anatomy — aligned Price/Quantity/Subtotal columns
- **#388** Order timeline shows real transition history (Amazon/Shopify parity, migration 2005)
- **#393** Seller order cards show the real status trail (#388 parity)
- **#392** Admin date-range daily trends + CSV export on the super-admin overview (Shopify parity)
- **#391** Bulk status actions for the super-admin queues
- **#399** Storefront preset palettes pass WCAG AA + derived tones for dark lookbooks
- **#387** Mobile app aligned to the Storefront Classic design language — teal retired from the token layer
- **#390** Unique dry-run scratch schema per run — concurrent db-migrate replays can no longer CASCADE-drop each other

## 2026-12-17 — order-ops completion: audit trail, receipts, B2B quote surface

- **#408** Append-only admin action audit trail — who/what/when, before/after
- **#411** Admin action-log console — trail page with filters + overview recent-activity card
- **#416** Packing-slip print on the seller order card
- **#415** Confirmation receipts show the breakdown the order already carries
- **#405** Checkout docks a mobile pay bar — total + Place order always reachable
- **#402** /orders list cards show an Amazon-style mini progress tracker
- **#403** Mobile real eslint gate replaces the tsc alias — the last RFC-001 workspace
- **#404** E2E batteries absorb transient network blips — one retry on transport errors
- **#413** Restore drill drops its scratch schema on every exit path
- **#422** Customer quote surface — the B2B loop finally closes
- **#421** Storefront renderer derives WCAG AA label inks from merchant palette colors
- **#419** CodeQL concurrency per-ref — simultaneous PRs stop cancelling each other's Analyze legs
- **#420** docs cleanup — statuses reconciled to evidence, duplicate section merged

## 2026-12-18 — B2B loop closes end-to-end, CodeQL backlog cleared, RFC-001 adopted

- **#440** Buyer quote acceptance — accepted becomes reachable, the B2B loop gains its buyer-side action
- **#445** Quote-to-order conversion — accepted B2B quotes become real orders at the quoted price
- **#428** Seller recovery + quote truthfulness pass — honest guest nudges, item/age context, accepted-quote lock
- **#443** Store-creation wizard correctness pass — idempotent retry + BDT canonical currency list
- **#435** Canonical AST sanitizer module in `@easyshop/shared`
- **#437** CodeQL main-branch analysis trigger + host-exact unsplash allowlist (alerts #3/#4)
- **#439** SEO social-preview img through the ARCH-02 canonical image gate + blob round-trip (CodeQL alert #2 closed at source)
- **#426** Rate-limit DO deny line becomes a structured JSON record — CI-2 allowlist block removed
- **#429** RFC-001 phase 2 — zero `any`, error-gated, ratcheted (CI-1; CI-2 landed in #426)
- **#427** Mobile orders-list mini progress tracker (web #402 parity)

## 2026-12-19 — template DNA, canonical order-lifecycle, AI-slop purge

- **#455** Fake-liveness blink purged — static honest status dots + RFC-005 tier1 animate-ping ban
- **#457** Canonical order-lifecycle state machine in shared — one source for api/web/mobile, mobile mirror retired
- **#459** Commerce-essential home composition + per-category variety
- **#461** Five storefront layout blueprints — per-category layout DNA on top of #459
- **#463** size_guide section type — fit table for fashion/footwear storefronts
- **#464** Per-template layout DNA for mobile template publishing
- **#466** Seller-authored product size guide — migration 2018 + shared schema + API + seller editor + accessible PDP modal
- **#469** Seller-authored size guide on the marketplace PDP — parity with web #466
- **#470** issue tracking cleanup — 55 stale entries corrected with merge-PR evidence

## 2026-12-20 — contact channels, chat UX, cookie consent + SEC trio

- **#485** Seller-configured WhatsApp / Messenger contact channels end-to-end
- **#484** Family-differentiated secondary-page DNA — single-page-template limitation fixed
- **#496** Single viewport-fixed chat affordance — storefront + platform
- **#497** Page-fade settles at transform:none — root cause of the fixed chat FAB scrolling away
- **#498** Page-fade goes opacity-only — filled transform keyframes keep the containing block alive
- **#499** First-party cookie consent + consent-gated storefront analytics
- **#478** variants_read_public RLS scoped to parent product visibility (SEC-12)
- **#480** match_products_semantic scoped to parent store visibility (SEC-11)
- **#482** search_path pinned on the two unpinned trigger functions (SEC-14)
- **#471** social_wall section type — deeper social/UGC rail
- **#472** Canonical seller shipping/content/lead/search contracts into `@easyshop/shared` — hand-mirrors deleted
- **#483** dependency update configuration moved to .github/ (ARCH-01) — GitHub had been silently ignoring it at the root
- **#474** /seller/editor budget 1270000→1271000 — RFC-004 cross-merge sync after #471+#472
- **#488/#489** CI action bumps — upload-artifact 7, setup-python 7

## 2026-12-21 — business info, analytics, blog/news + SEC-10/16 + ReDoS clears

- **#502** Business info footer block — address/phone/hours/social
- **#504** Map pin + JSON-LD structured data for the business-info block (completes #502, migration 2024)
- **#509** Contact-click analytics — explicit storefront event enum through the consent-gated sink
- **#517** Blog/news page class — store_posts + seller CRUD + storefront blog pages + seller Posts panel
- **#513** Restock-failure retry + durable compensation on cancel/refund (SEC-10 residual)
- **#515** Magic-byte signature verification on seller media upload (SEC-16)
- **#518** slugifyStorePostTitle hyphen-trim alternation split — polynomial ReDoS cleared
- **#520** Quantifier-free scan clears the residual js/polynomial-redos alert
- **#505** db-migrate CI drops the broken Microsoft apt source before installing postgresql-client
- **#511/#512** CI action bumps — checkout 7, setup-java 6

## 2026-12-22 — security brakes (SEC-18..22), Expo 55 New Architecture, migration freeze guard

- **#526** Sign-up duplicate-email recovery requires mailbox proof — one-request account takeover closed (SEC-18)
- **#529** Rate-limit brakes on chat-view GET + cart item writes — the last public write surfaces bounded (SEC-19/20)
- **#531** Rate-limit brakes on authenticated write endpoints — engagement 30/min + checkout 6/min (SEC-21/22)
- **#522** Migration freeze guard — sha256 manifest + append-only policy (SEC-15)
- **#523** Seller notifications modal deduped + SellerNotificationsSheet extracted
- **#525** Storefront contact-float parity — WhatsApp/Messenger float on native + contact_click admitted to /analytics/track
- **#535** Shopper order tracking — public lookup endpoint + /store/<slug>/track
- **#481** Expo SDK 54 → 55 — New Architecture (SDK-58 Path A ladder step 2)
- **#519** DESIGN_DOC synced to the live 32-table schema + migration timeline 2001–2026
- **#491/#492/#494** Dependency majors — hono 5, @types/node 26, async-storage 3
- **#533 + #538** Minor-and-patch group bump landed then reverted — Expo-pinned native modules stay excluded from automated dependency updates

## 2026-12-23 — Dependency HIGH pair closed, AI-04 circuit breaker, domutils override

- **#545** Dependency alerts #65 (plist HIGH) + #30 (zod HIGH) closed via scoped overrides
- **#549** domutils forced to 4.1.2 via override — all 6 open dependency alerts (#66–#71, 2 HIGH) cleared; the SEC-23 accepted-risk call superseded by a real fix
- **#547** AI-04 global daily AI-spend circuit breaker + token ledger + admin observability
- **#543/#544** Dependency majors — motion 15, @babel/core 8
- **#539/#540/#542** CI dependency bumps — actions/cache 6, codeql-action 4, workers-types
- **#551** Store tab + create-store modal extracted from SellerDashboardScreen

## 2026-12-24 — AI-04 admin usage dashboard, chat reply-loss fix, AI-06 part 1

- **#552** Admin AI-usage dashboard — admin view over the daily AI-spend ledger
- **#558** Never lose the AI reply when the assistant insert silently fails (chat)
- **#559** Seller-AI product_update mutation — store-scoped existing-product edits (AI-06 part 1)
- **#554** Orders tab extracted from SellerDashboardScreen

## 2026-12-25 — AI-06 confirmation flow, redirect fix, release-log backfill

- **#561** web — AI change confirmation gate: dry-run review before any mutation applies (AI-06 part 2)
- **#563** mobile — shipping tab extracted from SellerDashboardScreen into SellerShippingTab (screen 1,814 → 1,655 lines)
- **#566** web — 308 permanent redirect from plural `/products/:slug` to canonical `/product/[slug]` on Pages — slug segments, trailing slash, query preserved
- **#567** web — Visual Editor inline AI Assist: gated dry-run/confirm flow on the #561 contract, shared `SellerAiPlannedMutationList` (with #559/#561 the AI-06 flow is complete)

## 2026-12-26 — UI/UX polish, lighthouse telemetry

- **#573** api — Lighthouse + lab CWV telemetry CI (pinned Lighthouse 13.9.1, §10 budgets, informational until LIGHTHOUSE_HARD_GATE; first §10 baseline captured live)
- **#572** web — busy-state labels standardized to the typographic ellipsis (10 labels, 5 files)
- **#575** docs — correction on the #569 landing + release notes refresh
- **#574** docs — baseline register refinement

## 2026-12-27 — busy-state cleanup done app-wide; SEC-24 fix

- **#576** web — dead `gradientFor` deleted from `lib/utils.ts` (anti-slop cleanup)
- **#577** web — last ASCII busy-state residual fixed + dead `getStoreInitials` deleted
- **#578** api — SEC-24: rate-limit middleware no longer exposes the `X-RateLimit-Debug` header (internal layer verdicts were fingerprintable by anonymous attackers on every write response); verdicts stay server-side console.warn only; regression test pins absence on 2xx + 429; SECURITY.md perimeter audit (section 6 receipts) + audit-date refresh

## Pending

- **#606** web — seller zinc slice 1 (DES-02 seller-half): the seller shell/dashboard entry set (SellerStudioShell, CreateStoreWizard, ProductsTable, app/seller/page, SellerOverviewPanel) adopts the semantic palette tokens — 100 utilities mapped (`bg-white`→`bg-paper`, zinc text/border/fill → `ink`/`ink-soft`/`muted`/`line`/`line-strong`/`mist`) with light-mode appearance preserved; static-dark clusters kept per the census plan (pine-rail/drawer overlays, zinc-800/900 chips, image-overlay preview button); wizard selected-chip description `text-white/75`→`text-paper/75` on the mode-flipping `bg-ink` fill (#603 class) and ProductsTable editor focus moves to the `focus:border-pine` convention; `palette-contrast.test.ts` gains the slice adoption guard + dark AA pins for the adopted pairs
- **#605** mobile — render `video_showcase` sections: the mobile storefront renderer had no case for the section (the kinetic_mosaic family's product film before the hero + the story-led family's film room; 6 of 57 catalog templates) so it fell through to an empty "Details" card; native mirror of web's embed-URL ladder (`youtube-nocookie`/Vimeo player/watch/youtu.be forms, byte-identical resolve + reject semantics) in `video-showcase-logic.ts` with a node:test suite; a resolved film opens its canonical watch URL in the in-app browser (expo-web-browser, already a dependency — no new native module); unresolved input renders web's exact fallback affordance, never a fabricated player
- **#604** chore — drop unreachable password-auth plumbing after Google-only sign-in: web `signIn`/`signUp`/`resetPassword`/`updatePassword` + the `passwordRecovery` state machine and mobile `signIn`/`signUp`/`resetPassword`/`changePassword` had zero callers left after df128129 stripped the UI (every path would always fail against the disabled email provider); Google OAuth paths and error classifiers untouched (−184/+4)
- **#603** web — dark-palette AA hardening: `.dark` re-declares the ember pair (#e85a2a / #f07b4e — the light ember tops out at 3.2-3.7:1 as text on soot surfaces) and every `text-white` on a mode-flipping fill (`bg-ink`/`bg-pine`/`bg-ember`) moves to `text-paper` so fills and their text flip together; compare-grid placeholder tones become static deep tones (white-safe both modes); new `palette-contrast.test.ts` parses the tokens out of `globals.css` and pins WCAG AA for the declared pairs in both modes
- **#599** web — `prologue_first` layout DNA family: story-led storefronts (the written prologue opens the home page — announcement → editorial_story → hero; no countdown/film/community-wall furniture; quiet `editorial` motion; Prologue/Shop/Chapters vocabulary) + 3 new templates — Ember & Loaf, The Ritual Journal, The Practice Ledger (catalog 54→57; about/faq/contact/policies sequences all distinct 11-of-11)
- **mobile/api** — readable input text on mobile + Expo push notifications for seller and customer order, chat, quote, return and lead alerts
- **#598** deps — node-forge 1.4.5 → 1.5.0 (lockfile bump; transitive dependency)
- **#596** mobile — light accent fails WCAG AA as text; adopt the Atelier accent with cross-platform parity
- **#594** mobile — stores directory infinite scroll — page param + PaginatedMeta wiring
- **#597** db — SEC-25: direct-client-DB write class closed schema-wide (migration 2027) — REVOKE INSERT/UPDATE/DELETE across every public table from anon/authenticated (Worker service_role unaffected), chat/quotes participant policies replaced SELECT-only, leads/analytics anon-insert flood paths dropped, guard_direct_client_writes() trigger belt + WITH CHECK sweep + db-migrate hard gates; migration now environment-independent per the dry-run contract (current_schema() enumeration + gates, pipeline _migration_history excluded) — carries the dry-run blocker fixes from the first draft; SECURITY.md section 8 audit receipts (renumbered content-honest after #595 landed its section 7)
- **#595** ci — SEC-26: all 35 `uses:` refs across 14 workflow files pinned to immutable commit SHAs (`<action>@<sha> # vX`) — closes the last mutable-input channel into CI execution (a moved/compromised tag would run arbitrary code with repo secrets next run); automated dependency updates keep SHA+comment pairs upgraded in lockstep; audit receipts in SECURITY.md section 7 (high-severity axes re-verified CLEAN, incl. the new mobile-gate.yml)
- **#589** web — `lookbook_atelier` layout DNA family: gallery-led, story-first storefronts (the lookbook wall opens the home page — announcement → curated image_gallery → hero; no countdown/trust-bar/stats urgency furniture; quiet `editorial` motion; Lookbook/Shop/Story vocabulary) + 3 new templates — Linen & Thread Archive, Fired & Formed, The Plate Room (catalog 51→54 stacked on #588; about/faq/contact/policies sequences all distinct 10-of-10)
- **#588** web — `kinetic_mosaic` layout DNA family: film-led storefronts (product film before the hero, bold motion, Films/Shop/Story vocabulary) + 3 new templates — Circuit Cinema, Pulse Filmhouse, Redline Film Garage (catalog 48→51 on the merged template wave — 51 templates / 9 families / 9-of-9 distinct signatures)
