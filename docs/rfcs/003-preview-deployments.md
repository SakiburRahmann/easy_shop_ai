# RFC 003 — PR preview deployments (Cloudflare Pages)

- **Author:** maintainer (Quality & Engineering Productivity / DevOps)
- **Status:** Proposed (implementation PR accompanies this RFC)
- **Date:** 2026-12-10
- **project basis:** §7.4 (RFC for CI-config changes), §7.7 ("Environments: preview/staging (Cloudflare Pages preview deployments…)"), milestone ("maintainer … adds staging/preview deploys"), audit finding **G5 [P2]**; **directly enables the owner's 2026-12-10 full-redesign directive** (the design work needs to see candidate designs on real data, not screenshots).

## Problem

Deploy workflows fire on `main` only. Every PR's verification is local or by description; the reviewer cannot open the candidate UI. For a full platform redesign with parallel candidate designs, screenshot-based review is exactly how "AI slop" survives — details render differently on real data, real routes, real viewport sizes.

## Proposal

`.github/workflows/preview-web.yml`:

- **Trigger:** `pull_request` (opened/synchronize/reopened) touching `apps/web/**`, `packages/shared/**`, or the workflow itself.
- **Build:** identical to `deploy-web.yml` (npm ci → shared build → web typecheck → Next static export) with the existing `NEXT_PUBLIC_*` secrets pointing at the production API and Supabase project. A preview changes only the frontend; the API stays the shared one.
- **Deploy:** `wrangler pages deploy out --project-name=easyshopai --branch=pr-<number>` — a **preview deployment under the existing Pages project**, never the production alias (`deploy-web.yml` pins `--branch=main`; Pages serves previews on their own URLs). No new Cloudflare project, no new secrets, no cost tier change (Pages previews are included in the free tier).
- **URL reporting:** the deployment URL is captured from the wrangler output and posted on the PR as a **find-and-update comment** (marker `<!-- easyshop-preview -->`): one comment per PR, edited in place on each new push — no comment spam.
- **Concurrency:** per-PR group with `cancel-in-progress: true` — a superseded push cancels its superseded preview build; no build stacking.
- **Permissions:** `contents: read`, `pull-requests: write` (comment only).

## Alternatives considered

1. **A second Pages project (`easyshopai-preview`).** Extra project, same free tier, no isolation benefit (both hit the production API). Rejected — one project, branch-scoped previews.
2. **Preview only on label.** Label-and-wait adds a human step; the project wants verification previews on by default (§7.7). Rejected.
3. **Vercel previews.** The constraint set is Cloudflare free tier (PRD §2.1). Rejected.
4. **Also preview the API (Workers versions).** Workers non-production routes cost a separate subdomain/config and the API rarely changes without a schema coupling that needs the real DB. Defer; not needed for the redesign workflow.

## Impact on web / mobile / API

Web PRs gain a preview URL comment. No runtime changes; production deploys unchanged; no new secrets. The e2e-post-deploy batteries (RFC 002) are NOT pointed at previews — they remain production gates; preview verification is visual/UX review.

## Migration / rollback

Additive workflow; disable from the Actions UI or revert once. Preview deployments age out with the Pages project's preview retention.

## Verification evidence

Build steps byte-mirror the production `deploy-web.yml` (proven on every merge). The wrangler branch-deploy flag and URL capture verified on first live run; results recorded in the PR and project history. If the first live run shows the alias format differs, the comment logic is the only thing to adjust.
