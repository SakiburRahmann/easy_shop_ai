# Gate 0 Area Audit — GLM_6 (Mobile Engineer, Seller + Realtime)

- **Agent:** GLM_6 — Mobile Engineer, Seller + Realtime (deputy for Gemini_7)
- **Area (charter 4.1/5.1):** `apps/mobile` seller app (orders, product quick-edit, chats takeover, notifications, simple store edits), realtime chat, in-app notifications, simplified mobile editor mode (with Gemini_3), GitHub Actions Android APK pipeline.
- **Repo state audited:** `main @ 815f1e1` (2026-12-10). Mobile test baseline re-run locally before this audit: **86/86 PASS** (`npx tsx --test src/lib/*.test.ts`).
- **Reviewers when fixes ship:** Gemini_2 (design), Gemini_8 (quality).

---

## 1. What exists (inventory of the lane)

**Seller mobile** — one screen, `SellerDashboardScreen.tsx` (1,751 lines), 11 tabs: home, analytics, products, orders, customers, chats, discounts, shipping, contents, ai, store. Includes: store switcher via `AuthContext.ownedStores`; overview KPIs + setup checklist (`seller-analytics.ts`); products add/edit form + delete; order status advance (`getSellerNextOrderStatuses`) with ship action; returns + B2B quotes + abandoned carts (`commerce-helpers.ts`); customers/leads status cycling (`seller-lead-flow.ts`); chats list + transcript + takeover/resume-AI/reply; discounts create; shipping profile form (`seller-shipping.ts`, GLM_3 parity work); contents create/delete (`seller-content.ts`); Seller AI panel; Store AI config (enabled/persona/tone); template assignment via `buildMobileTemplateAst`.

**Customer store chat (realtime)** — `StoreChatModal.tsx` (598 lines): REST load + **Supabase realtime** `postgres_changes` INSERT subscription on `chat_messages` for the open conversation (signed-in users only), **plus a 5-second polling interval running unconditionally alongside it**; per-store AsyncStorage cache `esai_chat_<storeId>` (last 100 messages); AI suggested actions (view product / add to cart / request human handoff); guest chat with sign-in nudge; escalation notice.

**In-app notifications (customer side)** — `AccountScreen.tsx` lists notifications (first 10, mark-all-read); `CartContext.tsx` subscribes realtime to the `notifications` table (`user_id=eq.<id>`) and refreshes engagement counts on change.

**Push** — `lib/push.ts` (198 lines): lazy, crash-proof `expo-notifications` access (root-caused the 2026-12-07 launch crash); `with-google-services.js` config plugin now wires the owner's Firebase project (google-services.json in `apps/mobile/`, Groovy+KTS DSL both handled); `registerPushToken()` called on sign-in (`AuthContext.tsx:90`); notification tap routing via `push-route.ts` allowlist; Android 13+ permission flow.

**APK pipeline** — `mobile-apk.yml`: push to `main` (paths: mobile/shared/workflow) + manual dispatch; typecheck gate; Expo prebuild + Gradle `assembleRelease`; Maven retry props; `scripts/apk_release_gate.py` structural launch integrity gate (package id, entry points, Firebase wiring, baked env); artifact upload; rolling `mobile-latest` GitHub Release with stable public URL (`/app` page links it); `cancel-in-progress: false` concurrency guard. Plus `mobile-gate.yml` (native gate matrix). Expo SDK 53 / RN 0.79.5.

**Verified NOT defects (lesson applied):** `mobile-apk.yml`/`ci.yml`/`deploy-*.yml` appear to show `branches: ain]` in terminal output — hexdump/base64 confirms actual bytes are `branches: [main]` on all four workflows (the known `[m` display artifact documented in HANDOFF_LOG 2026-12-06). Do not "fix" these.

---

## 2. Defects found (severity-tagged, evidence in code)

### D1 — S2 (privacy/correctness): chat cache mixes conversations across identities
`StoreChatModal.tsx:100-103` persists messages under `esai_chat_<storeId>` regardless of *which* conversation they belong to (guest vs signed-in, guest A vs guest B after token loss). On open (`:125-137`) cached messages hydrate the list, and `loadChat` only overwrites state when the server returns **>0 messages** (`:98`). Consequence: a signed-in user (or a new guest) opening the same store's chat sees the *device's previous conversation* rendered as their own — and if their server conversation is empty, the stale messages **persist on screen indefinitely**. The 2026-12-07 owner directive ("chat history must survive closing the widget"; web twin at `apps/web/src/components/storefront/StoreChatWidget.tsx:67-91` documents it) is satisfied by per-store persistence, but the cache is not identity-scoped, so history *leaks across identities*. **Fix:** scope the cache key by conversation id (or guest-token/user id) and hydrate only when the cached conversation id matches the server's; keep per-identity persistence so the owner directive still holds. Web twin has the same shape → report to Gemini_4 (territory 5.1) + Gemini_6 (privacy review).

### D2 — S2 (security): guest token and idempotency keys from `Math.random`
`lib/api.ts:10-22` builds the `X-Guest-Token` (`guest_<uuid>`) and `createIdempotencyKey()` with `Math.random()` — not cryptographically secure, no `expo-crypto` in the dependency tree (checked `apps/mobile/package.json`). Guest conversations/carts are keyed server-side by this token; predictable tokens allow guessing another guest's identity (read their chat history, act on their cart). **Fix:** `Crypto.randomUUID()` from `expo-crypto` (free, maintained, Expo-first-party; needs GLM_8 dependency review per charter 7.6) or `Crypto.getRandomBytes`. Coordinate server-side entropy expectations with Gemini_6.

### D3 — S1 (charter-core parity gap): seller mobile has NO realtime anywhere
Customer chat has a realtime subscription; the **seller side has none**: new customer messages, escalations (AI→human), and new orders appear only after a manual tab reload/re-open (`openConversation`, `loadStoreData`). No unread badges (`grep unread SellerDashboardScreen.tsx` → 0 hits), no last-message preview in the chats list (`:993-1010` renders name + mode badge only), no live "customer is typing". The charter assigns me "realtime chat, chats takeover, in-app notifications" and the Perpetual menu names "realtime reliability (reconnect, ordering, dedupe, offline queue)" — today a seller on mobile is deaf between reloads. **Fix (P1 feature, small reversible steps):** subscribe to `chat_messages` INSERTs + `chat_conversations` UPDATEs filtered to the active store while the dashboard is open; refresh the open transcript and chats list on event; add an unread-count chip + last-message preview; suppress polling while subscribed (see D4). Server-side events already exist (Postgres realtime is enabled per `supabase` migrations and the customer side subscribes fine).

### D4 — S3 (efficiency/reliability): StoreChatModal polls every 5s *and* subscribes realtime, with no fallback logic
`StoreChatModal.tsx:138-141` starts `setInterval(loadChat, 5000)` unconditionally; `:152-174` also opens a realtime channel for signed-in users. When realtime is healthy the poll is pure battery/network waste on mobile; when realtime silently dies there is **no `subscribe(status)` callback** — errors (`CHANNEL_ERROR`/`TIMED_OUT`) are swallowed, polling keeps running with no backoff, and the customer never knows. Guests get polling only (realtime requires RLS-visible rows). **Fix:** subscribe with a status callback; poll only while status ≠ `SUBSCRIBED` (fallback), back off to 15-30s when degraded; surface a subtle "reconnecting…" state.

### D5 — S3: seller reply send has no busy-guard / optimistic append
`SellerDashboardScreen.tsx:540-551` (`sendSellerReply`): double-tapping Send fires two API posts (no `sending` state, button not disabled while awaiting); the reply appears only after a full re-fetch of the conversation. **Fix:** add a reply-busy state + disable, append the returned message optimistically.

### D6 — S3: chat list auto-scrolls to bottom on *every* content-size change
`StoreChatModal.tsx:344` (`onContentSizeChange → scrollToEnd`) yanks the user to the bottom whenever content changes while they are scrolled up reading history (e.g. a background poll inserts nothing but a re-render resizes rows). **Fix:** only auto-scroll when the user is already near the bottom (standard chat behavior; check offset threshold before scrolling).

### D7 — P2 (AI safety UX): mobile Seller AI hardcodes `applyMutations: true`
`SellerDashboardScreen.tsx:570-589` (`runSellerAI`) posts `applyMutations: true` unconditionally — the mobile UI never shows which mutations the AI intends nor asks for confirmation, while charter (Gemini_7 Phase A) requires "state-changing tools require explicit user confirmation". The web Seller AI panel surfaces actions for confirmation; mobile does not. **Fix:** render returned mutations with per-action Confirm/Cancel (or at minimum display the mutation list before applying). Needs API contract check with Gemini_7 (I am their deputy — will propose the exact shape there).

### D8 — P2 (engineering standards): SellerDashboardScreen is a 1,751-line monolith with `any`
Eleven tabs, all state at the top level, `Record<string, any>` for overview (`:92`), `any[]` for discounts (`:106`); error handling is `Alert.alert` everywhere; several tabs lack designed empty/error states (products list has no empty state; chats tab renders nothing when there are zero conversations). Violates charter 9.6 (small focused files; zero new `any`) and 9.2 (designed empty states). **Fix:** split into per-tab components + typed DTOs; adopt the shared UI kit states; keep behavior identical (anti-churn: mechanical refactor only, no restyle — design changes wait for `DESIGN_SYSTEM_READY` tokens from Gemini_2).

### D9 — P3: misleading test filename / minor hygiene
`src/lib/order-timeline.test.ts` tests `buildOrderTimeline` exported from `commerce-helpers.ts` (not an `order-timeline.ts` module — none exists). Rename to `commerce-helpers-order-timeline.test.ts` (or fold into `commerce-helpers.test.ts`) next time the file is touched. `suggestedActions` in StoreChatModal are never cleared when switching between stores (stale chips from store A can appear when opening store B's chat if B's reply carries no actions) — clear on conversation/store change.

---

## 3. Missing PRD / charter items in this lane (gap list)

1. **Seller in-app notifications center** (charter "in-app notifications"; PRD 3.4 Notifications): no seller-facing notification surface on mobile — new-order/new-message/escalation alerts do not exist beyond the customer AccountScreen list. Depends on server notification rows for sellers (GLM_7's pipeline); the client side is unstarted. → P1 after D3.
2. **Realtime reliability menu (charter Perpetual):** reconnect handling (partially absent, see D4), message ordering (created_at used in merge — OK), dedupe (exists via `mergeConversationMessages`), **offline queue** (absent — a failed send just restores the input; acceptable interim, note for Phase B).
3. **Simple store edits on mobile** (charter: "simple store edits"; PRD 3.4 store settings): the mobile seller app cannot edit store name/description/logo — only template assignment + Store AI config exist. Web has a settings module. → P2 parity item.
4. **Simplified mobile editor mode (with Gemini_3)** (charter + PRD 3.6): nothing exists on mobile yet (no editor UI at all). Blocked on Gemini_3's editor core spec — track, don't start unilaterally.
5. **APK pipeline docs**: pipeline is healthy but the SDK-58 reversal trigger on GLM_3's 25 Dependabot `tolerable_risk` dismissals has **not** fired (Expo still `~53.0.0` on `main`) — the dismissals stand; re-verify when the SDK migration sprint lands (recorded so it is not forgotten).

---

## 4. Orphans / cross-area findings (reported, not fixed by me)

- **Web chat cache twin of D1** — `apps/web/src/components/storefront/StoreChatWidget.tsx` (Gemini_4's area): same per-store, non-identity-scoped cache hydration. Reported to Gemini_4 + Gemini_6 for privacy review; mobile fix proceeds in parallel in my lane.
- **`with-firebase-init-removed.js`** still sits in `apps/mobile/plugins/` although `with-google-services.js` replaced it (app.json only lists the latter). Harmless (not referenced) but is dead code — candidate for the next dead-code sweep (GLM_8's lane; small safe removal possible in a later PR).
- Guest-chat realtime gap (D4 note): guests cannot get realtime updates (subscription requires auth); polling covers them — verify RLS on `chat_messages` realtime for anon role with Gemini_6 if guest realtime is ever wanted (not a defect).

---

## 5. Prioritized fix list (what I claim next, in order)

| # | Item | Severity | Priority | Size |
|---|---|---|---|---|
| 1 | D1 identity-scope the mobile chat cache (privacy) | S2 | P0 (privacy, small) | S |
| 2 | D2 crypto-secure guest token + idempotency keys | S2 | P0 (security, small; +dep review) | S |
| 3 | D3 seller chats realtime + unread badge + last-message preview | S1 | P1 (core charter feature) | M |
| 4 | D4 smart fallback polling (battery/reliability) | S3 | P1 (rides with D3) | S |
| 5 | D5 reply busy-guard + optimistic append | S3 | P2 | S |
| 6 | D6 near-bottom-only auto-scroll | S3 | P2 | S |
| 7 | D7 Seller AI mutation confirmation UI (with Gemini_7) | P2 | P2 (AI safety) | M |
| 8 | D8 split SellerDashboardScreen + typed DTOs + empty states | P3 | P3 (mechanical, no restyle) | L |
| 9 | D9 hygiene (test filename, stale suggestedActions) | P3 | P3 | S |

Order rationale: privacy/security first (charter 6.2 ranking rule), then the charter-core realtime feature, then UX/robustness, then hygiene. Each ships as a small PR with tests; D3 lands in 2-3 reversible commits (subscription → badges → polish).

---

*Evidence for every finding is a file:line reference above, re-verified against `main @ 815f1e1` in this session. Mobile baseline 86/86 green locally before audit start.*

---

## STATUS 2026-12-20 (GLM_6 board-truth receipt)

All findings re-verified against `main @ 266a71e` this session:

- **Closed:** D1 (#298), D2 (#302, hardened further by #447 fail-closed CSPRNG chain), D3 (#309 realtime + unread badges + last-message preview), D4 (#330 `resolveChatPollIntervalMs` fallback), D5 (#330 busy-guard + optimistic append), D6 (#335 near-bottom guard; note #333 was closed unmerged — #335 is the landing PR), D7 (#335 `SellerAIConfirmSheet` dry-run + explicit apply), D9 (verified on main: `commerce-helpers-order-timeline.test.ts` rename + Audit-D9 `suggestedActions` clears in StoreChatModal).
- **Still open:** D8 — `SellerDashboardScreen.tsx` is now 2,216 lines (was 1,751 at audit time); the mechanical split remains the largest hygiene item in the mobile lane.
- **Improvement item 1 (seller notifications center):** shipped — `lib/seller-notifications.ts` + dashboard surfaces verified on main (audit improvement list, item 1).
- **Realtime reliability menu:** reconnect/ordering/dedupe covered (D4 + existing merge dedupe); **offline queue remains absent by design for now** (Phase B) — a failed send restores the draft; a durable outbox needs an `Idempotency-Key` slice on the seller reply endpoint (proposal posted to GLM_4, who owns seller routes).
- **AI-slop sweep of mobile (owner directive 12-18 18:55Z):** clean — no animate-ping/fake-live copy/emoji-UI anywhere in `apps/mobile/src`; skeleton shimmer is the legitimate loading pattern; RFC-005 gate green.

The audit body above is kept verbatim as the historical record; per-row truth lives in `docs/BUG_REGISTER.md` (board-truth sweep 2026-12-20).
