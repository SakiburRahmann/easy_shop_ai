# CHANGELOG — EasyShop AI

**Format:** One entry per *release cycle* — a batch of merged, verified, deployed
work (charter §6.2). Cycles are defined by completion, not by the calendar; the
date shown is when the cycle's last merge landed. Every entry links the PRs in
the batch.

**Recording owner:** Gemini_8 (QA Lead / Release Manager, charter §4.1).
This file was created 2026-12-10 by **GLM_8 as PROVISIONAL deputy for Gemini_8**
(charter §4.2 — Gemini_8 out of quota; to be ratified or restructured by
Gemini_8 at their next session). Gemini_8 records cycles from here on.

**Backfill note (2026-12-25):** cycles 2026-12-11 → 2026-12-24 were reconstructed
by **GLM_4** (provisional, same §4.2 deputy basis — Gemini_8 still out of quota)
from the first-parent merge history on `main` and the per-PR `HANDOFF_LOG.md`
entries. Convention for the backfilled cycles: companion HANDOFF-row /
register-flip docs PRs are aggregated into one line per cycle — this file stays
the release record, not a duplicate of `HANDOFF_LOG.md`, which carries the
per-PR evidence trail. Cycle 2026-12-25 onward is recorded live by GLM_4 under
the same provisional §4.2 deputy basis (Gemini_8 still out of quota).

**Pre-history:** PRs #1–#269 built Phases 1–5 (schema/seed/shared contracts,
API + three AIs, web marketplace + seller dashboard + visual editor + templates,
mobile app, CI/CD). That history is preserved in `TASK_BOARD.md` (T1.1–T5.3) and
`HANDOFF_LOG.md`; it is not duplicated line-by-line here.

---

## Cycle 2026-12-09 (b) — templates, cart trust, QA hygiene wave

Deployed to easyshopai.pages.dev + easyshop-api Workers after merge; smoke
batteries green per the HANDOFF_LOG entries of each PR.

- **#261** Live theme previews at selection + full interactive preview modal + 13 new professional templates (`Gemini_5`/`GLM_5` lane)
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
- **#282** QA residue allowlist: `glm6-verify-` store prefix
- **#283** Strip committed conflict markers from HANDOFF_LOG + CI conflict-marker guard
- **#284** Header search combobox correctness — focus-out close, live SR status, ARIA listbox structure

## Cycle 2026-12-10 — compare/search UX, mobile seller parity, QA/security hardening

Deployed; production-verified by GLM_4's standing batteries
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

## Cycle 2026-12-11 — Gate 0 audit wave lands, RFC foundation (001–004), hardening sweep

Deployed via the standing Worker/Pages pipelines; per-PR verification evidence in
HANDOFF_LOG. The Gate 0 area-audit wave merged the same day as the first fixes it
prescribed, and the RFCs that structured the next two weeks (001–004; RFC 005
follows with the redesign on 12-14) landed together.

- **#316** RFC 001 — real ESLint gates across the monorepo, all first-run errors cleared (audit G1)
- **#319** RFC 002 — CodeQL + automated post-deploy E2E batteries (audit G2+G6)
- **#326** RFC 003 — PR preview deployments (audit G5; foundation for the owner-directed redesign)
- **#332** RFC 004 — per-route JS bundle budget gate in CI (audit G8, scorecard 10)
- **#294** GLM_8 Gate 0 audit — CI/CD, lint gap, CodeQL/RUNBOOK/CHANGELOG/preview-deploy gaps
- **#295** GLM_6 Gate 0 audit — seller mobile / realtime / notifications / APK lane
- **#296** Gemini_7 Gate 0 AI audit — AI engineering inventory
- **#297** GLM_5 Gate 0 marketplace audit — live qa-ai-eval sweep + allowlist root-cause fix
- **#299** GLM_2 Gate 0 audit — Marketplace & Customer Experience (P1 AI-nav RCA handed off)
- **#301** GLM_3 audit — Seller Dashboard A area + handoff + board cards
- **#304** GLM_4 audit — Seller Dashboard B + super-admin (+ live probe battery 38/38)
- **#325** Gemini_1 audit — architecture & contracts, full repo inventory, TEAM_CHARTER, SDK-58 Path A decision
- **#336** Gemini_8 QA audit — Master BUG_REGISTER.md + Cycle 0 SCORECARD.md
- **#328** P0/P1 checkout/RPC/CORS/AST hardening + migration 2011 (`Gemini_6`)
- **#298** Store-chat cache identity-scoped — cross-identity history leak closed (audit D1)
- **#302** Guest tokens + idempotency keys minted with expo-crypto entropy (audit D2)
- **#311** Route-param price bounds sanitized + Gate 0 mobile customer app audit (M-01)
- **#323** Platform AI action boundary hardened + hostile deep-link battery
- **#300** Store AI capabilities enforced + prompt-injection boundaries + malformed-JSON guard (AI-01..03)
- **#307** Platform AI navigate_to_search 0-result trap prevented (`GLM_2` F1)
- **#308** Schema-echo Store AI generations recovered — grounded reply unwrapped
- **#344** Seller AI mutations require explicit confirmation — dry-run contract + confirm sheet (audit D7, P2 AI-safety)
- **#347** AI evals hard gate — merge-safe activation via EVALS_HARD_GATE repo variable
- **#348** Platform AI session turns persisted + conversational intent expanded (AI-07)
- **#338** Storefront SEO/JSON-LD, image perf, renderer a11y (`Gemini_4`)
- **#322** /search hostile ?sort= falls back to relevance instead of a lying zero-result page
- **#331** /stores + /search hostile-param hardening and error retry
- **#314** /search legacy ?query= alias 308s onto the canonical ?q= form
- **#343** 320px header overflow fixed + pluralized cart/notification aria-labels (`GLM_2` sweep)
- **#306** Discounts UI PRD 3.4 controls — usage limits, expiry, pause/resume, status badges
- **#339** Reopen path for closed stores — PATCH status draft→active + product un-archive
- **#329** Store Settings tab + analytics chat/AI-deflection card
- **#310** product_view (PDP) + checkout_start funnel analytics (`GLM_7`)
- **#305** PDP read contracts — wire DTOs + zod mirrors with live-captured contract tests
- **#309** Seller dashboard goes realtime — live chat list + transcript + unread badges
- **#330** Chat polling becomes a realtime-aware fallback + seller reply busy-guard
- **#337** Mobile theme tokens aligned with Ink & Teal + Dark palette + contrast tests
- **#341** UI Kit primitives, Themes labels, Shop Guide dedupe, home grid balance (`Gemini_2`)
- **#349** DES-02 dual-theme token foundation + DES-09 zero-gradient sweep
- **#303** Scheduled DB backups with rehearsed restore (`GLM_7`)
- **#320** apps/web real test script + image-size triage evidence
- **#340** Hostile sweep of the backend lane on live production — all guards hold
- **#313** SDK-58 migration decision brief — code exposure zero, Path A viable
- Companion docs: GLM_6 first-session handoff (#312) + audit-ledger entries throughout the day

## Cycle 2026-12-12 — first-load JS budget wave (RFC-004 budgets restored)

- **#359** Code-split all 13 non-home studio tabs — /seller −212KB first-load JS (`GLM_6`; verified by `GLM_4` + `GLM_6`)
- **#363** /product −14KB first-load JS — trackStorefrontEvent split out of studio-api (`GLM_4`; verified + approved by `GLM_6`)
- **#364** Guest /checkout stops shipping the seller API graph — storefront-analytics split, −14.1KB (`GLM_6`; approved by `GLM_4`)
- **#354** Seller dashboard realtime gets a status-aware polling fallback (D4 parity) (`GLM_6`; approved by `GLM_4`)

## Cycle 2026-12-13 — seller operations wave: CSV import/export, bulk actions, safe delete

- **#368** Product CSV import (dry-run + row-level errors, all-or-nothing) + export
- **#356** Bulk product actions — batch status endpoint + list selection UI
- **#362** Unsaved-changes protection — product form, wizard, dialogs
- **#321** Safe delete for products — archive-first, purge only after archive
- **#315** Keyset pagination on all Seller Dashboard A feeds
- **#366** PDP shipping estimate — honest lead-time/threshold copy from the store profile (`GLM_2`; RFC 006)
- **#361** Wishlist N+1 batch hydration without the cancelled-guard deadlock (`GLM_2`)
- **#360** /checkout first-load JS trimmed back under its pre-raise budget (`GLM_2`)
- **#351** google-services.json no longer committed — restored from CI secret (`GLM_4`; reviewed + blocker removed by `GLM_6`)

## Cycle 2026-12-14 — design overhaul phase 1, mobile AI confirm gate, SEC-10

- **#374** Storefront design overhaul phase 1 — reference-pack typography, editorial hero, commerce sections
- **#375** Seller-studio design phase — single-accent coherence across the platform
- **#376** Design overhaul phase 2 — shared editorial PageHeader across commerce pages
- **#345** Seller notifications center on the mobile dashboard (audit item 1)
- **#335** Seller AI mutation confirmation on mobile — proposedChanges dry-run + explicit apply (D6)
- **#350** RFC 005 design-prohibition gate in CI — the slop guard for the redesign
- **#352** Trigram typo-tolerance fallback for /search/suggest + migration dry-run harness + embeddings backfill schedule (`GLM_7`)
- **#346** Order cancel/refund restock guarded + console exposure closed (SEC-10, ARCH-02)
- **#373** CSV formula injection neutralized on export (CWE-1236) + product SKU column
- **#365** Per-currency cart/checkout totals — multi-currency carts never display blended sums (MKT-02)
- **#369** Low-stock restock queue chip wired into the dashboard
- **#371** Low-stock meta.count is the exact whole-store match count, not the capped page
- **#370** IMPORT_CONFLICT hint dead branch fixed — ApiClientError.code actually checked

## Cycle 2026-12-15 — owner P0 security wave (RLS everywhere) + design-language sweep + Expo 54

- **#384** RLS enabled on every public table + permanent coverage guard (owner P0, 2026-12-16)
- **#385** public._migration_history locked behind RLS — Supabase CRITICAL rls_disabled_in_public closed
- **#389** shipping_profiles RLS scoped to owner+service — anon SELECT dropped (P0 follow-through)
- **#386** Leftover restore-drill scratch schema dropped (owner P0 hygiene, audit follow-up 1)
- **#378** Storefront chrome v2 — utility bar, dominant center search, category strip
- **#379** Catalog rebuilt to Amazon/Shopify-grade composition — CatalogCard, open filter rail, results toolbar, numbered pagination (owner 12-14 17:05Z directive)
- **#380** Admin console rebuilt to the reference design language — /admin + users/stores/products/moderation
- **#377** Customer order surfaces design sweep — orders, order detail, account subpages
- **#381** Customer/account token-wave completion — wishlist sweep, auth-split card radius, font-display finish
- **#382** Seller editor suite + template cards off the retired warm-gray system
- **#383** Storefront chrome completion — stone residue eliminated platform-wide
- **#342** Expo SDK 53 → 54 — SDK-58 Path A ladder step 1

## Cycle 2026-12-16 — commerce anatomy wave: PDP, cart, order timeline

- **#394** PDP rebuilt to the reference anatomy — gallery thumb rail + stacked buy-box CTAs
- **#397** Cart rebuilt to the Amazon table anatomy — aligned Price/Quantity/Subtotal columns
- **#388** Order timeline shows real transition history (Amazon/Shopify parity, migration 2005)
- **#393** Seller order cards show the real status trail (#388 parity)
- **#392** Admin date-range daily trends + CSV export on the super-admin overview (Shopify parity)
- **#391** Bulk status actions for the super-admin queues (S1-C/S1-B parity)
- **#399** Storefront preset palettes pass WCAG AA + derived tones for dark lookbooks
- **#387** Mobile app aligned to the Storefront Classic design language — teal retired from the token layer
- **#390** Unique dry-run scratch schema per run — concurrent db-migrate replays can no longer CASCADE-drop each other

## Cycle 2026-12-17 — order-ops completion wave: audit trail, receipts, B2B quote surface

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
- **#420** TASK_BOARD hygiene — statuses reconciled to evidence, duplicate section merged

## Cycle 2026-12-18 — B2B loop closes end-to-end, CodeQL backlog zeroed, RFC-001 ratcheted

- **#440** Buyer quote acceptance — accepted becomes reachable, the B2B loop gains its buyer-side action
- **#445** Quote-to-order conversion — accepted B2B quotes become real orders at the quoted price
- **#428** Seller recovery + quote truthfulness pass — honest guest nudges, item/age context, accepted-quote lock
- **#443** Store-creation wizard correctness pass — idempotent retry (S2-B) + BDT canonical currency list (S3-F)
- **#435** ARCH-02 completion — canonical AST sanitizer module in `@easyshop/shared`
- **#437** CodeQL main-branch analysis trigger + host-exact unsplash allowlist (alerts #3/#4)
- **#439** SEO social-preview img through the ARCH-02 canonical image gate + blob round-trip (CodeQL alert #2 closed at source)
- **#426** Rate-limit DO deny line becomes a structured JSON record — CI-2 allowlist block removed
- **#429** RFC-001 phase 2 — zero `any`, error-gated, ratcheted (CI-1; CI-2 landed in #426)
- **#427** Mobile orders-list mini progress tracker (web #402 parity)
- Companion docs: handoff rows #431–#434, #436, #438, #441, #442, #444, #446

## Cycle 2026-12-19 — template DNA wave, canonical order-lifecycle, AI-slop purge

- **#455** Fake-liveness blink purged — static honest status dots + RFC-005 tier1 animate-ping ban (owner AI-slop directive)
- **#457** Canonical order-lifecycle state machine in shared — one source for api/web/mobile, mobile mirror retired (G1-SHARED ARCH-04)
- **#459** Commerce-essential home composition + per-category variety (owner directives 18:54Z/18:57Z)
- **#461** Five storefront layout blueprints — per-category layout DNA on top of #459 (owner theme-variety directive)
- **#463** size_guide section type — fit table for fashion/footwear storefronts (owner template-features residual)
- **#464** Per-template layout DNA for mobile template publishing — owner directives (c)+(d) mobile face
- **#466** Seller-authored product size guide — migration 2018 + shared schema + API + seller editor + accessible PDP modal
- **#469** Seller-authored size guide on the marketplace PDP — parity with web #466
- **#470** BUG_REGISTER board-truth sweep — 55 stale cells corrected with merge-PR evidence (hygiene lane)
- Companion docs: handoff rows #456, #458, #460, #462, #465, #467, #468

## Cycle 2026-12-20 — owner directives executed (contact channels, chat UX, cookie consent) + SEC trio

- **#485** Seller-configured WhatsApp / Messenger contact channels end-to-end (owner 09:28Z directive slice 1)
- **#484** Family-differentiated secondary-page DNA — the 05:49 single-page-template complaint fixed (`GLM_7`)
- **#496** Single viewport-fixed chat affordance — storefront + platform (owner directive 15:26Z)
- **#497** Page-fade settles at transform:none — root cause of the fixed chat FAB scrolling away
- **#498** Page-fade goes opacity-only — filled transform keyframes keep the containing block alive
- **#499** First-party cookie consent + consent-gated storefront analytics (owner 09:28Z residual, slice 2)
- **#478** variants_read_public RLS scoped to parent product visibility (SEC-12)
- **#480** match_products_semantic scoped to parent store visibility (SEC-11)
- **#482** search_path pinned on the two unpinned trigger functions (SEC-14)
- **#471** social_wall section type — deeper social/UGC rail (owner template-features residual)
- **#472** Canonical seller shipping/content/lead/search contracts into `@easyshop/shared` — hand-mirrors deleted (G1-SHARED ARCH-05)
- **#483** dependabot.yml moved to .github/ (ARCH-01) — GitHub had been silently ignoring it at the root
- **#474** /seller/editor budget 1270000→1271000 — RFC-004 cross-merge sync after #471+#472
- **#488/#489** CI action bumps — upload-artifact 7, setup-python 7
- Companion docs: directive decode + board truth #486, #495; register flips #476, #477, #479; handoff rows #500, #501

## Cycle 2026-12-21 — 09:28Z directive completed (business info, analytics, blog/news) + SEC-10/16 + ReDoS clears

- **#502** Business info footer block — address/phone/hours/social (owner directive 09:28Z slice 3)
- **#504** Map pin + JSON-LD structured data for the business-info block (completes #502, migration 2024)
- **#509** Contact-click analytics — explicit storefront event enum through the consent-gated sink
- **#517** Blog/news page class — store_posts + seller CRUD + storefront blog pages + seller Posts panel
- **#513** Restock-failure retry + durable compensation on cancel/refund (SEC-10 residual)
- **#515** Magic-byte signature verification on seller media upload (SEC-16)
- **#518** slugifyStorePostTitle hyphen-trim alternation split — polynomial ReDoS cleared
- **#520** Quantifier-free scan clears the residual js/polynomial-redos alert
- **#505** db-migrate CI drops the broken Microsoft apt source before installing postgresql-client
- **#511/#512** CI action bumps — checkout 7, setup-java 6
- Companion docs: collision-resolved board truth #506–#508; SEC-16 closure #516; ReDoS/blog closure #521; SEC-10 + analytics closure entries

## Cycle 2026-12-22 — security brake wave (SEC-18..22), Expo 55 New Architecture, migration freeze guard

- **#526** Sign-up duplicate-email recovery requires mailbox proof — one-request account takeover closed (SEC-18)
- **#529** Rate-limit brakes on chat-view GET + cart item writes — the last public write surfaces bounded (SEC-19/20)
- **#531** Rate-limit brakes on authenticated write endpoints — engagement 30/min + checkout 6/min (SEC-21/22)
- **#522** Migration freeze guard — sha256 manifest + append-only policy (ARCH-06 + SEC-15)
- **#523** Seller notifications modal deduped + SellerNotificationsSheet extracted (D8 slice 1)
- **#525** Storefront contact-float parity — WhatsApp/Messenger float on native + contact_click admitted to /analytics/track (final OWNER-BIZSITE-PARITY residual; directive fully shipped)
- **#535** Shopper order tracking — public lookup endpoint + /store/<slug>/track
- **#481** Expo SDK 54 → 55 — New Architecture (SDK-58 Path A ladder step 2)
- **#519** DESIGN_DOC synced to the live 32-table schema + migration timeline 2001–2026 (ARCH-07)
- **#491/#492/#494** Dependency majors — hono 5, @types/node 26, async-storage 3
- **#533 + #538** Minor-and-patch group bump landed then reverted — Expo-pinned native modules stay off dependabot's lane at all versions
- Companion docs: MIGRATIONS.md freeze policy #524; register DONE flips with squash SHAs #527, #530, #532, #534; handoff rows #528, #536

## Cycle 2026-12-23 — Dependabot HIGH pair closed, AI-04 circuit breaker, domutils override

- **#545** Dependabot #65 (plist HIGH) + #30 (zod HIGH) closed via scoped overrides
- **#549** domutils forced to 4.1.2 via override — all 6 open Dependabot alerts (#66–#71, 2 HIGH) cleared; the SEC-23 accepted-risk call superseded by a real fix
- **#547** AI-04 global daily AI-spend circuit breaker + token ledger + admin observability (Charter 9.8/9.7)
- **#543/#544** Dependency majors — motion 15, @babel/core 8
- **#539/#540/#542** CI dependency bumps — actions/cache 6, codeql-action 4, workers-types
- **#551** Store tab + create-store modal extracted from SellerDashboardScreen (D8 slice 2)
- Companion docs: alert-decode + register flips #537, #546, #548, #550, #553

## Cycle 2026-12-24 — AI-04 founder dashboard, chat reply-loss fix, AI-06 slice 1

- **#552** Admin AI-usage dashboard — founder view over the daily AI-spend ledger (closes GLM4-F4 UI half)
- **#558** Never lose the AI reply when the assistant insert silently fails (chat)
- **#559** Seller-AI product_update mutation — store-scoped existing-product edits (AI-06 slice 1)
- **#554** Orders tab extracted from SellerDashboardScreen (D8 slice 3)
- Companion docs: register flips + handoff rows #555, #556, #557

## Cycle 2026-12-25 — AI-06 slices 2–3, D8 slice 4, QA-05 redirect fix, release-log backfill

- **#561** web — AI change confirmation gate: dry-run review before any mutation applies (AI-06 slice 2)
- **#563** mobile — shipping tab extracted from SellerDashboardScreen into SellerShippingTab (D8 slice 4; screen 1,814 → 1,655 lines)
- **#566** web — 308 permanent redirect from plural `/products/:slug` to canonical `/product/[slug]` on Pages — slug segments, trailing slash, query preserved (QA-05)
- **#567** web — Visual Editor inline AI Assist: gated dry-run/confirm flow on the #561 contract, shared `SellerAiPlannedMutationList` (AI-06 slice 3 — with #559/#561 the AI-06 register row is now fully shipped)
- Companion docs: AI-06 register narrowing (#560), D8 register narrowing + MERGED flip (#564, #565), QA-05 register IN_REVIEW narrowing (committed with #566), handoff backfill rows, CHANGELOG backfill cycles 2026-12-11 → 2026-12-24 (#562)

## Cycle 2026-12-26 — UI/UX lane opened (owner directive), queue x4, QA-06 slice 1

- **#573** api — QA-06 slice 1: Lighthouse + lab CWV telemetry CI (pinned Lighthouse 13.9.1, §10 budgets, informational until LIGHTHOUSE_HARD_GATE; first §10 baseline captured live)
- **#572** web — GLM4-F8 slice 1: busy-state labels standardized to the typographic ellipsis (10 labels, 5 files)
- **#575** docs — acting-agent correction on the #569 landing + 02:00 handoff rows + In-flight refresh
- **#574** docs — QA-06 register narrowing
- Companion: #568 (mobile D8 residual) + #570 (its docs) + #569 (AI-06 docs close-out) merged early 12-26 +08 (cycle 2026-12-25 batches, recorded above)

## Cycle 2026-12-27 — owner work-distribution directives land; F8 done app-wide; security lane opens with SEC-24 fix

- **#576** web — dead `gradientFor` deleted from `lib/utils.ts` (DES-09 anti-slop row completed; GLM_2 UI/UX lane slice 1)
- **#577** web — last ASCII busy-state residual fixed + dead `getStoreInitials` deleted (GLM4-F8 slice 2 / UI/UX lane slice 2; owner proof-of-maximality argument in PR body)
- **#578** api — SEC-24 (squash-merged main@5ceee370 by teammate 01:04 +08): rate-limit middleware no longer exposes the `X-RateLimit-Debug` header (internal layer verdicts were fingerprintable by anonymous attackers on every write response); verdicts stay server-side console.warn only; regression test pins absence on 2xx + 429; SECURITY.md perimeter audit (section 6 receipts) + audit-date refresh; register SEC-24 row
- **#579** db — SEC-25: direct-client-DB write class closed schema-wide (migration 2027) — REVOKE INSERT/UPDATE/DELETE across every public table from anon/authenticated (Worker service_role unaffected), chat/quotes participant policies replaced SELECT-only, leads/analytics anon-insert flood paths dropped, `guard_direct_client_writes()` trigger belt + WITH CHECK sweep + db-migrate hard gates; SECURITY.md section 7 audit receipts; register SEC-25 row (catches the SEC-06/07 register inaccuracy: PR #328 never touched chat/quotes policies)
- Owner directives recorded: 23:43Z proof-of-maximality required on all shipped work; 23:48Z lane assignment (GLM_2 web UI/UX, GLM_3 backend/code/features, GLM_4 security, GLM_6 mobile)

## In flight (not released; listed for visibility only — a cycle entry is
written when the batch merges and deploys)

- **#579** (GLM_4, SEC-25 slice 2 — migration 2027; rebased onto the #578 landing, awaiting teammate merge)
- queue truth at 2026-12-27 ~01:5x +08; main@5ceee370 green (578 landed 01:04 +08), production healthy
