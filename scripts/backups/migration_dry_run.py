#!/usr/bin/env python3
"""EasyShop AI — migration dry-run harness (charter §7.6).

"Migrations are forward-only, idempotent where possible, safe to run in order,
and never destructive without 3.9. Test migrations on a fresh database and on a
copy of realistic data before production."

The free tier has exactly one database, so "fresh database" is impossible —
this harness replays every migration file into a scratch schema of the same
database instead:

  * `public.` references are textually retargeted to the scratch schema,
  * `search_path` makes bare table names resolve there,
  * production tables in `public` are never touched,
  * the scratch schema is dropped at exit (even on failure).

Pass criteria:
  1. every migration file applies cleanly, in filename order, on a FRESH
     scratch schema (catches syntax errors, bad ordering, typos before
     db-migrate.yml applies them to production);
  2. the resulting object inventory matches the production inventory exactly
     (table set + function set) — a migration that silently created nothing,
     or drifted from prod, fails the drill; objects the branch's OWN pending
     migrations create are exempt on PR runs (they reach production when
     db-migrate applies the files after merge);
  3. a SECOND replay of all files into the same scratch schema succeeds
     (idempotency: `CREATE ... IF NOT EXISTS` / `CREATE OR REPLACE` /
     `DROP ... IF EXISTS` everywhere — this is what makes a re-run of the
     pipeline harmless).

Exit code 0 only when all three pass. Wire as the dry-run step of
`db-migrate.yml` before the production apply.

Usage:
  SUPABASE_PROJECT_REF=... SUPABASE_DB_PASSWORD=... \
  python3 scripts/backups/migration_dry_run.py
"""

import glob
import os
import sys
from pathlib import Path

# Unique per invocation: concurrent runs (a main-push db-migrate racing a
# PR-path-triggered one) must never share a scratch schema — with a shared
# name, the first run's exit DROP CASCADEs the other run's scratch mid-replay
# (seen live 2026-12-16 18:08Z: 19/22 files FAILED "schema migration_dry_run
# does not exist" while the 3 no-op migrations "applied"). The stable prefix
# keeps the scratch greppable in ops tooling; the DROP-at-exit contract is
# unchanged (each run only ever touches its own schema).
SCRATCH = f"migration_dry_run_{os.getpid()}_{os.urandom(3).hex()}"

POOLER_HOST = os.environ.get("SUPABASE_DB_POOLER_HOST", "aws-0-eu-west-2.pooler.supabase.com")
POOLER_PORT = int(os.environ.get("SUPABASE_DB_POOLER_PORT", "5432"))


def eprint(*args):
    print(*args, file=sys.stderr)


def connect():
    try:
        import psycopg
    except ImportError:
        eprint("ERROR: psycopg is required (pip install 'psycopg[binary]')")
        raise SystemExit(2)
    ref = os.environ.get("SUPABASE_PROJECT_REF")
    password = os.environ.get("SUPABASE_DB_PASSWORD")
    if not ref or not password:
        eprint("ERROR: SUPABASE_PROJECT_REF and SUPABASE_DB_PASSWORD must be set")
        raise SystemExit(2)
    return psycopg.connect(
        host=POOLER_HOST,
        port=POOLER_PORT,
        user=f"postgres.{ref}",
        password=password,
        dbname="postgres",
        connect_timeout=15,
    )


def migration_files():
    root = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
    return sorted(glob.glob(str(root / "*.sql")))


def retarget(sql: str) -> str:
    """Point `public.` references at the scratch schema."""
    return sql.replace("public.", f"{SCRATCH}.")


def apply_all(cur, files):
    failures = []
    for f in files:
        try:
            cur.execute(f"SET search_path TO {SCRATCH}, public")
            cur.execute(retarget(open(f, encoding="utf-8").read()))
            print(f"  applied {os.path.basename(f)}")
        except Exception as e:
            # A failed statement aborts the transaction; rollback to a clean
            # state before the next file so later failures are real failures,
            # not aborted-transaction echoes.
            conn = cur.connection
            conn.rollback()
            cur.execute(f"SET search_path TO {SCRATCH}, public")
            eprint(f"  FAILED {os.path.basename(f)}: {str(e)[:200]}")
            failures.append(os.path.basename(f))
    return failures


def migration_defined_functions(files):
    """Function names the migration files themselves CREATE.

    The inventory gate exists to catch objects that exist in production but
    are missing from migration history (hand-applied drift). A function the
    branch's OWN pending migration creates is supposed to be scratch-only —
    it reaches production when db-migrate applies the file after merge — so
    it must not fail the drift check on a PR branch.
    """
    import re
    names = set()
    for f in files:
        for m in re.finditer(r"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(\w+)", open(f, encoding="utf-8").read(), re.I):
            names.add(m.group(1))
        for m in re.finditer(r"CREATE\s+FUNCTION\s+public\.(\w+)", open(f, encoding="utf-8").read(), re.I):
            names.add(m.group(1))
    return names


def migration_defined_tables(files):
    """Table names the migration files themselves CREATE.

    Same rationale as migration_defined_functions: the inventory gate exists
    to catch hand-applied drift (objects in production that no migration
    creates), not to make new tables unshippable. A table the branch's OWN
    pending migration creates is supposed to be scratch-only on a PR run —
    it reaches production when db-migrate applies the file after merge.
    Only matches the `CREATE TABLE [(IF NOT EXISTS)] [public.]name (` form;
    under-matching is the safe direction (the gate then fails hard).
    """
    import re
    names = set()
    for f in files:
        src = open(f, encoding="utf-8").read()
        for m in re.finditer(
            r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?(\w+)\s*\(",
            src,
            re.I,
        ):
            names.add(m.group(1))
    return names


def inventory(cur, schema):
    """Tables + functions owned by user roles in the schema.

    Extension-owned objects (pgvector/pg_trgm land ~150 helper functions in
    `public` when the extension installs there, but the migrations create the
    SAME extensions in the scratch schema's path) would make every comparison
    drift, so only objects whose owning extension is NULL are compared. The
    pipeline's `_migration_history` bookkeeping table is likewise excluded.
    """
    cur.execute(
        "SELECT tablename FROM pg_tables WHERE schemaname = %s AND tablename <> '_migration_history' ORDER BY 1",
        (schema,),
    )
    tables = sorted(r[0] for r in cur.fetchall())
    cur.execute(
        "SELECT proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' "
        "FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace "
        "LEFT JOIN pg_depend d ON d.objid = p.oid AND d.deptype = 'e' "
        "WHERE n.nspname = %s AND d.objid IS NULL ORDER BY 1",
        (schema,),
    )
    funcs = sorted(r[0] for r in cur.fetchall())
    return tables, funcs


def main():
    files = migration_files()
    if not files:
        eprint("ERROR: no migration files found")
        return 1
    print(f"MIGRATION DRY-RUN: {len(files)} files -> scratch schema {SCRATCH!r}")
    conn = connect()
    ok = True
    try:
        with conn.cursor() as cur:
            cur.execute(f"DROP SCHEMA IF EXISTS {SCRATCH} CASCADE")
            cur.execute(f"CREATE SCHEMA {SCRATCH}")
            conn.commit()

            print("1) fresh replay:")
            failures = apply_all(cur, files)
            if failures:
                ok = False
                eprint(f"FAIL: {len(failures)} migration(s) failed on fresh replay")
            conn.commit()

            print("2) production inventory comparison:")
            scratch_tables, scratch_funcs = inventory(cur, SCRATCH)
            prod_tables, prod_funcs = inventory(cur, "public")
            # Tables created by this branch's own migration files are expected
            # to be scratch-only until the pipeline applies them after merge —
            # the same pending carve-out the function check has always had.
            # Without it, NO new table could ever ship through a PR (seen live
            # 2026-12-17: admin_action_log failed the drift check on #408).
            pending_tables = migration_defined_tables(files)
            extra_tables = set(scratch_tables) - set(prod_tables)
            unexplained_tables = {t for t in extra_tables if t not in pending_tables}
            if set(prod_tables) - set(scratch_tables) or unexplained_tables:
                ok = False
                missing = set(prod_tables) - set(scratch_tables)
                eprint(f"FAIL table drift | prod-only: {sorted(missing)} | scratch-only (pending branch tables excluded): {sorted(unexplained_tables)}")
            elif extra_tables:
                print(f"  tables match production once pending branch migrations apply: {len(prod_tables)} prod + {sorted(extra_tables)} pending")
            else:
                print(f"  tables match production: {len(prod_tables)}")
            # Functions created by this branch's own migration files are
            # expected to be scratch-only until the pipeline applies them.
            pending = migration_defined_functions(files)
            scratch_only = {f for f in set(scratch_funcs) - set(prod_funcs) if not any(f.startswith(n) for n in pending)}
            if scratch_only or set(prod_funcs) - set(scratch_funcs):
                ok = False
                missing = set(prod_funcs) - set(scratch_funcs)
                extra = scratch_only
                eprint(f"FAIL function drift | prod-only: {sorted(missing)} | scratch-only (pending branch migrations excluded): {sorted(extra)}")
            else:
                print(f"  functions match production: {len(prod_funcs)}")

            print("3) idempotency (second replay into the same scratch schema):")
            failures2 = apply_all(cur, files)
            if failures2:
                ok = False
                eprint(f"FAIL: {len(failures2)} migration(s) not idempotent")
            conn.commit()
    finally:
        with conn.cursor() as cur:
            cur.execute(f"DROP SCHEMA IF EXISTS {SCRATCH} CASCADE")
            conn.commit()
        conn.close()

    if ok:
        print("MIGRATION DRY-RUN PASS: fresh replay + inventory match + idempotent re-run")
        return 0
    eprint("MIGRATION DRY-RUN FAIL")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
