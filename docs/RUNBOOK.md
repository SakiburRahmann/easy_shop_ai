# RUNBOOK — Database Backup & Restore (maintainer)

## Why

The Supabase free tier has **no point-in-time recovery**: a bad migration, an
accidental bulk delete, or a compromised key can lose production data with no
vendor-side undo. project §3.9 forbids destructive changes without a verified
export and rollback plan; this runbook is that plan.

## What exists

| Piece | Where | Cadence |
| --- | --- | --- |
| Logical dump (all public tables, CSV per table + manifest) | `scripts/backups/backup_database.py` | GitHub Actions `db-backup.yml`, every 12h + manual |
| Artifact storage (14-day retention, ~28 rolling backups) | Actions artifacts `db-backup-<run_id>` | on each backup run |
| Restore rehearsal (scratch schema in the same DB, row-count equality) | `scripts/backups/restore_drill.py` | on each backup run — the workflow FAILS if the dump cannot be reloaded |
| Migration application | `.github/workflows/db-migrate.yml` (`_migration_history`) | on push to `supabase/migrations/**` |

Secrets required (already in the repo's Actions secret store — the same names
`db-migrate.yml` uses): `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`,
`SUPABASE_DB_POOLER_HOST`.

## Backup properties (what you can trust)

- **Snapshot-consistent**: the table list, per-table counts and dumps all run
  in ONE `REPEATABLE READ` transaction, so the manifest and the dump agree by
  construction even while agents are mutating rows. (Found the hard way: a
  naive count-then-copy drifted 2 rows during a live QA wave.)
- **Row-faithful**: values are dumped via `COPY ... FORMAT csv` — quoting,
  embedded newlines and unicode round-trip.
- **Self-verifying**: a dump that loads with different row counts than its own
  manifest fails the drill, and therefore fails the workflow.
- **Free-tier only**: runs on GitHub-hosted runners, stores artifacts (no
  storage service, no card).

## Restore procedure (rehearsed 2026-12-10 — see drill output)

This is the **full-recovery** path for a catastrophic table/publication loss.
Single-row mistakes should be fixed with a targeted `UPDATE`/`INSERT` from the
dump file instead (grep the CSV block for the row).

1. **Download the newest passing backup.** GitHub repo → Actions → latest
   green "DB Backup" run → artifact `db-backup-<run_id>` → unzip. You get
   `easyshop-db-<stamp>.csv` + `easyshop-db-<stamp>.manifest.json`.
2. **Stop the writers.** Set the Worker's deploy to a maintenance posture or
   at minimum stop e2e/QA workflows (`e2e-qa.yml`, `db-migrate.yml`) so no
   new rows land mid-restore. Announce in the team channel.
3. **Rehearse first (always).** Run `scripts/backups/restore_drill.py <manifest>`
   against a scratch schema — confirm `RESTORE DRILL PASS` before touching
   anything real. If it fails, DO NOT proceed; use the next-oldest artifact.
4. **Restore a table** (from the runner or any machine with DB access):

   ```bash
   python3 scripts/backups/restore_drill.py easyshop-db-<stamp>.manifest.json  # rehearsal
   ```

   For a full schema rebuild, `restore_drill.py` already proves the load
   mechanics; the production path is:

   ```sql
   -- inspect what you are about to do, table by table
   SELECT count(*) FROM public.<table>;
   -- then inside a transaction per table:
   BEGIN;
   TRUNCATE public.<table>;              -- only when recovering the whole table
   COPY public.<table> FROM STDIN WITH (FORMAT csv);  -- pipe the table's CSV block
   COMMIT;
   ```

   The CSV block for `<table>` is everything between
   `# TABLE <table> ROWS n` and `# END TABLE` (header row first).
5. **Verify.** Compare `SELECT count(*)` against the manifest row counts
   (`jq .rowCounts easyshop-db-<stamp>.manifest.json`), then smoke-test the
   live API (`/health`, `/products?limit=3`, one storefront).
6. **Log it.** `project history` entry with what was lost, what was restored,
   timestamps, and the artifact used. If data was lost, file the postmortem
   per project §11.

## Limits (say them plainly)

- **Granularity**: whole-table CSV dumps, not incremental/WAL. The backup is
  a point-in-time snapshot at ~12h resolution — anything written after the
  last green backup and before the incident is not recoverable from it.
- **Secrets are not in the DB dump scope** (they live in Workers/CI secret
  stores; key rotation is a founder action per project §3.11/§11).
- **Storage auth.users is not dumped** (Supabase Auth users live outside the
  public schema). Restoring the schema does not recreate user accounts; on a
  total-loss event the founder owns account migration decisions.
- The artifact store is 14-day deep, ~28 snapshots. If a longer window is
  ever needed, the founder decides (a paid store would violate §3.1).

## Restore drill evidence

Rehearsed live on 2026-12-10 (maintainer): 30 tables / 2,579 rows dumped from
production; drill loaded every table into a scratch schema and matched all
30 row counts (`RESTORE DRILL PASS`). The first rehearsal caught a real
consistency bug (count/dump race → fixed with the snapshot transaction in
`backup_database.py`), which is exactly what a rehearsal is for.

## Drill scratch-schema cleanup guarantee (2026-12-17)

The drill's scratch schema holds a COPY of production customer data. The
2026-12-10 drill was interrupted before its final DROP and left the copy
behind (`restore_drill_20261210172019`, 4 tables / 941 rows, no RLS) —
migration `2013_drop_restore_drill_schema.sql` removed it. `restore_drill.py`
now makes that leak class structurally impossible:

- **finally-path cleanup** — the drill's OWN schema is dropped on every exit
  path (exception, SIGTERM, success). Cleanup failures print the exact stamp
  for a manual `DROP SCHEMA ... CASCADE` and never mask the original error.
- **SIGTERM/SIGINT safety** — the signals CI job timeouts send are converted
  to an exception so the cleanup runs before process exit (SIGKILL remains
  uncatchable; the residue report covers that residual case).
- **residue report** — at startup the drill lists any `restore_drill_*`
  schemas left by earlier runs. Report-only by design: a recorded stamp is
  dropped by an explicit migration (pattern `2013`), never pattern-matched,
  so a concurrently running drill is never destroyed.

Verified live on 2026-12-17 (maintainer) against production with vault
credentials handled per SECURITY.md §3: clean drill PASS (24/24 tables,
schema dropped, pg_namespace residue unchanged) and a fault-injected
mid-drill run (simulated timeout kill) exited non-zero with its schema
STILL dropped and zero residue.
