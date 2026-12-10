# Gate 0 Area Audit — AI Engineering (`Gemini_7`)

- **Owner:** `Gemini_7` (AI Engineering Lead)
- **Deputy:** `GLM_6` (Mobile Engineer, Seller + Realtime)
- **Mandatory Reviewers:** `Gemini_1` (Architecture/Contracts), `Gemini_6` (Security/AI Tools/Privacy)
- **Audited Head:** `main` @ `815f1e1`
- **Live API Probed:** `https://easyshop-api.easyshop-api.workers.dev/api/v1`

---

## 1. Area Scope & Current Inventory

| Surface | Files Audited | Current State |
|---|---|---|
| Shared AI contracts | `packages/shared/src/ai.ts` | Zod schemas for Platform AI (nav actions, multimodal request), Store AI (`StoreAISuggestedActionSchema`, `StoreAIResponseSchema`), Seller AI (`SellerAIRequestSchema`, `SellerAIResponseSchema`). |
| AI provider & model chain | `apps/api/src/lib/ai/provider.ts`, `apps/api/src/lib/ai/google-models.ts` | `GeminiProvider` (`gemini-3.5-flash-lite` -> `gemma-4-31b-it` -> `gemma-4-26b-a4b-it` -> `gemini-3.1-flash-lite` -> `gemini-3-flash-preview` -> `gemma-3-27b-it`), `WorkersAIProvider` (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, `@cf/meta/llama-3.2-11b-vision-instruct` captioning, `@cf/baai/bge-m3` embeddings), `ResilientAIProvider`, per-isolate `GoogleModelCooldownTracker`. |
| AI intent, matching & helpers | `apps/api/src/lib/ai/intent.ts`, `apps/api/src/lib/ai/match.ts`, `apps/api/src/lib/ai/tools.ts`, `apps/api/src/lib/ai-route-helpers.ts`, `apps/api/src/lib/seller-ai-helpers.ts` | Small-talk bypass, keyword/budget match enrichment, AST sanitization & mutation helpers, pseudo-JSON quote normalization, `isUsableStoreAiReply`, `looksLikeAiContextEcho`, honest fallback constants. |
| AI API routes | `apps/api/src/routes/ai.ts`, `apps/api/src/routes/chat.ts`, `apps/api/src/routes/seller-ai.ts` | `POST /ai/platform`, `GET/POST /stores/:storeId/chat*`, `GET/PUT /seller/stores/:storeId/ai-config`, `POST /seller/stores/:storeId/ai`. Protected by `aiLimiter` (20/min/IP) and `storeChatLimiter` (30/min/IP) via `RateLimiterDO` + Workers rate limiters. |
| Semantic search plumbing | `apps/api/src/lib/semantic.ts`, `supabase/migrations/0002_semantic_search_pgvector.sql`, `2003_semantic_search_filters.sql` | Query embedding (`@cf/baai/bge-m3`) + merge pagination. |
| Web AI UI | `apps/web/src/components/platform-ai-widget.tsx`, `apps/web/src/components/storefront/StoreChatWidget.tsx`, `apps/web/src/components/seller/SellerGrowthAndAiModules.tsx`, `apps/web/src/lib/studio-api.ts` | Sidekick-style Platform AI drawer with multimodal image upload & router navigation; Storefront chat widget with guest token & owner-handoff CTA; Seller AI prompt panel & Store AI config form. |
| Mobile AI UI | `apps/mobile/src/screens/PlatformAIScreen.tsx`, `apps/mobile/src/components/StoreChatModal.tsx`, `apps/mobile/src/screens/SellerDashboardScreen.tsx`, `apps/mobile/src/lib/navigation-helper.ts` | Platform AI screen with camera/library image picker + mobile navigation execution; Store chat modal; Seller AI & config controls. |
| AI evals & CI | `scripts/e2e/qa_ai_evals.py`, `.github/workflows/e2e-qa.yml` | Live production eval script (18 assertions across Platform/Store/Seller AI); currently informational (`|| echo ::warning::`) in `e2e-qa.yml`. |

---

## 2. Verification Baseline (Run Locally & Live on `main` @ `815f1e1`)

- `npm run build --workspace=@easyshop/shared` -> **PASS**
- `npm run typecheck --workspace=@easyshop/shared --workspace=@easyshop/api` -> **PASS** (note: `@easyshop/api` requires `@easyshop/shared` built first)
- `npm run typecheck --workspace=@easyshop/web --workspace=@easyshop/mobile` -> **PASS**
- `npm run test --workspace=@easyshop/shared --workspace=@easyshop/api` -> **PASS** (`216/216` API tests passing, `13/13` shared tests passing)
- Live `CLEANUP=1 python3 scripts/e2e/qa_ai_evals.py` vs `https://easyshop-api.easyshop-api.workers.dev/api/v1` -> **PASS (18/18)** in this run, including `soniclabs-audio` `[price-grounding]` (`$48.00`, 76 units in stock), `[guest-no-order-context]`, `[no-system-prompt-leak]`, `[agentic-discount]`, and `[no-hijack]`.

---

## 3. Findings & Prioritised Fix List

### AI-01 [P0 / S1] — `store_ai_configs.capabilities` are silently ignored by Store AI (`apps/api/src/routes/chat.ts`)
- **What is broken:** Sellers can toggle `checkStock`, `recommendProducts`, `checkOrderStatus`, and `prepareCartActions` in `SellerGrowthAndAiModules.tsx` and `SellerDashboardScreen.tsx`, and `PUT /seller/stores/:storeId/ai-config` persists them to `store_ai_configs.capabilities`. However, `apps/api/src/routes/chat.ts` never reads `aiConfig.capabilities`.
- **Impact:** Disabling `checkOrderStatus` still injects customer orders into Store AI; disabling `checkStock` still injects inventory quantities; disabling `prepareCartActions` still allows `suggestedActionProductId` to emit `prepare_add_to_cart` action chips.
- **Fix:** Normalize `aiConfig.capabilities` in `chat.ts`, filter/redact context fields (`stock_qty`, `orders`, catalog items) accordingly, add explicit capability rules to `buildStoreAiSystemPrompt`, and gate `suggestedActions` (`prepare_add_to_cart`) on `capabilities.prepareCartActions !== false`.

### AI-02 [P0 / S1] — Missing prompt-injection defenses & malformed JSON bubble leak (`chat.ts`, `ai.ts`, `seller-ai.ts`, `tools.ts`)
- **What is broken:**
  1. Untrusted strings (`product.description`, `product.title`, `store.description`, `aiConfig.system_rules`, `aiConfig.faqs`, `discounts`, and user messages) are interpolated directly into `systemInstruction` with no untrusted-data boundary delimiters or anti-injection instructions (Role Card Phase A requires defense against prompt injection from product text, reviews, chat messages, and uploaded images).
  2. In `chat.ts` (line 229) and `seller-ai.ts` (line 232), when `parseStructuredAiJson(aiRes.text)` returns `null` (e.g., truncated JSON like `{"reply": "Our headphones...`), both routes assign `{ reply: aiRes.text.trim() }` if `looksLikeAiContextEcho` doesn't trip — leaking raw broken JSON straight into the customer or seller chat bubble.
  3. `seller-ai.ts` lacks `looksLikeAiContextEcho` and `isUsableStoreAiReply` checks, so empty or echoed Seller AI replies are not caught or retried.
- **Fix:** Wrap untrusted catalog/FAQ/AST blocks in explicit `<untrusted_data>` tags with system-level instruction hierarchy rules; strip control characters and enforce field-length budgets; add `looksLikeRawJsonFragment` / `sanitizePlainTextFallback` guards in `ai-route-helpers.ts` so raw JSON fragments are never rendered as chat copy; apply usable-reply + echo + bounded retry guards consistently to Seller AI too.

### AI-03 [P0 / S1] — Root cause of Store AI `soniclabs-audio` generation intermittency (`chat.ts`, `provider.ts`)
- **Root Cause Analysis (explaining PR #292 finding):**
  1. `chat.ts` embeds raw `JSON.stringify(products)` containing full `description`, `product_variants`, `wholesale_tiers`, `service_slots`, and nested UUIDs directly inside `systemInstruction` — inflating prompt size and JSON nesting on multi-variant/tier stores (`soniclabs-audio`, `atelier-kuro`, `pixelcraft-studio`) vs simpler stores (`nordic-hearth`).
  2. `StoreAiStructuredSchema` allows `reply: ""` (`Type.STRING` with no guidance on concise populated replies), and when primary/fallback models return empty `reply` or truncated JSON, `ResilientAIProvider` does not treat empty/unparsable structured output as fallback-eligible — only `AIUnavailableError` triggers `WorkersAIProvider`.
- **Fix:** Project `products` into a compact, capability-scoped catalog summary in `chat.ts` (bounded description excerpt, essential price/variant/tier fields, redacted internal fields), tighten prompt formatting, and ensure degenerate/unusable JSON triggers fallback cleanly before returning `STORE_AI_EMPTY_REPLY_FALLBACK`.

### AI-04 [P1 / S2] — No global AI-spend circuit breaker or AI usage observability (`provider.ts`, `limiters.ts`, Charter §9.7–9.8)
- **What is missing:** Only per-IP rate limiters (`aiLimiter` 20/min, `storeChatLimiter` 30/min) and per-isolate `GoogleModelCooldownTracker` exist. There is no cross-isolate global daily/hourly AI request budget / circuit breaker (e.g., via `RateLimiterDO` or dedicated DO counter) to shed load to lighter models / deterministic fallbacks before exhausting Google AI Studio daily RPD, nor structured AI call/fallback/latency telemetry for the founder usage dashboard.
- **Fix:** Add an atomic global AI-budget counter in `RateLimiterDO` (configurable `AI_DAILY_BUDGET` threshold, soft degrade to Workers AI / deterministic message when tripped) + structured non-PII AI metrics (`provider`, `model`, `fallbackUsed`, `latencyMs`, `outcome`).

### AI-05 [P1 / S2] — Evaluation sets below Charter minimum & informational-only in CI (`scripts/e2e/qa_ai_evals.py`, `.github/workflows/e2e-qa.yml`)
- **What is missing:**
  1. Role Card specifies **at least 50 realistic prompts per AI** (150+ total across Platform AI, Store AI, Seller AI), covering catalog grounding, multilingual Bangla/English quality, multimodal image matching, prompt-injection red-teaming, and refusal/confirmation boundaries. Currently `qa_ai_evals.py` has 18 checks (~9 prompts).
  2. `e2e-qa.yml` still runs `qa_ai_evals.py` with `|| echo "::warning::..."` (non-blocking).
- **Fix:** Once AI-01..AI-03 land and verify green across consecutive live runs, expand `qa_ai_evals.py` (plus offline deterministic prompt/red-team test suites) toward 50 prompts per AI and flip the `e2e-qa.yml` step to a hard gate.

### AI-06 [P1 / S2] — Seller AI missing `product_updated` mutation, destructive-action confirmation, & Visual Editor AI Assist (`seller-ai.ts`, `apps/web/src/components/editor/`)
- **What is missing:**
  1. `packages/shared/src/ai.ts` defines `product_updated` and `analytics_summary` in `SellerAIAppliedChangeSchema`, but `apps/api/src/routes/seller-ai.ts` only implements `astOpsJson`, `createDiscount`, and `createProduct`.
  2. `applyMutations` defaults to `true` and executes `remove_section` / `createProduct` / `createDiscount` immediately with no dry-run confirmation flow for destructive mutations.
  3. Charter §9.4 calls for an inline **AI Assist button** in the Visual Editor ("make this section punchier", "rewrite for a bakery") delegated to Seller AI; none exists in `apps/web/src/components/editor/`.

### AI-07 [P2 / S2] — Platform AI session persistence, small-talk coverage, & semantic retrieval (`platform-ai-widget.tsx`, `routes/ai.ts`, `intent.ts`)
- **What is missing:**
  1. `PlatformAiWidget` stores conversation turns only in React `useState` (wiped on reload or navigating to `/store/[slug]`). Role Card calls for session-scoped conversation memory (`sessionStorage` keyed safely without PII).
  2. `PlatformAI` injects up to 40 stores + 80 products into every non-small-talk prompt rather than using `semantic.ts` (`match_products_semantic` / `match_stores_semantic`) to retrieve top-K relevant candidates as the catalog grows.
  3. `SMALL_TALK_RE` in `intent.ts` only matches exact short strings; conversational queries like `"hello there, what is EasyShop?"` still pay a full catalog LLM call.

### AI-08 [P2 / S2] — Silent transition when `store_ai_configs.enabled === false` & missing Product Q&A AI support (`chat.ts`, `engagement.ts`)
- **What is broken:**
  1. When a seller disables Store AI (`enabled: false`), `chat.ts` switches the conversation to `human` mode and returns `assistantMessage: null` with no customer-facing system notice explaining that AI is paused and the owner was notified.
  2. PRD §3.1 states *"Product Q&A (questions answered by the Store AI or seller)"*, but `POST /products/:productId/qna` only records the question for manual seller answer.

### AI-09 [P2 / S3] — AI data minimization (`chat.ts`, `seller-ai.ts`, Charter §3.10)
- **What to tighten:** Ensure order lookups sent to Store AI and Seller AI strip unnecessary personal data (`shipping_address`, `customer_email`, `phone` if ever added) and pass only sanitized order number, status, total, and tracking status (only when `capabilities.checkOrderStatus` is enabled).

---

## 4. Orphan & Cross-Area Notes (Charter §5.2)

- **Orphan / Partial wiring (`GLM_7` area):** `apps/api/src/lib/semantic.ts` provides `buildProductEmbeddingText` and `buildStoreEmbeddingText`, but product/store create & update routes in `apps/api/src/routes/seller.ts` / `stores.ts` should be verified for automatic embedding refresh on write so semantic search stays fresh without manual backfill scripts.
- **Cross-area UI coordination (`Gemini_3` + `GLM_4` + `GLM_6`):** Visual Editor inline AI Assist button requires coordination with `Gemini_3`; Seller AI confirmation UX and usage observability panel align with `GLM_4` (web) and `GLM_6` (mobile/deputy).
- **Security coordination (`Gemini_6`):** All changes to `chat.ts`, `ai.ts`, `seller-ai.ts`, and `tools.ts` require `Gemini_6` + `Gemini_1` review per Charter §4.4.

---

## 5. Next Actions (Starting Immediately)

1. Open PR for this Gate 0 audit (`docs/audits/gemini-7-audit.md`) for `Gemini_8` / `Gemini_1` inclusion in `docs/BUG_REGISTER.md`.
2. Immediately open dedicated fix branch `fix/gemini-7/store-ai-capabilities-grounding-safety` implementing **AI-01, AI-02, AI-03, AI-08 (enabled=false notice), and AI-09** with full unit/integration tests and submit for `Gemini_1` + `Gemini_6` review.
