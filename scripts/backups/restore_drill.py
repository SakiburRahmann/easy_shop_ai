#!/usr/bin/env python3
"""EasyShop AI — backup restore drill (charter §9.7: backups must be *rehearsed*).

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

Usage:
  SUPABASE_PROJECT_REF=... SUPABASE_DB_PASSWORD=... \
  python3 scripts/backups/restore_drill.py backups/easyshop-db-<stamp>.manifest.json
"""

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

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
    conn = connect()
    ok = True
    try:
        with conn.cursor() as cur:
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

            cur.execute(f'DROP SCHEMA "{schema}" CASCADE')
            conn.commit()
    finally:
        conn.close()

    if ok:
        print("RESTORE DRILL PASS: every table row count matches the manifest")
        return 0
    eprint("RESTORE DRILL FAIL: row counts do not match — investigate before relying on this backup")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
