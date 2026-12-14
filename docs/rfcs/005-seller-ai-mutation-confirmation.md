# RFC 005 — Seller AI mutation confirmation (confirm-what-you-apply)

**Author:** maintainer (maintainer for maintainer — PROVISIONAL until the lead ratifies)
**Status:** PROPOSED
**Source:** maintainer area audit (PR #295, fix order item 7); Team project maintainer Phase A: *"state-changing tools require explicit user confirmation"*; owner's anti-slop directive.
**Consumers:** `packages/shared/src/ai.ts` (contract), `apps/api/src/routes/seller-ai.ts`, `apps/web/src/components/seller/SellerGrowthAndAiModules.tsx` (maintainer/maintainer surface), `apps/mobile/src/screens/SellerDashboardScreen.tsx` (maintainer surface).

## 1. Problem

The Seller AI performs state-changing mutations (draft AST edits, discount creation, product creation) **without ever showing the seller what will change before it changes**:

- Both existing clients hardcode `applyMutations: true` (`SellerGrowthAndAiModules.tsx:1560`, `SellerDashboardScreen.tsx` `runSellerAI`) and only **log `appliedChanges` after they are already applied**.
- The contract cannot support confirmation today: with `applyMutations: false` the route skips every mutation block entirely and returns an **empty** `appliedChanges` — the proposed mutations are computed by the model but never reach the client. There is nothing to confirm.
- Result: a typo'd prompt ("change all prices to $9") silently rewrites the draft AST or creates junk products. Undo exists for AST (draft/publish) but not for created discounts/products — a seller must clean those up by hand.

This violates the project's AI-safety requirement and reads exactly like the "AI did something I didn't ask for" slop the owner banned.

## 2. Proposal — echo-back confirmation (confirm-what-you-apply)

One response shape addition, one request field addition, minimal server logic. **The server never trusts the echoed ops beyond what it would have applied itself: every apply path re-runs the same parse/validate/sanitize it runs today.**

### 2.1 Shared contract (`packages/shared/src/ai.ts`)

```ts
export const SellerAIResponseSchema = z.object({
  reply: z.string(),
  appliedChanges: z.array(SellerAIAppliedChangeSchema).default([]),
  updatedDraftAst: z.unknown().optional(),
  // NEW — present only when applyMutations=false and the model produced
  // state-changing intents. Each entry carries the exact op payload the
  // server WOULD apply, so the client can render a truthful preview.
  proposedChanges: z.array(SellerAIProposedChangeSchema).default([]),
});

export const SellerAIProposedChangeSchema = z.object({
  opId: z.string(),                     // stable within one response
  kind: SellerAIAppliedChangeSchema.shape.kind,
  summary: z.string(),                  // human-readable, shown in the UI
  data: z.record(z.string(), z.unknown()).optional(), // the exact op payload
});
```

```ts
export const SellerAIRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  applyMutations: z.boolean().default(true),
  // NEW — when applyMutations=true the client MAY echo the op payloads it
  // showed the user (from proposedChanges of an earlier dry-run response).
  // Present  => server applies exactly these ops (validated + sanitized).
  // Absent   => server derives ops from the model as today (back-compat).
  confirmedOps: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
  history: /* unchanged */,
});
```

### 2.2 API route (`apps/api/src/routes/seller-ai.ts`)

1. Extract today's three mutation blocks (AST ops, createDiscount, createProduct) into pure builders: `deriveProposedOps(message, parsed, rawAstOps, currentAst) -> ProposedOp[]` (no side effects).
2. `applyMutations=false`: run the builders, return `proposedChanges` with op payloads, apply nothing. `reply` unchanged (plus one appended sentence: "Confirm in the panel to apply these changes." — honest, no fake handoff claims).
3. `applyMutations=true`:
   - `confirmedOps` present → apply exactly those (each through the existing `parseAiAstOps` / Zod discount / product-create validation; any invalid op is **skipped with a persistenceNotice**, never partially trusted).
   - `confirmedOps` absent → derive + apply as today (all existing callers, including the web until it migrates, behave identically).
4. Response on the confirm call returns the usual `appliedChanges` so the client can reconcile its UI.

### 2.3 Mobile (`SellerDashboardScreen`, maintainer lane)

`runSellerAI` becomes two-phase: dry-run (`applyMutations:false`) → render each `proposedChange` (kind badge + summary) with per-item Apply / Skip and one "Apply all"; confirm posts the same `message` + `confirmedOps` + `applyMutations:true`. When `proposedChanges` is empty the flow collapses to today's chat behavior (read-only asks: analytics summaries, explanations). Transient error states and the existing `aiLog` stay.

### 2.4 Web (`SellerGrowthAndAiModules`, maintainer/maintainer lane)

Same two-phase flow in the Seller AI panel; until web migrates, it keeps working unchanged via the `confirmedOps`-absent path.

## 3. Alternatives considered

1. **Two independent AI calls (preview, then apply with the same message).** Rejected: the model is non-deterministic — the seller would confirm preview X and could receive apply Y. Dishonest by construction; exactly the slop class we are removing.
2. **Server-side pending-mutation store with a confirm token.** Most rigorous (no echo, TTL'd intent), but adds a table/session state + expiry sweep for a P2 UX; deferred to Phase B if abuse or drift shows up. The echo-back path keeps the server authoritative (it validates every op) without new state.
3. **Mobile-only confirmation from `appliedChanges` post-hoc (an "Undo" button).** Rejected: AST draft has publish/revet, but created discounts/products have no undo; and "show after it happened" is not confirmation.

## 4. Impact

- **Shared contract:** additive only (`proposedChanges` default `[]`, `confirmedOps` optional). No breaking change; existing callers unaffected. Zod schemas exported from `@easyshop/shared` keep web/mobile types in lockstep.
- **API:** seller-ai route restructure into pure builders + one echo branch. All other routes untouched. Tests: seller-ai.test.ts gains dry-run (no writes happen), echo-apply (exact ops applied, invalid op skipped with notice), and back-compat (no echo = today's behavior) cases.
- **Web:** zero required change (optional later parity in maintainer's lane).
- **Mobile:** the only required UI change, scoped to the Seller AI panel.

## 5. Migration plan

Single PR stack, each step leaving `main` green:
1. Shared schemas + API builders + tests (no client change yet — back-compat).
2. Mobile two-phase UI consuming `proposedChanges`/`confirmedOps`.
3. (Optional, maintainer lane) Web parity.

## 6. Rollback plan

Revert restores `applyMutations:true`-only behavior; clients that already shipped the two-phase UI degrade gracefully: a server without `confirmedOps` support ignores the field (Zod strips unknown keys) and applies model-derived ops — the pre-RFC status quo, never a broken UI. No data migration involved; nothing to un-migrate.

## 7. Security notes (maintainer review requested)

- `confirmedOps` are untrusted client input: they pass through the same validators as model-derived ops (AST: `parseAiAstOps` + `validateAndSanitizeAst`; discount: existing Zod schema; product: existing create schema). Auth: route already sits behind `requireAuth` + `assertStoreOwner`.
- Payload size: `confirmedOps` capped at 50 entries; each entry is a `z.record(z.string(), z.unknown())` whose inner payloads are schema-checked before use, not executed.
- No new secrets, no new endpoints, no RLS surface change.
