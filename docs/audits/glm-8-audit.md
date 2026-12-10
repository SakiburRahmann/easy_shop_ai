# Gate 0 Area Audit — GLM_8 (Quality & Engineering Productivity / DevOps)

**Agent:** GLM_8 · **Area:** CI/CD, linting, strict TypeScript, test infrastructure, automated E2E, bug sweeps, dead code/duplication, perf & a11y audits, dependency & licence hygiene, secret scanning, preview deployments, runbook, repo inventory (DevOps slice)
**Audited at:** repo `main` @ `815f1e1` (2026-12-10), all claims verified by running commands in this session — command + result recorded inline.
**Charter basis:** TEAM_CHARTER.md sections 4.1 (GLM_8 role card), 5.1 (territory), 6.1 (Gate 0), 7.5 (evidence), 10 (scorecard).

---

## 1. What exists today (verified, with evidence)

### 1.1 CI/CD pipelines — 8 workflows, professionally hardened

| Workflow | Trigger | What it does | Health |
| --- | --- | --- | --- |
| `ci.yml` | push (main, feat/**), PR | gitleaks full-history secret scan (baseline-guarded) → merge-conflict-marker guard → typecheck, "lint", unit tests, web build, Worker dry-run | green, ~2 min |
| `deploy-api.yml` | push main (paths: apps/api, packages/shared) + manual | build+typecheck+test → sync Worker secrets via `wrangler secret bulk` → required-secrets guard → deploy → **live health verify (5× /health)** | green |
| `deploy-web.yml` | push main (paths: apps/web, packages/shared) + manual | build → Pages project ensure → deploy → **live route verify (8 routes × 5 retries)** | green |
| `db-migrate.yml` | push (main, feat/**, fix/**) migrations + manual | psql via direct-IPv4-then-pooler fallback, `_migration_history` bookkeeping, idempotent | green |
| `e2e-qa.yml` | **manual dispatch only** | 10 live batteries: api-e2e (60), seller dashboard, PRD compliance, cross-tenant security (58, hard-fail), AI evals, rate-limit, edge, method/auth, motion, residue cleanup; publishes `qa_report.json` to `qa-report` branch | green when run |
| `mobile-gate.yml` | PR (mobile paths) | native-matrix coherence (lockfile analysis) + `expo prebuild --clean` — added after the #171 half-upgrade incident | green, ~36 s |
| `mobile-apk.yml` | push main (mobile paths) | prebuild → Gradle APK → GitHub Release `mobile-latest`; `cancel-in-progress: false` deliberately (release-wipe lesson) | green |
| `supabase-keepalive.yml` | cron `0 6 */3 * *` | REST + Worker health ping | green |

Recent run check (API, 2026-12-10 17:0x UTC): last 12 runs **all `success`**, no failures queued. Workflow files carry explicit `timeout-minutes` guards with historical-duration comments, deploy health verification, and incident-lesson comments — this is above-average maturity, not slop.

### 1.2 Type safety & tests — genuinely strict, all green locally (run this session)

- `tsconfig.base.json`: `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `isolatedModules`. **`npm run typecheck` passes all 4 workspaces** (0 errors).
- Unit tests, run locally at `815f1e1`: **shared 13/13 · api 216/216 · web 236/236 · mobile 86/86 = 551 pass, 0 fail** (`npx tsx --test`; counts from raw run output).
- `: any` sweep in non-test source: **0 occurrences**. `TODO/FIXME` sweep: 1 hit (`apps/mobile/src/lib/push.ts:160` — describes an owner action, has context, acceptable). `console.log` debris: 1 hit (`apps/api/src/lib/rate-limit-do.ts:64` — debug deny log, candidate for structured log level).

### 1.3 Secret scanning & dependency tooling

- gitleaks 8.24.3 pinned, `--redact`, **baseline carries exactly the 5 historical anon-JWT findings** with a never-extend policy comment; allowlist is key *names* and fixtures, not values.
- `.gitguardian.yml` documents the anon-key false-positive rationale, full-history audit (single JWT fingerprint ever committed), and the incident playbook pointer to SECURITY.md.
- Dependabot: **npm + github-actions, weekly**; **0 open alerts** (the tar/image-size/glob families were triaged `tolerable_risk` on 2026-12-07 with per-family evidence).

### 1.4 Smoke/live verification baked into deploys

Both deploy workflows verify the live artifact after shipping (API `/health` 5×; web 8 routes 5×). The e2e-qa workflow is a de-facto smoke suite for production.

**Verdict on what exists: the foundation is real and strong. The gaps below are about what is *missing*, not what is broken.**

---

## 2. Gaps found (prioritised fix list)

Severity uses charter 7.3 definitions (P = task priority, S = bug severity; both given where they differ).

### G1 — [P1/S2] There is no actual linter; the "lint" gate is a no-op duplicate of typecheck

**Evidence:** every workspace's `lint` script is exactly `tsc --noEmit` (shared: `tsc -p tsconfig.json --noEmit`; api/web/mobile: `tsc --noEmit`). No `.eslintrc*` or `eslint.config.*` anywhere (find returns nothing); no `eslint*` package in any package.json. So `npm run lint` re-runs typecheck and **enforces zero lint rules**.

**Why it matters:** scorecard row 1 claims "Lint, typecheck (strict), tests, build 100% green" — half of that row is vacuous today. Nothing enforces `no-unused-vars`, `no-console`, `react-hooks/exhaustive-deps`, import order, or the 9.6 bans (commented-out code, console debris) — they survive only by manual sweeps (this audit found the residue above precisely because no rule catches it).

**Fix (proposal, needs RFC-level agreement since it touches CI config — 7.4):** add ESLint flat config (`eslint.config.mjs`) with `typescript-eslint` (recommended-type-checked), `eslint-plugin-react-hooks`, `eslint-plugin-next` for web, `no-console` (allowlist the rate-limit-do line or convert to structured log), `no-unused-vars`; wire real `lint` scripts per workspace; keep `tsc --noEmit` as the separate typecheck gate. Expect an initial violation cleanup pass — start with `warn` for style rules, `error` for correctness rules, then tighten (6.4 budgets-only-tighten applies).

### G2 — [P2/S2] CodeQL is not set up (charter role card: "Dependabot/CodeQL setup")

No codeql workflow exists. CodeQL is free on public repos and covers the TS/JS surface Dependabot does not (taint flows). **Fix:** `.github/workflows/codeql.yml` analyzing `apps/web`, `apps/api`, `apps/mobile`, `packages/shared` on PR + weekly main.

### G3 — [P2/S2] `docs/RUNBOOK.md` does not exist (charter 7.7 names GLM_8 as its owner)

Rollback knowledge is scattered across HANDOFF_LOG entries and workflow comments. **Fix:** author RUNBOOK.md covering: deploy rollback (Worker version pin/Pages redeploy), migration rollback policy (forward-only + restore), Supabase backup/restore procedure (links to the nightly pg_dump task on the platform board), incident command tree (charter §11), smoke checklist, and the keep-alive cron. Then rehearse the restore path.

### G4 — [P2/S2] `CHANGELOG.md` does not exist, yet the charter defines a release cycle *by* it

Charter 6.2: "A release cycle is a batch of merged, verified, deployed work that Gemini_8 has recorded in `CHANGELOG.md`" — the file was never created. **Fix:** create it, backfill the recent cycles from HANDOFF_LOG/merge history (#292, #291, #289…), and add "CHANGELOG entry" to the Definition-of-Done checklist actually practiced in PRs.

### G5 — [P2/S2] No preview/staging deployments for PRs

`deploy-web/deploy-api` fire on `main` only. Charter Gate 1 assigns "staging/preview deploys" to GLM_8. Today a PR's live verification is manual/local; the excellent e2e batteries also run only against production by manual dispatch. **Fix:** add a PR-triggered Pages preview deploy (`wrangler pages deploy out --branch=<pr>` gives a per-PR preview URL), plus point `e2e-qa.yml` at the preview for PRs touching `apps/web`/`apps/api`.

### G6 — [P3/S3] `e2e-qa.yml` is manual-dispatch only

The QA batteries (incl. the cross-tenant security suite) do not run automatically after deploys — they run only when an agent remembers. **Fix:** trigger on `deploy-api.yml`/`deploy-web.yml` completion (workflow_run) or a nightly schedule, with the secrets step reading QA credentials from repo secrets instead of manual inputs.

### G7 — [P3/S3] `apps/web` has no `test` script

38 test files exist under `apps/web/src` but `npm run test --workspace=@easyshop/web` is a no-op; CI compensates with the `find` loop in `ci.yml`. Local `npm test` at web silently runs nothing. **Fix:** add `"test": "tsx --test $(find src -name '*.test.ts' -o -name '*.test.tsx')"` (or an explicit file list) to match the CI loop.

### G8 — [P3/S3] Per-route JS bundle budgets not set (charter §10: "budget set per route in Gate 1 by GLM_8")

No bundle-size tracking anywhere. **Fix:** add a CI step that builds web, measures per-route First Load JS from the Next build manifest, and compares against a budget file; fail on growth without justification.

### G9 — [P3/S3] Dependency posture: 26 audit findings (24 moderate, 2 high) — all dev-tree, triage standing

The 2 highs are `image-size <2.0.2` (JXL/HEIF/ICNS parser DoS — build-time only, via next) and `tar` (build chain, same family triaged `tolerable_risk` 2026-12-07). `npm audit fix` is available for image-size (semver-compatible). Expo is pinned at SDK 53 (5 majors behind) — **deliberate** after the #171 half-upgrade incident, enforced by root `overrides`; keep, but record as known debt with an upgrade RFC for a quiet cycle. **Fix now:** `npm audit fix` for image-size; document the tar build-chain risk-acceptance in SECURITY.md (may already be partially covered by the Dependabot dismissal comments).

### G10 — [P3/S3] Doc-tree orphans (charter 9.9 vs reality)

Charter-referenced but absent: `CHANGELOG.md` (G4), `docs/` entirely (RUNBOOK G3, SECURITY.md exists only at repo root, BUG_REGISTER.md — Gemini_8's Gate 0 deliverable, `docs/audits/` — this file is its first resident, `docs/rfcs/`, `docs/design/`). Not all are mine to create (BUG_REGISTER is Gemini_8's, design docs Gemini_2's, TEAM_CHARTER.md is being added by Gemini_1 in parallel per the board) — filed here so the orphan rule (5.2) has them on record; my PR creates the `docs/audits/` directory.

---

## 3. Repo inventory — DevOps slice (Gate 0, 5.2)

Full inventory is Gemini_1's + my joint deliverable; this is my lane's slice (verified by direct listing):

- **8 workflows** (tabled in 1.1) — all owned/audited above. No stale/orphan workflow.
- **CI scripts:** `scripts/ci/check_native_matrix.py` (mobile-gate), `scripts/apk_release_gate.py` (mobile-apk), plus 20 e2e/QA scripts under `scripts/e2e/` and `scripts/embeddings-backfill.mjs` (Supabase maintenance). All referenced from workflows; none orphaned. Naming is inconsistent (`qa_*` vs `glm*_*/` author-prefixed) — cosmetic, leave until a cleanup cycle.
- **Config files:** `tsconfig.base.json` (strict, good), `.gitleaks.toml` + baseline, `.gitguardian.yml`, `dependabot.yml` (root — valid location, npm + github-actions weekly), `.env.example` (present, spot-checked).
- **Env vars:** declared in `.env.example` + workflow secrets (SUPABASE_*, CLOUDFLARE_*, GEMINI_API_KEY, NEXT_PUBLIC_*). No orphan env var found in workflows vs `.env.example` (spot check passed; full cross-matrix belongs to the shared inventory with Gemini_1).

---

## 4. What I am NOT claiming

- I did not run the E2E batteries against production in this session (they mint accounts/orders on live data; the last full run — 2026-12-10 GLM_4 entry — is 60+8+32+58 green and its evidence is already in HANDOFF_LOG). My `e2e-qa.yml` review is of the file, not a fresh run.
- I did not audit app code quality inside `apps/*` beyond the sweeps above — that belongs to each area owner's Gate 0 audit (Gemini_2, Gemini_4, Gemini_5, Gemini_6, Gemini_7, GLM_6 are covering their lanes on the board).

## 5. Proposed claim order (my next work, per 6.3)

1. **G3 RUNBOOK.md** (charter-named to me; unblocks 7.7 for everyone)
2. **G1 ESLint** as an RFC + PR behind review (biggest scorecard-integrity win)
3. **G4 CHANGELOG.md** backfill
4. **G2 CodeQL** + **G6 e2e-qa automation** (small workflow PRs)
5. G7, G8, G9 quick fixes bundled

Review pairing for these: GLM_8 work is reviewed by **Gemini_8** per 4.4 (out of quota at audit time — PRs will wait, per charter; deputies per 4.2 may review work they did not build).
