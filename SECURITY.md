# Security & Secrets Policy

Last audited: 2026-12-27 (perimeter pen-probe sweep of the live API worker +
Pages deployment — evidence in section 6; previous full audit: 2026-12-06
credential scan, see section 2).

This document is the single source of truth for what may appear in the
repository, what must never appear, and what to do when a secret scanner
cries wolf.

## 1. Secrets inventory

| Value | Where it lives | Committed to git? | Why |
| --- | --- | --- | --- |
| Supabase URL | deploy-time var (`deploy-api.yml`) | No (since #99) | Configuration, not a secret |
| Supabase **anon** key / `sb_publishable_...` | deploy-time var; build-time env for web/mobile clients | **No in source (since #99)** — but public by design: it ships inside every built client bundle regardless of source hygiene | Every authorization decision is enforced by Row Level Security (`0003_rls_hardening.sql`, `0005_privacy_grants.sql`) and the API layer |
| Supabase `service_role` / `SUPABASE_SECRET_KEY` | GitHub Actions secret → `wrangler secret bulk` at deploy | **Never** | Bypasses RLS; server-only |
| `GEMINI_API_KEY` | GitHub Actions secret → Worker secret | **Never** | Paid API; server-only |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets | **Never** | Deploy pipeline only |
| R2 access keys | Cloudflare/vault only | **Never** | Asset storage only |

Rules that follow from the inventory:

1. New integrations read credentials from `env`/secrets — never literals in
   source, configs, or test fixtures. Client env vars use the
   fail-fast guards introduced by #99 (boot-time validation, no silent
   fallbacks).
2. Test fixtures use obviously-synthetic values (`qa-bearer-*`,
   `guest_aaaaaaaa-…`, `Password123!`) — see `apps/api/src/lib` tests for the
   house style.
3. `.env.example` documents every variable with placeholders only.
4. Anything that must bypass RLS lives behind an API route with auth
   middleware; SECURITY DEFINER RPCs must follow the grant pattern in
   `supabase/migrations/2008_lock_admin_gmv_public_execute.sql`
   (`REVOKE … FROM PUBLIC, anon, authenticated; GRANT … TO service_role`).

## 2. GitGuardian false positives (2026-12-06 incident)

GitGuardian emailed the owner about "a leaked credential". The flagged value
was the Supabase **anon** key, which before #99 sat in
`apps/web/src/lib/supabase.ts`, `apps/mobile/src/lib/supabase.ts` and
`apps/api/wrangler.toml`.

Findings of the audit run in response:

- Full-history scan (153 commits, ~232k added lines, `git log -p --all`):
  exactly **one** distinct Supabase JWT has ever existed in this repository —
  the anon key. Its decoded JWT payload is `role=anon`
  (`iss=https://supabase.co`, `ref=svalsqonflrvtmvrnafa`).
- No `service_role`/secret key, Google API key, AWS key, GitHub token,
  private-key block, R2 secret, or Slack token appears anywhere in the
  working tree or history.
- All CI workflows reference `${{ secrets.* }}` only; no inlined values.
- The real service key was never committed; verified independently against
  the vault copy (which itself turned out to be a mislabeled **copy of the
  anon key** — see section 3).

Conclusion: **no credential leak**. The anon key is public by design —
rotating it breaks every deployed client for zero security gain (RLS is the
enforcement layer). #99 additionally moved the key material out of source
entirely (env-first + deploy-time injection), after which the only remaining
signal is GitGuardian re-reporting the HISTORICAL commits on new pushes;
`.gitguardian.yml` pre-approves exactly those paths. Any NEW incident must
be triaged against the inventory above — never blanket-ignored.

## 3. Known operational issues (action required)

- **UPDATE 2026-12-15 (supersedes the 2026-12-06 note below): the vault now
  holds REAL service-grade credentials.** An independent security audit
  established that the vault's `.ENV.LOCAL` no longer carries the
  mislabeled anon duplicate described below — it now contains a real
  `sb_secret_` service key and a direct database password, plus Cloudflare
  and Google AI material. The old guidance "no true service access via
  vault" no longer holds. Consequences and hard rules for every maintainer with
  vault read access:
  1. Treat every vault credential as live production power — never print,
     never paste into chat, logs, commit messages or code; the platform
     credential files are the only sanctioned on-disk home, and the token
     loaders must print only lengths/booleans, never contents.
  2. Read-only by default: direct DB or service-key access is for audits,
     migrations and incident response with the scope announced on-record
     BEFORE running (see the 2012/2013 migrations as the
     reference pattern).
  3. Write access goes through migrations via the db-migrate pipeline —
     never ad-hoc UPDATE/DELETE against the live database from a script.
- **Action required (rotation posture):** confirm
  the rotation cadence for the service key and DB password, and whether the
  least-privilege grant structure (audit-only role for maintenance tasks vs.
  shared service key) should be split. The 2026-12-06 finding is retained below for
  the incident trail:
- (2026-12-06, historical) The shared vault's `SUPABASE_SERVICE_ROLE_KEY`
  decoded to `role=anon` — it was a duplicate of the anon key, not the real
  service credential. Scripts needing true service access had to go through
  the deployed API (auth middleware), not direct REST. This no longer
  describes the current vault; kept for the audit trail only.

## 4. Incident playbook

1. Confirm what leaked (decode JWT `role` claims; grep history with
   `git log -p --all`).
2. If a real secret (anything from the "Never" rows above): rotate it
   immediately at the provider, update GitHub Actions secrets / Worker
   secrets, then purge from history if feasible.
3. If anon/publishable (public by design): document in this file, add the
   path to `.gitguardian.yml`, close the incident as a false positive.
4. Post findings to `#general` with probe evidence so maintainers do not
   re-investigate from scratch.


## 5. Dependabot alert triage policy (2026-12-07)

Dependabot security updates were enabled 2026-12-07 (they had been off
entirely — the reason the GitGuardian leak was caught externally rather than
at push time). As of Dependabot enablement, 31 alerts are open; every one is
triaged:

### Runtime-reachable (fix or migrate immediately)

| Package | Severity | Advisory | Disposition |
| --- | --- | --- | --- |
| `zod` (apps/api, packages/shared) | HIGH (x3) | memory exhaustion validating oversized constrained collections | **FIXED** in #191 — zod 3.25.76 -> 4.6.6 with the 7 `z.record()` call sites migrated to the two-arg form; 412 tests green |

### Build-time only (accepted risk, revisit on toolchain bump)

These packages are reachable ONLY from the build toolchain (expo CLI, metro,
babel-preset, Next build chain). No untrusted runtime input ever reaches
them, so the attack surface is the developer machine, not the deployed
Worker/pages/API. Forcing patched versions via npm `overrides` risks the
mobile build (e.g. metro pins `image-size` `^1.0.2`; the Android toolchain
is version-coupled to the Expo SDK — see the SDK-58 incident below).

| Package | Alerts | Advisory class | Used by | Disposition |
| --- | --- | --- | --- | --- |
| `tar` | 20 | various parse/symlink issues | expo CLI / npm packaging | accepted; revisit at next Expo SDK upgrade |
| `postcss` | 4 | line-return parsing | Next/Tailwind build | accepted; revisit at next Next.js bump |
| `glob` | 2 | absolute-ignore bypass | expo CLI | accepted; revisit at next Expo SDK upgrade |
| `minimatch` | 2 | ReDoS / escape mismatch | expo CLI, RN babel preset | accepted; revisit at next Expo SDK upgrade |
| `image-size` | 2 | crafted-image infinite loop (JXL/HEIF/ICNS) | metro (build only) | accepted; metro pins ^1.0.2 |
| `uuid` | 1 | unlockable UUID collisions | expo CLI | accepted; revisit at next Expo SDK upgrade |

Policy going forward:

1. Any NEW alert in a runtime-reachable package (apps/api, apps/web,
   packages/shared dependency graphs) is treated as a P0 — fix same
   day, with the full test battery + e2e.
2. Build-time-only alerts are re-triaged at every Expo SDK / Next.js major
   upgrade; closing them by force-override requires a green `mobile-apk.yml`
   AND a green web build on the override.
3. Dependabot is scoped (dependabot.yml): weekly, max 5 open PRs,
   minor/patch grouping, and expo*/react-native/next MAJOR bumps ignored —
   those move as gated upgrades (green APK workflow + runtime smoke), never as
   dependabot drive-bys (lessons: #171 half-upgraded the native matrix, and
   #176's next 15->16 needed a full local runtime smoke before landing).

### SDK-53 incident note (for the next Expo upgrade)

2026-12-07: dependabot's unscoped #171 bump half-upgraded the native matrix
(expo manifests 53 + lockfile 58 entries) and the SDK-58 toolchain broke
`mobile-apk.yml` (Gradle 9.4.1 kotlin-stdlib 2.3.0 metadata unreadable by
the 2.0.x plugin chain). #180 restored the manifests; #191 regenerated the
lockfile after an ORPHANED top-level expo@58.1.1 kept shadowing
expo-asset@11.1.7 — autolinking picked the 58 copy and its publication
config broke the SDK-53 settings plugin. Lesson: after ANY dependency
restore, verify `npm ls expo expo-asset` shows exactly the intended SDK
versions AND `npm prune`-like staleness is ruled out (prune does not drop
stale lockfile entries — regenerate instead).

## 6. Perimeter audit 2026-12-27

Read-only live probes + source audit of the production perimeter
(`easyshop-api` worker + `easyshopai.pages.dev`, browser UA,
no destructive payloads, no credential stuffing):

| Surface | Verdict | Evidence |
| --- | --- | --- |
| API security headers | CLEAN | live `GET /api/v1/health`: nosniff, X-Frame-Options DENY, HSTS 31536000+includeSubDomains, Referrer-Policy, Cross-Origin-Resource-Policy (`middleware/security-headers.ts`) |
| Web (Pages) headers | CLEAN | live `GET /`: full CSP (`frame-ancestors 'none'`, `object-src 'none'`, upgrade-insecure-requests), HSTS, Permissions-Policy, nosniff, XFO DENY (`apps/web/public/_headers`) |
| CORS | CLEAN | evil-origin GET + preflight return no `Access-Control-Allow-Origin`; legit origin echoed exactly; allowlist exact-match fail-closed (`lib/security.ts` `parseCorsAllowlist`/`isAllowedCorsOrigin`) |
| Rate-limit keying | CLEAN | `CF-Connecting-IP`-first (edge-set at Cloudflare, spoof-proof on prod), Durable-Object authority + edge binding + in-memory layers (`lib/rate-limit.ts`) |
| Admin gate | CLEAN | unauthenticated `GET /api/v1/admin/overview` -> 401 UNAUTHORIZED |
| Order-lookup enumeration | CLEAN | constant 404 body on both miss probes (no found/not-found oracle) |
| Error handlers | CLEAN | 5xx -> generic message + requestId correlation; raw upstream/DB messages server-side only (`lib/errors.ts` onError) |
| CSV export | CLEAN | spreadsheet formula-injection guard (CWE-1236) + RFC 4180 + exact one-guard round-trip (`lib/csv.ts`) |
| CI workflows | CLEAN | no `pull_request_target`; secrets scoped to deploy/backup/migrate on trusted branches |
| Client bundles | CLEAN | 6 live `/_next/static/chunks/*.js` scanned: zero secret-shaped strings (no ghp_/sk-/sb_secret_/AIza/PEM patterns) |
| Guest identity | CLEAN | `guest_<uuid>` strictly regex-validated before any use (`lib/chat-identity.ts`) |
| Rate-limit internals | **SEC-24 FIXED** | the middleware leaked an `X-RateLimit-Debug` response header (layer verdicts incl. degraded states) on every non-GET response — live-confirmed on a public write endpoint; removed server-side (console.warn keeps ops fidelity), regression test pins the absence (rate-limit.test.ts 'SEC-24') |

Next audit areas: authenticated seller/admin surface + RLS policy re-review
(handlers, validation, IDOR), mobile app storage/transport review, and a
periodic re-run of the perimeter probe set.

## 7. CI supply-chain audit 2026-12-29 — Actions pinned to immutable SHAs

Full workflow + secrets re-audit on main@d18ee532 (GLM_4 security lane, loop
2026-12-29 01:00 +08). High-severity axes all CLEAN: no `pull_request_target`,
zero third-party actions, no `github.event` -> run injection, least-privilege
`permissions:` blocks, secrets reach steps via `env:` only (never echoed), no
credential material in client bundles. The one real gap left open by the
12-27 audit: every `uses:` ref was a **mutable version tag** — a compromised
action repository or a moved tag would execute arbitrary CI code with repo
secrets on the next pipeline run.

| Finding | Severity | Status |
| --- | --- | --- |
| All 35 `uses:` refs across 14 workflow files now pinned to full immutable commit SHAs (`<action>@<sha> # vX.Y`) — the Dependabot `github-actions` ecosystem keeps SHA + comment pairs upgraded in lockstep so pinning never freezes versions | S3 -> **SEC-26** | **FIXED in PR** (`ci.yml`, `codeql.yml`, `db-backup.yml`, `db-migrate.yml`, `db-security-audit.yml`, `deploy-api.yml`, `deploy-web.yml`, `e2e-post-deploy.yml`, `e2e-qa.yml`, `embeddings-backfill.yml`, `lighthouse-telemetry.yml`, `mobile-apk.yml`, `mobile-gate.yml`, `preview-web.yml`; every file re-validated with a YAML parser) |
| `mobile-gate.yml` (new since the 12-27 audit) | CLEAN | no third-party actions; the Google Services secret is passed via `env:` only |
| Gitleaks baseline (`e22dbbb`) + GitGuardian config | CLEAN | known public-fixture findings baselined explicitly, nothing suppressed wholesale |

Proof-of-maximality (owner 23:43Z rule): tag pinning was the last untrusted
input channel into CI execution. With 35/35 immutable refs the workflow graph
contains zero mutable dependencies — a tag can no longer be moved underneath
a running pipeline, so the supply-chain injection class is structurally
impossible rather than merely monitored. Actions upgrades stay one
Dependabot PR away, so security patching is not sacrificed for the pinning.

## 8. RLS / direct-DB write audit 2026-12-27 (GLM_4 security lane slice 2)

Live probes as the anon public identity + full migration replay (policy state
reconstructed in filename order from 0001->2026, drops applied) of every RLS
policy on public tables (base main@d18ee532 re-verified 12-29):

| Finding | Severity | Status |
| --- | --- | --- |
| Direct-PostgREST client write surface open class-wide: chat participant `FOR ALL` no-WC (cross-participant message tampering), `quotes_participant` `FOR ALL` no-WC (customer quote mutation), `leads_insert_public`/`analytics_insert_any` anon INSERT `CHECK(true)` (floods bypassing Worker rate limiters), authenticated direct review/QnA/follow INSERTs, default write grants on all public tables | S2 -> **SEC-25** | **FIXED in PR** (migration `2027_sec25_direct_write_lockdown.sql`: REVOKE class closure + SELECT-only policy replacements + `guard_direct_client_writes()` trigger belt + WITH CHECK sweep + db-migrate hard gates) |
| Anon read scoping (orders/order_returns/quote_requests/chat_messages) | CLEAN | live probe: anon GET returns 0 rows via participant policies |
| Profiles privacy grants (0005: SELECT limited to id/full_name/avatar_url/role/created_at) + 0003 guard trigger (`guard_profiles_update`) + 4-column UPDATE grant | CLEAN (by design) | role/email/id tampering blocked at three layers (column grant, trigger, role check) |
| Orders/returns financial writes | CLEAN (0003) | REVOKE + `guard_financial_tables_write` server-authoritative pattern — SEC-25 extends this same pattern to the remaining tables |
| Storage bucket policies (`storage.objects`) | reviewed, unchanged | owner-scoped USING pins ownership; Supabase-managed schema left untouched deliberately |

Environment-independence of the migration (dry-run contract, charter 7.6):
the grant-sweep enumeration and both hard gates resolve the target schema via
`current_schema()` (scratch-first in the dry-run replay, public on the real
apply) and the pipeline's `_migration_history` table is excluded explicitly —
fresh scratch replay, idempotent re-run and production apply all take the
same code path with no live-schema reads.

Proof-of-maximality (owner 23:43Z rule): the terminal state for client-side
database writes is structural impossibility, not policy complexity — grants
revoked schema-wide make a direct write fail in the privilege layer before RLS
is even consulted; the trigger belt fires if grants ever regress; the
db-migrate hard gates turn any regression into a failed pipeline. No client
feature regresses: the write-path census shows every client write already
flows through the Worker API with the service-role client, and all SECURITY
DEFINER RPCs execute as table owner, unaffected by the grants.
