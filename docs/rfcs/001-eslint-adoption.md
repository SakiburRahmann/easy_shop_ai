# RFC 001 — Adopt a real ESLint gate across the monorepo

- **Author:** maintainer (Quality & Engineering Productivity / DevOps)
- **Status:** Proposed (implementation PR accompanies this RFC)
- **Date:** 2026-12-10
- **project basis:** §7.4 (RFCs for shared changes — this touches CI/lint config), §5.1 (lint config is maintainer territory), §6.4 (regression protection / budgets only tighten), §9.6 (no console.log debris, no commented-out code)
- **Audit source:** baseline audit finding **G1 [P1]** — `audit-notes/audit-notes.md` (PR #294)

## Problem

Every workspace's `lint` script is literally `tsc --noEmit` — a duplicate of `typecheck`:

```
packages/shared: "lint": "tsc -p tsconfig.json --noEmit"
apps/api:       "lint": "tsc -p tsconfig.json --noEmit"
apps/web:       "lint": "tsc --noEmit"
apps/mobile:    "lint": "tsc --noEmit"
```

There is no ESLint config or dependency anywhere in the repo. Consequences:

1. **The scorecard row "Lint, typecheck (strict), tests, build — 100% green" (§10) is half-vacuous.** CI runs `npm run lint` (ci.yml → all workspaces), which currently re-runs typecheck and enforces zero lint rules.
2. **Whole bug classes are unenforced:** unused variables/imports, `react-hooks/exhaustive-deps` (stale closures in effects — a real correctness bug class in a React/React Native app), `no-fallthrough`/`no-throw-literal` style correctness rules, `no-console` debris (§9.6 bans it; my audit found residue by grep only), duplicate imports, unreachable code.
3. **The §9.6 standards are aspirational**, surviving only through manual sweeps. Every baseline audit that found hygiene residue proved the missing gate.

## Proposal

Adopt ESLint (flat config, v9) as the real `lint` gate:

### 1. Dependencies (per §7.6 dependency justification — versions as installed and verified)

| Package | Licence | Why |
| --- | --- | --- |
| `eslint` ^10.16.0 | MIT | the linter itself (v10 current at adoption time) |
| `@eslint/js` ^10.0.1 | MIT | base JS recommended set |
| `typescript-eslint` ^8.75.0 | MIT (BSD-2 tools) | TS-aware rules; the project is 100 % TypeScript |
| `eslint-plugin-react-hooks` ^7.1.1 | MIT | hooks-deps correctness rules |

All free, MIT, actively maintained; developer/CI-time only (nothing ships to the Worker/Pages/APK bundles). This is the standard toolchain every comparable monorepo uses; the alternative (hand-rolled grep scripts) is exactly the status quo that produced the gap.

### 2. Root flat config `eslint.config.mjs`

- **Base (all workspaces):** `@eslint/js` recommended + `typescript-eslint` recommended (non-type-aware in phase 1 — see Rollout).
- **Correctness rules set to `error`** (these block merge): `no-fallthrough`, `no-unreachable`, `no-dupe-keys`, `no-self-assign`, `no-constant-binary-expression`, `no-async-promise-executor`, `no-prototype-builtins`, `prefer-const`, `eqeqeq` (smart), `@typescript-eslint/no-unused-vars` (args/vars/caught ignore `^_`), plus the tseslint recommended correctness set.
- **`no-console` calibrated during rollout (implementation finding):** `["error", { allow: ["warn", "error"] }]`. Every pre-existing console call site in the repo (11 audited one by one) is `console.warn`/`console.error` with a structured `[PREFIX] context` shape — that is the Workers/RN operational logging channel, exactly what §9.6 asks for. `console.log` stays an error: that is the debris class. One deliberate `console.log` (rate-limit-do debug line) was allowlisted in the config with a conversion note; converted to a structured `[rate-limit-do]` + JSON payload `console.warn` record and the file-specific override removed (board item CI-2, 2026-12-18 — the deny record has a regression test).
- **Per-workspace additions:** `eslint-plugin-react-hooks` (rules-of-hooks = error, exhaustive-deps = error) for `apps/web` and `apps/mobile`.
- **Scoped relaxations (explicit, documented in the config):** test files relax `no-console`; `scripts/**` relax `no-console` (stdout is the CLI interface); Expo config plugins (`apps/mobile/babel.config.js`, `apps/mobile/plugins/**`) run as CommonJS with node globals and `no-require-imports` off (the documented Expo idiom); non-source file types (toml/json/md/sql/yaml) are ignored — the flat-config matcher would otherwise feed `wrangler.toml` to the TS parser.
- **Python is out of scope** (`scripts/e2e/**.py` are the QA batteries with their own conventions).

### 2.1 What the first run surfaced (measured, not estimated)

The first real run reported **118 findings**. Triage:

| Class | Count | Disposition |
| --- | --- | --- |
| Stale `eslint-disable @next/next/no-img-element` directives (plugin removed from the repo long ago) | 34 | removed; rationale text preserved where present |
| `@typescript-eslint/no-explicit-any` | 45 | **warn** in phase 1 (see Rollout); one site is inside a file locked by the open incident fix |
| `no-console` | 11 | rule calibrated (see §2); all sites were warn/error structured logs |
| `@typescript-eslint/no-unused-vars` | 15 | fixed (unused imports removed; unused args → `_` prefix; optional catch binding) |
| `prefer-const` | 9 | fixed (auto-fix + manual) |
| `no-useless-assignment` | 5 | fixed (dead initializers removed; every path assigns or throws — typecheck-verified) |
| `react-hooks/exhaustive-deps` | 4 | fixed canonically (stable-field deps destructured; interval-poll effect keyed on the stable conversation id; stable `persistChat` added) or documented exception (custom hook forwarding the caller's deps array — the linter cannot statically verify forwarded arrays) |
| `no-empty` | 3 | fixed (deliberate best-effort catches now carry an intent comment) |
| `@typescript-eslint/no-require-imports` | 1 | the lazy `require('expo-haptics')` keeps its disable directive, retargeted to the current rule name (the old directive named the v8 rule `no-var-requires`) |
| Parsing/`None` | 2 | the config-typo class of errors fixed above |

Two honesty corrections to the baseline audit (audit-notes.md): the audit's grep found "0 `: any`" — that was too narrow a pattern (`as any`, catch-bound `any` etc. were missed); the real legacy count is 45. And the audit under-counted lint debt by not measuring stale directives. Both are recorded here so the record is straight.

### 3. Real `lint` scripts

```
packages/shared: "lint": "eslint ."
apps/api:       "lint": "eslint ."
apps/web:       "lint": "eslint ."
apps/mobile:    "lint": "eslint ."
```

(`typecheck` stays `tsc --noEmit` — the two gates are now genuinely different, as the scorecard row always claimed.)

### 4. CI: no workflow change required

`ci.yml` already runs `npm run lint` per workspace; with real scripts it becomes a real gate. `deploy-api.yml` runs typecheck (unchanged). This is why the fix needs no CI YAML edit — and why the gap was invisible for so long: CI was "green" because the gate was a no-op.

## Alternatives considered

1. **Do nothing / manual sweeps.** Status quo; already proven leaky (residue found by grep in the baseline audit). Rejected.
2. **`recommendedTypeChecked` (type-aware rules) from day one.** Higher value but slow (~2-4× typecheck cost per run) and would surface a large initial violation set, blocking all merges during cleanup. Rejected for phase 1; **adopted for phase 3** below.
3. **Biome / oxlint.** Faster, but younger ecosystem, partial rule parity, and the team already carries the TypeScript toolchain typescript-eslint integrates with. Revisit if CI minutes become the bottleneck (they are not: verify job ~2 min).
4. **Keep `lint` = tsc and rename the scorecard row.** Dishonest to the project's intent; §9.6 names linting standards explicitly. Rejected.

## Impact on web / mobile / API

- No runtime code changes expected **except** fixing whatever real violations the first run surfaces (the implementation PR includes those fixes; if a fix is non-trivial it becomes a warn + follow-up card instead of a block).
- Web/mobile bundles: zero impact (dev dependency only).
- CI: `npm run lint` becomes meaningful; expected duration delta under ~30 s per workspace on cold runners (measured during implementation; recorded in the PR).

## Migration / rollout (budgets only tighten, §6.4)

- **Phase 1 (this PR):** non-type-aware recommended set; correctness rules error; `@typescript-eslint/no-explicit-any` is **warn** with 45 legacy occurrences visible in every CI run — new `any`s are additionally caught in review (scorecard: "zero NEW any"). CI stays green (exit 0; warnings do not fail).
- **Phase 2:** tighten `no-explicit-any` to error as areas reach zero (per-area project plan cards; one site sits in a file currently locked by the open incident fix). Then add a `--max-warnings` ratchet (never increases) to the lint script so the warning count only goes down.
- **Phase 3:** move to `recommendedTypeChecked` with project-service parser config (per-workspace tsconfigs) after measuring CI cost; RFC addendum before flipping.

## Rollback

Single revert commit of the implementation PR restores the previous no-op lint scripts; no schema, contract, or runtime surface is touched. The rule fixes ride along in the same revert (they are behavior-preserving — 551/551 unit tests and strict typecheck verified — but reverting the config alone would leave them harmless).

## Verification evidence

Measured in the implementation PR at this branch: per-workspace `npx eslint .` → **0 errors, 45 warnings** (api 20, web 6, mobile 19); root `npm run lint` exit 0. `npm run typecheck` exit 0 on all workspaces after the code fixes. Full unit-test suite re-run after the fixes: **shared 13/13, api 216/216, web 236/236, mobile 86/86 (551 pass, 0 fail)**. CI run on the branch is the final gate.
