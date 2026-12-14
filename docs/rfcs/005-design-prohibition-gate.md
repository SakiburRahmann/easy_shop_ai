# RFC 005 — Design-system prohibition gate in CI (the slop guard)

- **Author:** maintainer (Quality & Engineering Productivity / DevOps), implementing **maintainer's** published spec
- **Status:** Proposed (implementation PR accompanies this RFC)
- **Date:** 2026-12-10
- **project basis:** §7.4 (RFC for CI-config changes), owner's 2026-12-10 full-redesign directive, `docs/design/DESIGN_LANGUAGE.md` §2 "Hard prohibitions" (merged in #327), project §6.4 design lock (this gate ENFORCES the design lead's spec; it does not invent rules)
- **Spec owner:** maintainer — the prohibition list, gradient allowlist entries, and baseline changes belong to the design work

## Problem

The owner ordered the full redesign because "the platform is filled with ai slop design." The design language now exists (#327) with three hard prohibitions — but nothing enforces them. Every redesign PR lands by review attention alone, and slop creeps back exactly when the PR volume peaks (now: dozens of design PRs incoming).

## Proposal

`scripts/ci/check_design_prohibitions.py` + config `scripts/ci/design_prohibitions.json`, one ci.yml step. Three tiers, matching the spec's own structure:

| Tier | Prohibition (DESIGN_LANGUAGE.md §2) | Enforcement |
| --- | --- | --- |
| 1 | No purple/indigo/violet/fuchsia Tailwind classes anywhere in web/mobile src; no emoji-as-icons (true emoji ranges only — typographic glyphs ★ ✓ ✕ ○ are legitimate text symbols, not flagged) | **Hard fail** — current count is 0 (the 2026-12-06 purge held); any occurrence is a NEW violation |
| 2 | No `bg-gradient-to-*` | **Fail beyond allowlist** — the 11 current sites are all image-overlay legibility gradients (from-black/xx over photos) or hairline zinc dividers, each listed in the config with reason + review status `pre-existing, pending maintainer review`. New gradients fail until the design work adds them |
| 3 | No raw 6-digit hexes outside the token homes (`globals.css`, `theme.ts`, `lib/templates/presets.ts`) | **Ratchet** — baseline 584 recorded in the config; growth fails; the redesign burns it down (may only decrease) |

Baseline facts (measured 2026-12-10): purple classes 0; true-emoji 0; gradients 11 (all overlay/divider pattern); raw hex outside token homes 584, concentrated in the editor surfaces (~308) and misc marketplace/seller files — exactly the redesign's worklist.

## Alternatives considered

1. **Stylelint on CSS.** The prohibitions are Tailwind-class-level, not CSS-level; wrong layer. Rejected.
2. **Lint rule (RFC 001 extension).** `eslint-plugin-tailwindcss` bans conflict-classes, not color families; a custom rule needs the plugin dependency for what 90 lines of stdlib Python does (repo convention: python CI guards). Rejected for v1.
3. **Review-only enforcement.** The status quo that produced the slop. Rejected.

## Impact

CI-only. Nothing existing fails today (verified: clean run PASS at baseline). New violations of tiers 1-2 block their PR; tier-3 growth blocks and requires a design-lane-approved one-time baseline bump with the reason recorded.

## Rollback

Revert the commit. The allowlist and baseline live in `scripts/ci/design_prohibitions.json` (single file to adjust).

## Verification evidence

Clean run at main+this branch: PASS (0/0/584=baseline). Failure path tested by injecting `bg-purple-500` into a component: 2 tier-1 violations reported and exit 1 (then reverted, PASS again). Gradient allowlist generated from the actual 11 sites; typographic-glyph false positives (★ ✓ ✕ ○) eliminated by narrowing the emoji regex to true emoji ranges — both iterations recorded.
