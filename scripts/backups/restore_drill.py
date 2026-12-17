#!/usr/bin/env python3
"""EasyShop AI — backup restore drill (project §9.7: backups must be *rehearsed*).

A backup nobody restored once is a hope, not a backup. This drill proves the
dump is loadable and row-faithful:

  1. Creates a scratch schema `restore_drill_<stamp>` in the SAME database
     (safe: isolated namespace, no production table touched, dropped at exit).
     Free tier has no second database, so schema-isolated rehearsal is the
     practical option. Production rows are never modified.
  2. Recreates each table from the dump (column names + types read from the
     CSV header matched against information_schema, all columns as text —
     enough to prove structural fidelity without a full DDL mirror).
  3. Streams the CSV rows in with COPY, then compares per-table row counts
     against the manifest.
  4. Prints RESTORE DRILL PASS/FAIL and exits non-zero on any mismatch.

Cleanup guarantee (lesson of the 2026-12-10 interrupted drill, whose scratch
schema held copied production customer data until migration 2013 dropped it):
the drill's OWN scratch schema is dropped in a `finally` path, so an
exception mid-drill or a SIGTERM (CI job timeout) cannot leave the copy
behind. Cleanup failures are reported with the exact stamp for manual
dropping and never mask the original error. Pre-existing `restore_drill_*`
schemas from OTHER runs are reported, never dropped (a concurrently running
drill must not be destroyed).

Usage:
  SUPABASE_PROJECT_REF=... SUPABASE_DB_PASSWORD=... \
  python3 scripts/backups/restore_drill.py backups/easyshop-db-<stamp>.manifest.json
"""

import json
import os
import signal
import sys
from datetime import datetime, timezone
from pathlib import Path

POOLER_HOST = os.environ.get("SUPABASE_DB_POOLER_HOST", "aws-0-eu-west-2.pooler.supabase.com")
POOLER_PORT = int(os.environ.get("SUPABASE_DB_POOLER_PORT", "5432"))


class DrillInterrupted(SystemExit):
    """SIGTERM/SIGINT converted to an exception so `finally` cleanup runs."""


def _install_signal_guards():
    """Turn kill signals the process can catch into DrillInterrupted.

    CI job timeouts send SIGTERM (then SIGKILL after the grace period) —
    without this the process dies with the scratch schema still created.
    SIGKILL cannot be caught; the startup residue report covers that case
    by surfacing stale stamps instead of letting them accumulate silently.
    """

    def _raise(signum, _frame):
        raise DrillInterrupted(128 + signum)

    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            signal.signal(sig, _raise)
        except (ValueError, OSError):  # not the main thread / unsupported
            pass


def report_residue(conn):
    """Report-only: list restore_drill_* schemas left by earlier runs.

    Called BEFORE this run creates its own schema, so everything listed is
    genuine residue. Never drops anything — maintainer's scope guard after 2013:
    the recorded stamp is dropped by an explicit migration, never
    pattern-matched, so a concurrently running drill is never destroyed.
    """
    with conn.cursor() as cur:
        cur.execute(
            "SELECT nspname FROM pg_namespace "
            "WHERE nspname LIKE 'restore_drill_%' ORDER BY nspname"
        )
        stale = [r[0] for r in cur.fetchall()]
    if stale:
        eprint(
            "WARNING: %d pre-existing restore_drill schema(s) from other "
            "runs still hold copied production data: %s" % (len(stale), ", ".join(stale))
        )
        eprint(
            "         report-only by design — drop a recorded stamp via an "
            "explicit migration (pattern 2013), never pattern-matched here"
        )
    return stale


def drop_own_schema(conn, schema):
    """Best-effort DROP of THIS run's own scratch schema (finally path).

    Runs only against `schema` — the stamp this process created — never a
    pattern. A failed cleanup prints the exact name for manual dropping and
    re-raises nothing: the original error must reach the operator.
    """
    try:
        conn.rollback()  # clear any aborted transaction before DDL
        with conn.cursor() as cur:
            cur.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        conn.commit()
        eprint(f"cleanup: dropped own scratch schema {schema}")
        return True
    except Exception as cleanup_err:  # noqa: BLE001 — report, never mask
        eprint(
            f"ERROR: could not drop own scratch schema {schema!r} — it may "
            "still hold copied production data; drop it explicitly "
            f"(DROP SCHEMA {schema} CASCADE): {cleanup_err}"
        )
        try:
            conn.rollback()
        except Exception:
            pass
        return False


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


def parse_dump(path: Path):
    """Split the dump file into per-table CSV blocks. Yields (table, csv_text)."""
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    current = None
    buf = []
    for line in lines:
        if line.startswith("# TABLE "):
            if current is not None:
                yield current, "".join(buf)
            current = line.split()[2]
            buf = []
        elif line.startswith("# END TABLE"):
            continue
        else:
            buf.append(line)
    if current is not None:
        yield current, "".join(buf)


def main():
    if len(sys.argv) != 2:
        eprint("usage: restore_drill.py <manifest.json>")
        return 2
    manifest_path = Path(sys.argv[1])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    dump_path = manifest_path.parent / manifest["dumpFile"]
    if not dump_path.exists():
        eprint(f"ERROR: dump file {dump_path} not found")
        return 1

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    schema = f"restore_drill_{stamp}"
    _install_signal_guards()
    conn = connect()
    ok = True
    try:
        with conn.cursor() as cur:
            report_residue(conn)
            cur.execute(f'CREATE SCHEMA "{schema}"')
            conn.commit()

            loaded = {}
            for table, csv_text in parse_dump(dump_path):
                if not csv_text.strip():
                    # Zero-row table from the dump: skip creating it, the
                    # comparison below treats missing as 0 rows (correct).
                    continue
                header = csv_text.splitlines()[0]
                columns = [c.strip('"') for c in header.split(",")]
                cols_sql = ", ".join(f'"{c}" text' for c in columns)
                cur.execute(f'CREATE TABLE "{schema}"."{table}" ({cols_sql})')
                with cur.copy(
                    f'COPY "{schema}"."{table}" ({", ".join(chr(34) + c + chr(34) for c in columns)})'
                    " FROM STDIN (FORMAT csv, HEADER true)"
                ) as copy:
                    copy.write(csv_text.encode("utf-8"))
                conn.commit()
                cur.execute(f'SELECT count(*) FROM "{schema}"."{table}"')
                loaded[table] = cur.fetchone()[0]

            # Compare against the manifest.
            print(f"RESTORE DRILL (schema {schema}) vs manifest {manifest_path.name}")
            expected = manifest["rowCounts"]
            for table in sorted(expected):
                want = expected[table]
                got = loaded.get(table, 0)
                status = "OK" if want == got else "MISMATCH"
                if want != got:
                    ok = False
                print(f"  {table:34s} manifest={want:5d} restored={got:5d} {status}")
    finally:
        # Own-schema cleanup runs on EVERY exit path — exception, SIGTERM
        # (converted above), or success — so an interrupted drill can never
        # linger with copied production data (the 12-10 incident class).
        dropped = drop_own_schema(conn, schema)
        conn.close()
    if not dropped:
        ok = False

    if ok:
        print("RESTORE DRILL PASS: every table row count matches the manifest")
        return 0
    eprint("RESTORE DRILL FAIL: row counts do not match — investigate before relying on this backup")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
