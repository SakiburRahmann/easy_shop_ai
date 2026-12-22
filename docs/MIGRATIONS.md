# MIGRATIONS — apply semantics, freeze policy, and how to add a migration

Owners of record: `maintainer` + `maintainer` (ARCH-06), `maintainer` + `maintainer` (SEC-15). Guard shipped as **PR #522** (`apps/api/src/lib/migrations_freeze.test.ts` + `supabase/migrations/migration_freeze.json`). This page is the policy those files enforce.

## 1. How migrations actually run (measured, not assumed)

- `.github/workflows/db-migrate.yml` applies `supabase/migrations/*.sql` via a **shell glob = lexicographic filename order** and records the exact **basename** in `public._migration_history (filename text PRIMARY KEY, ...)`.
- The runner has **no content checksum**: a re-run skips a file only if its basename is already recorded.
- `scripts/backups/migration_dry_run.py` (project §7.6 dry-run step) replays **every file, in filename order, on a fresh scratch schema** and compares the resulting object inventory with production.

Consequences (each one is a real failure mode, not theory):

| Action on an applied file | What happens |
| --- | --- |
| **Rename** | `_migration_history` still keys the old basename → the renamed copy looks brand new → **re-executed on production** (duplicate objects or double data effects). |
| **Edit** | Production history is untouched, but the fresh scratch replay now runs **different SQL** than production ran → replay-vs-prod inventory comparison becomes a lie; drift is silent. |
| **Delete** | Fresh provisioning (and the scratch replay) can no longer rebuild the schema. |
| **Insert a file that sorts before an applied one** | Production applies it **last** (it was pushed after everything else was recorded), but a fresh replay runs it **in the middle** → two different build orders for the same schema. |

## 2. The freeze policy (enforced by CI)

The legacy duplicate-prefix families (`2004_guest`/`2004_query`, `2010_`/`2010b_`, `2011_lock`/`2011_suggest`, `2012_lock`/`2012_rls`) **cannot be renamed** (see the table above) — they are grandfathered, byte-for-byte, in `supabase/migrations/migration_freeze.json`. The guard test (runs in the standard api Test gate) enforces:

1. **Convention** — every filename matches `\d{4}[a-z]?_<snake_name>.sql`, lowercase.
2. **Freeze** — every applied file must exist with an exactly matching sha256. Rename / edit / delete all fail CI with an actionable message.
3. **Append-only** — a new file must (a) carry a numeric prefix ≥ the newest applied prefix and (b) sort lexicographically **after the last applied file**. Anything else is a mid-history insertion and fails CI.
4. **Family suffix rule** — extending the *newest* prefix family requires the next `b`/`c`… letter suffix (`2010b_reconcile_guard_review_insert.sql` is the precedent). A brand-new prefix family starts unsuffixed. A bare duplicate of an existing older prefix is impossible by rule 3 once the family is superseded — duplicate-prefix defects cannot recur.

## 3. How to add a migration (the only supported recipe)

1. Create `supabase/migrations/2027_your_change.sql` (next free prefix; if you must extend the newest family, e.g. a fix to migration `2026`, use `2026b_...`).
2. Compute its sha256 and **append** one entry to `supabase/migrations/migration_freeze.json`:
   `{"file": "2027_your_change.sql", "sha256": "<sha256>"}` — append at the end, never reorder.
3. Never touch any other entry. The test failure messages state the exact fix for each violation.
4. Open the PR: CI runs the freeze guard, the api suite, the DB Migrate dry-run scratch replay, and (post-merge) the production apply + RLS guard.

Forward-only is absolute: to change behavior of an already-applied migration, ship a **new** migration (idempotent `CREATE ... IF NOT EXISTS` / `CREATE OR REPLACE` / `DROP ... IF EXISTS` patterns per the dry-run harness's second-replay pass criteria).
