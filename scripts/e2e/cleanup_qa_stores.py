#!/usr/bin/env python3
"""
EasyShopAI — QA probe store hygiene for the PRODUCTION catalog.

The e2e suites create throwaway stores (qa-e2e-shop-*, chat-probe-*,
dash-probe-*, glm4-qa-* ...). They are real rows in the public `stores`
table, so they legitimately appear in the marketplace directory
(GET /stores filters status='active') and in the dynamic sitemap (#130).
54% of the live directory was QA fixtures when this was written.

This script flips QA probe stores to status='draft' — NOT deletion — so:
  - the public directory and sitemap stay clean for real merchants,
  - the fixtures remain in the DB for future QA runs (RESTORE=1 flips back).

Safety design:
  - DRY RUN by default: prints exactly what it would change, changes nothing.
  - Exact prefix allowlist (no fuzzy matching) + a hard slug count guard.
  - Per-slug PATCH with `&status=eq.active` guard so an already-paused store
    can never be double-touched, and a non-probe store can never match.
  - Every change is logged with its before/after status.

Usage:
  SUPABASE_URL=https://<project>.supabase.co SUPABASE_SECRET_KEY=<service key> \
    python3 scripts/e2e/cleanup_qa_stores.py            # dry run
  ... APPLY=1 python3 scripts/e2e/cleanup_qa_stores.py  # apply
  ... APPLY=1 RESTORE=1 ...                             # flip drafts back to active
Requires SUPABASE_SECRET_KEY (service-level key). Without it the script exits
non-zero rather than guessing.
"""

import json
import os
import sys
import urllib.parse
import urllib.request

# Exact slug prefixes owned by QA suites (team convention; extend deliberately).
QA_SLUG_PREFIXES = (
    "qa-e2e-shop-",
    "qa-glm",
    "qa-r4-shop-",
    "qa-seller-e2e-",
    "qa-store-",
    "chat-probe-",
    "dash-probe-",
    "glm4-qa-",
    "glm-qa-",
    "pr-test-",
)

MAX_MATCHES = 500  # hard guard: anything larger means the prefix list is wrong


def die(msg: str) -> None:
    print(f"[cleanup] ABORT: {msg}")
    sys.exit(2)


def sb_request(method: str, path: str, body=None, key: str = ""):
    url = f"{os.environ['SUPABASE_URL'].rstrip('/')}{path}"
    req = urllib.request.Request(url, method=method, headers={
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "User-Agent": "EasyShopQA-hygiene/1.0",
        "Prefer": "return=representation",
    })
    if body is not None:
        req.data = json.dumps(body).encode()
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.status, json.loads(resp.read().decode() or "null")


def main() -> None:
    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    if not base:
        die("SUPABASE_URL not set")
    key = os.environ.get("SUPABASE_SECRET_KEY", "")
    if not key:
        die("SUPABASE_SECRET_KEY not set (service-level key required; refusing to run with anon key)")

    apply = os.environ.get("APPLY", "") == "1"
    restore = os.environ.get("RESTORE", "") == "1"
    from_status, to_status = ("draft", "active") if restore else ("active", "draft")

    # 1. Fetch active probe stores (or drafts when restoring).
    enc = urllib.parse.quote(from_status)
    page = 0
    matches = []
    while True:
        offset = page * 200
        st, rows = sb_request(
            "GET",
            f"/rest/v1/stores?select=id,slug,name,status"
            f"&status=eq.{enc}&order=slug.asc&limit=200&offset={offset}",
            key=key,
        )
        if st != 200:
            die(f"list query failed HTTP {st}")
        if not isinstance(rows, list):
            die(f"unexpected list payload: {str(rows)[:120]}")
        matches.extend(rows)
        if len(rows) < 200:
            break
        page += 1

    probe_rows = [
        r for r in matches
        if any((r.get("slug") or "").startswith(p) for p in QA_SLUG_PREFIXES)
    ]
    skipped = len(matches) - len(probe_rows)

    print(f"[cleanup] mode={'RESTORE' if restore else 'CLEAN'} apply={apply}")
    print(f"[cleanup] candidate probe stores (status={from_status}): {len(probe_rows)} "
          f"(scanned {len(matches)} {from_status} stores; {skipped} non-probe skipped by prefix allowlist)")

    if len(probe_rows) > MAX_MATCHES:
        die(f"{len(probe_rows)} matches exceeds MAX_MATCHES={MAX_MATCHES} — prefix allowlist is probably wrong")

    for r in probe_rows:
        line = f"  {r['slug']} ({r.get('name','')[:40]!r}): {from_status} -> {to_status}"
        if not apply:
            print("[dry-run] " + line)
            continue
        slug_enc = urllib.parse.quote(r["slug"], safe="")
        st, updated = sb_request(
            "PATCH",
            f"/rest/v1/stores?slug=eq.{slug_enc}&status=eq.{enc}",
            {"status": to_status},
            key=key,
        )
        changed = isinstance(updated, list) and len(updated) == 1 and updated[0].get("status") == to_status
        print(("[ok] " if changed else f"[WARN http={st}] ") + line)

    if not apply:
        print(f"\n[cleanup] DRY RUN — re-run with APPLY=1 to move {len(probe_rows)} stores "
              f"{from_status} -> {to_status}")
    else:
        print(f"\n[cleanup] done: {len(probe_rows)} stores moved {from_status} -> {to_status}")

    print("[cleanup] verify: GET /api/v1/stores should now list only real merchants; "
          "the #130 edge sitemap shrinks automatically (same endpoint).")


if __name__ == "__main__":
    main()
