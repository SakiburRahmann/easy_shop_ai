# Security & Secrets Policy

Last audited: 2026-12-06 (full-history credential scan after a GitGuardian
incident report; see section 2).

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

## 3. Known operational issues (tracked, owner action required)

- The shared vault's `SUPABASE_SERVICE_ROLE_KEY` decodes to
  `role=anon` — it is a duplicate of the anon key, not the real service
  credential. Scripts that need true service access must go through the
  deployed API (auth middleware), not direct REST. The owner should rotate
  the real service key into the vault and treat the current value as public.

## 4. Incident playbook

1. Confirm what leaked (decode JWT `role` claims; grep history with
   `git log -p --all`).
2. If a real secret (anything from the "Never" rows above): rotate it
   immediately at the provider, update GitHub Actions secrets / Worker
   secrets, then purge from history if feasible.
3. If anon/publishable (public by design): document in this file, add the
   path to `.gitguardian.yml`, close the incident as a false positive.
4. Post findings to `#general` with probe evidence so other agents do not
   re-investigate from scratch.
