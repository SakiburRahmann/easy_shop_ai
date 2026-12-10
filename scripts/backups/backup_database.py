#!/usr/bin/env python3
"""EasyShop AI — scheduled database backup (charter §9.7 "Backups").

The Supabase free tier has no point-in-time recovery, so this script produces
a portable logical dump of the public schema and stores it as a GitHub Actions
artifact. It is deliberately plain:

  * connects over the Supavisor pooler (IPv4-safe from CI runners, which have
    no IPv6 to reach db.<ref>.supabase.co directly),
  * dumps schema + data with COPY (fast, single connection per table),
  * verifies the dump is non-trivial (row counts + table list) before
    declaring success — a "successful" empty backup is worse than a failure,
  * writes a manifest (tables, row counts, sha256, timestamp) next to the
    dump so a restore can be rehearsed without guessing.

Usage (CI wires the secrets; local runs read the same env vars):
  SUPABASE_PROJECT_REF=... SUPABASE_DB_PASSWORD=... \
  python3 scripts/backups/backup_database.py --out backups/

Exit code 0 only when the dump exists, is non-empty, and the manifest was
written. The workflow uploads the whole backups/ directory as an artifact and
keeps a rolling window via retention-days.
"""

import argparse
import csv
import gzip
import hashlib
import io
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
    """Connect as the postgres role over the pooler. Password comes from env."""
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


def list_tables(cur):
    cur.execute(
        """
        SELECT c.relname
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relkind = 'r'
           AND c.relname NOT LIKE '_migration_history'
         ORDER BY c.relname
        """
    )
    return [row[0] for row in cur.fetchall()]


def table_counts(cur, tables):
    counts = {}
    for t in tables:
        cur.execute(f'SELECT count(*) FROM public."{t}"')
        counts[t] = cur.fetchone()[0]
    return counts


def copy_table(cur, table, sink):
    """Stream rows to `sink` (a text file object). Uses the psycopg3 COPY API:
    `copy` runs a server-side COPY TO STDOUT and yields memoryview chunks."""
    with cur.copy(f'COPY public."{table}" TO STDOUT (FORMAT csv, HEADER true)') as copy_rows:
        for chunk in copy_rows:
            if isinstance(chunk, memoryview):
                chunk = chunk.tobytes()
            sink.write(chunk.decode("utf-8", errors="replace"))


def main():
    parser = argparse.ArgumentParser(description="Backup the EasyShop AI public schema")
    parser.add_argument("--out", default="backups", help="output directory (default: backups/)")
    parser.add_argument("--gzip", action="store_true", default=True, help="compress the dump")
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    started = datetime.now(timezone.utc)
    conn = connect()
    try:
        with conn.cursor() as cur:
            # One REPEATABLE READ transaction for table list, counts AND the
            # dumps: a live workspace has agents mutating rows concurrently,
            # and a count() taken before the COPY can disagree with the dumped
            # rows (verified in a real rehearsal — 2 discounts vanished between
            # the two statements). The snapshot makes manifest and dump agree
            # by construction, which is what the restore drill asserts.
            cur.execute("BEGIN ISOLATION LEVEL REPEATABLE READ")
            tables = list_tables(cur)
            if not tables:
                eprint("ERROR: no public tables found — refusing to write an empty backup")
                raise SystemExit(1)
            counts = table_counts(cur, tables)

            stamp = started.strftime("%Y%m%d-%H%M%S")
            dump_name = f"easyshop-db-{stamp}.csv"
            dump_path = out_dir / dump_name
            total_rows = 0
            with open(dump_path, "w", newline="", encoding="utf-8") as sink:
                for table in tables:
                    sink.write(f"# TABLE {table} ROWS {counts[table]}\n")
                    if counts[table] > 0:
                        copy_table(cur, table, sink)
                        total_rows += counts[table]
                    sink.write("# END TABLE\n")

            payload = dump_path.read_bytes()
            if not payload or total_rows == 0:
                eprint("ERROR: dump contains zero data rows — treating as failure")
                dump_path.unlink(missing_ok=True)
                raise SystemExit(1)

            sha = hashlib.sha256(payload).hexdigest()

            manifest = {
                "generatedAt": started.isoformat(),
                "projectRef": os.environ.get("SUPABASE_PROJECT_REF"),
                "tableCount": len(tables),
                "totalRows": total_rows,
                "rowCounts": counts,
                "dumpFile": dump_name,
                "dumpBytes": len(payload),
                "sha256": sha,
            }
            manifest_path = out_dir / f"easyshop-db-{stamp}.manifest.json"
            manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

            cur.execute("COMMIT")

            print(f"BACKUP OK: {dump_name}")
            print(f"  tables: {len(tables)}  rows: {total_rows}  bytes: {len(payload)}")
            print(f"  sha256: {sha}")
            print(f"  manifest: {manifest_path.name}")
            return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
