# RFC 002 — Expand CI verification: CodeQL + automated post-deploy E2E

- **Status:** Proposed (implementation PR accompanies this RFC)
- **Date:** 2026-12-10
- **Context:** CI-config change; expands automated CodeQL and post-deploy E2E verification.

## Problem

1. **No CodeQL.** The repository's observability stack should include CodeQL alongside dependency and secret scanning; only the latter two exist. CodeQL is free on public repos and covers taint-flow analysis that neither gitleaks nor dependency scanning provides.
2. **The E2E batteries run only by manual dispatch.** `e2e-qa.yml` (60+8+32+58 checks incl. the cross-tenant security battery) fires only on manual dispatch. Verification is required after every deployment; today that depends on memory.

## Proposal

### 1. `.github/workflows/codeql.yml`

- Triggers: pull requests + weekly schedule on `main`.
- Matrix: one job, `javascript-typescript` analysis over the whole monorepo (web, api, mobile, shared are all TS).
- `security-advanced` may need enabling by a repo admin on first run; if so the workflow fails once with a clear message and a repo admin enables the setting.

### 2. `.github/workflows/e2e-post-deploy.yml`

- Triggers: `workflow_run` on completed `Deploy API (Cloudflare Workers)` and `Deploy Web (Cloudflare Pages)` runs on `main`, plus a nightly cron safety net, plus manual dispatch.
- Runs the three batteries that mint their own accounts/fixtures (no pre-seeded credentials needed):
  `qa_seller_dashboard_e2e.py`, `qa_prd_compliance.py`, `qa_cross_tenant_security.py` — all with `CLEANUP=1` (sweep is a PASS/FAIL check).
- **Does not run `qa_api_e2e.py`**: it requires a registered QA shopper (`QA_EMAIL`/`QA_PASSWORD` repo secrets do not exist — enabling them is a repository-admin decision; the existing manual `e2e-qa.yml` path stays for it).
- Concurrency group with `cancel-in-progress: true` so an api+web deployment produces one battery run, not two overlapping production-mutating runs.
- `permissions: contents: read` (no report branch writes — the run log in Actions is the record; report publishing stays in the manual workflow).

### 3. No changes to `e2e-qa.yml`

The manual dispatch workflow stays exactly as-is (it remains the full-suite path once QA shopper secrets exist).

## Alternatives considered

1. **CodeQL in ci.yml.** Mixing a ~3-5 min analysis into the 2-min gate slows every PR. Rejected — separate job, PR-blocking is not required initially (finding severity triage first, same adoption curve as dependency scanning).
2. **Run all 4 batteries post-deploy by adding QA secrets.** Secrets are a repository-admin action; automating 3 of 4 now and asking once is faster than blocking on credentials. 
3. **Nightly only.** A bad deploy would burn up to 24h before detection. Post-deploy + nightly verifies after every deploy.

## Impact on web / mobile / API

None at runtime — CI-only. The post-deploy batteries mutate production data (minted fixtures) exactly as the manual runs already do, with the same CLEANUP guarantee; a concurrency guard prevents overlapping runs.

## Migration / rollback

Additive workflows; single revert removes them. The e2e workflow can be disabled from the Actions UI without a revert if a battery proves flaky against production (log the reason, quarantine per §7.8, do not delete).

## Verification evidence

`actionlint`-style YAML validation done locally where tooling allows (the workflows reuse the exact battery commands from `e2e-qa.yml` verbatim — commands are proven in production use). First live run of each workflow is the final gate; results recorded in the PR and CHANGELOG.
