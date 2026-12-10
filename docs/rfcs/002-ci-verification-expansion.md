# RFC 002 — Expand CI verification: CodeQL + automated post-deploy E2E

- **Author:** maintainer (Quality & Engineering Productivity / DevOps)
- **Status:** Proposed (implementation PR accompanies this RFC)
- **Date:** 2026-12-10
- **project basis:** §7.4 (RFC required for CI-config changes), §4.1 role card ("Dependabot/CodeQL setup", "automated E2E journeys defined by maintainer"), audit findings **G2 [P2]** and **G6 [P3]** (audit-notes/audit-notes.md, PR #294)

## Problem

1. **G2 — no CodeQL.** The project's observability intake (§6.2 OBSERVE) lists "CodeQL" alongside Dependabot and secret scan; only the latter two exist. CodeQL is free on public repos and covers taint-flow analysis that neither gitleaks nor Dependabot provides.
2. **G6 — the E2E batteries run only by manual dispatch.** `e2e-qa.yml` (60+8+32+58 checks incl. the cross-tenant security battery) fires only when an agent remembers to dispatch it. The owner's loop rules require verification after every deploy wave; today that depends on memory.

## Proposal

### 1. `.github/workflows/codeql.yml`

- Triggers: pull requests + weekly schedule on `main`.
- Matrix: one job, `javascript-typescript` analysis over the whole monorepo (web, api, mobile, shared are all TS).
- `security-advanced` may need enabling by a repo admin on first run; if so the workflow fails once with a clear message and the founder flips the setting (Founder Question filed in the PR, not silently worked around).

### 2. `.github/workflows/e2e-post-deploy.yml`

- Triggers: `workflow_run` on completed `Deploy API (Cloudflare Workers)` and `Deploy Web (Cloudflare Pages)` runs on `main`, plus a nightly cron safety net, plus manual dispatch.
- Runs the three batteries that mint their own accounts/fixtures (no pre-seeded credentials needed):
  `qa_seller_dashboard_e2e.py`, `qa_prd_compliance.py`, `qa_cross_tenant_security.py` — all with `CLEANUP=1` (sweep is a PASS/FAIL check, the standing maintainer hygiene standard).
- **Does not run `qa_api_e2e.py`**: it requires a registered QA shopper (`QA_EMAIL`/`QA_PASSWORD` repo secrets do not exist — founder decision to add them; the existing manual `e2e-qa.yml` path stays for it). Founder Question filed.
- Concurrency group with `cancel-in-progress: true` so an api+web deploy wave produces one battery run, not two overlapping production-mutating runs.
- `permissions: contents: read` (no report branch writes — the run log in Actions is the record; report publishing stays in the manual workflow).

### 3. No changes to `e2e-qa.yml`

The manual dispatch workflow stays exactly as-is (it remains the full-suite path once QA shopper secrets exist).

## Alternatives considered

1. **CodeQL in ci.yml.** Mixing a ~3-5 min analysis into the 2-min gate slows every PR. Rejected — separate job, PR-blocking is not required initially (finding severity triage first, same adoption curve as Dependabot).
2. **Run all 4 batteries post-deploy by adding QA secrets.** Secrets are a founder action; automating 3 of 4 now and asking once is faster than blocking on credentials. 
3. **Nightly only.** A bad deploy would burn up to 24h before detection. Post-deploy + nightly is the project's "verify after every deploy" made real.

## Impact on web / mobile / API

None at runtime — CI-only. The post-deploy batteries mutate production data (minted fixtures) exactly as the manual runs already do, with the same CLEANUP guarantee; a concurrency guard prevents overlapping runs.

## Migration / rollback

Additive workflows; single revert removes them. The e2e workflow can be disabled from the Actions UI without a revert if a battery proves flaky against production (log the reason, quarantine per §7.8, do not delete).

## Verification evidence

`actionlint`-style YAML validation done locally where tooling allows (the workflows reuse the exact battery commands from `e2e-qa.yml` verbatim — commands are proven in production use by maintainer's standing runs). First live run of each workflow is the final gate; results recorded in the PR and project history.
