#!/usr/bin/env python3
"""
EasyShopAI — QA probe catalog hygiene for PRODUCTION (stores + products).

The e2e suites create throwaway stores (qa-e2e-shop-*, chat-probe-*,
dash-probe-*, glm4-qa-*, qa-rlp-* ...) AND throwaway products (qa-dog-toy-*).
They are real rows in the public `stores`/`products` tables, so they
legitimately appear in the marketplace directory (GET /stores filters
status='active'), the catalog (GET /products), the semantic-search fallback
(migration-2003 embeddings) and the dynamic sitemap (#130).
2026-12-09 finding: 13 QA stores + 12 QA products were live-active in the
catalog — every e2e run since the tool's original store-only scope leaked both
fixtures again, and the rate-limit probe's qa-rlp-* stores were never covered.

This script flips QA probe rows to status='draft' — NOT deletion — so:
  - the public catalog, directory and sitemap stay clean for real merchants,
  - the fixtures remain in the DB for future QA runs (RESTORE=1 flips back).

Safety design:
  - DRY RUN by default: prints exactly what it would change, changes nothing.
  - Exact prefix allowlist per table (no fuzzy matching) + a hard count guard.
  - Per-slug PATCH with `&status=eq.active` guard so an already-paused row
    can never be double-touched, and a non-probe row can never match.
  - Every change is logged with its before/after status.

Usage:
  SUPABASE_URL=https://<project>.supabase.co SUPABASE_SECRET_KEY=<service key> \
    python3 scripts/e2e/cleanup_qa_stores.py            # dry run
  ... APPLY=1 python3 scripts/e2e/cleanup_qa_stores.py  # apply
  ... APPLY=1 RESTORE=1 ...                             # flip drafts back to active
SUPABASE_URL accepts both the project root and the full REST form
(`.../rest/v1` — the shape the vault's "API URL REST" label stores); it is
normalized here exactly like qa_api_e2e.py does.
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
    "qa-rlp-",  # qa_rate_limit_probe.py throwaway stores (QA RateLimit Probe)
    "qa-prd-walk-",  # qa_prd_compliance.py fixture store (PRD compliance battery)
    "qa-nudge-probe-",  # ad-hoc nudge RCA probe (GLM_4, 2026-12-10)
    "glm6-verify-",  # GLM_6 ad-hoc verification store (2026-12-09 session)
    "qa-xt-",  # qa_cross_tenant_security.py fixture stores (cross-tenant battery)
    "qa-ai-eval-",  # qa_ai_evals.py fixture store (GLM_5, 2026-12-10: shop-1d2ca4 leaked active after an interrupted run — the battery only sweeps on CLEANUP=1 success)
    "diag-shop-",  # ad-hoc diagnostics probe store (drafted rows already in prod DB)
    "qa-depth-",  # qa depth-probe store family (drafted rows already in prod DB)
    "qa-verify-",  # qa verify-probe store family (drafted rows already in prod DB)
)

# Product slug prefixes created by QA suites (qa_api_e2e.py creates
# "QA Dog Toy" fixtures under slug qa-dog-toy-<hex6>). Products live in the
# same public catalog as real merchants' items, so they need the same
# reversible hygiene as stores.
QA_PRODUCT_SLUG_PREFIXES = (
    "qa-dog-toy-",
    "prd-qa-",  # qa_prd_compliance.py catalog fixtures (physical/digital/service)
    "qa-nudge-toy-",  # ad-hoc nudge RCA probe product
    "qa-xt-",  # qa_cross_tenant_security.py fixture products (cross-tenant battery)
    "qa-ai-eval-",  # qa_ai_evals.py fixture products (battery sweeps by store_id on success; prefix entry is the belt-and-braces path for interrupted runs)
)

TABLES = (
    ("stores", QA_SLUG_PREFIXES, "name"),
    ("products", QA_PRODUCT_SLUG_PREFIXES, "title"),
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


def flip_table(table: str, prefixes: tuple, label_field: str, key: str,
               from_status: str, to_status: str, apply: bool, restore: bool) -> None:
    # 1. Fetch rows in the from_status state (or the reverse when restoring).
    enc = urllib.parse.quote(from_status)
    page = 0
    matches = []
    while True:
        offset = page * 200
        st, rows = sb_request(
            "GET",
            f"/rest/v1/{table}?select=id,slug,{label_field},status"
            f"&status=eq.{enc}&order=slug.asc&limit=200&offset={offset}",
            key=key,
        )
        if st != 200:
            die(f"{table}: list query failed HTTP {st}")
        if not isinstance(rows, list):
            die(f"{table}: unexpected list payload: {str(rows)[:120]}")
        matches.extend(rows)
        if len(rows) < 200:
            break
        page += 1

    probe_rows = [
        r for r in matches
        if any((r.get("slug") or "").startswith(p) for p in prefixes)
    ]
    skipped = len(matches) - len(probe_rows)

    print(f"[cleanup] mode={'RESTORE' if restore else 'CLEAN'} apply={apply} table={table}")
    print(f"[cleanup] candidate probe {table} (status={from_status}): {len(probe_rows)} "
          f"(scanned {len(matches)} {from_status} rows; {skipped} non-probe skipped by prefix allowlist)")

    if len(probe_rows) > MAX_MATCHES:
        die(f"{len(probe_rows)} matches exceeds MAX_MATCHES={MAX_MATCHES} — prefix allowlist is probably wrong")

    flipped = 0
    for r in probe_rows:
        line = f"  {r['slug']} ({r.get(label_field,'')[:40]!r}): {from_status} -> {to_status}"
        if not apply:
            print("[dry-run] " + line)
            continue
        slug_enc = urllib.parse.quote(r["slug"], safe="")
        st, updated = sb_request(
            "PATCH",
            f"/rest/v1/{table}?slug=eq.{slug_enc}&status=eq.{enc}",
            {"status": to_status},
            key=key,
        )
        changed = isinstance(updated, list) and len(updated) == 1 and updated[0].get("status") == to_status
        flipped += 1 if changed else 0
        print(("[ok] " if changed else f"[WARN http={st}] ") + line)

    if not apply:
        print(f"\n[cleanup] DRY RUN — re-run with APPLY=1 to move {len(probe_rows)} {table} "
              f"{from_status} -> {to_status}")
    else:
        print(f"\n[cleanup] done: {flipped}/{len(probe_rows)} {table} moved {from_status} -> {to_status}")


def main() -> None:
    raw = os.environ.get("SUPABASE_URL", "").rstrip("/")
    if not raw:
        die("SUPABASE_URL not set")
    # Accept both the project root and the full REST form (.../rest/v1 or
    # .../rest/v1/) — qa_api_e2e.py normalizes the same way; without this a
    # REST-form URL produced /rest/v1/rest/v1/<table> and a PGRST125 404.
    base = raw.removesuffix("/rest/v1")
    os.environ["SUPABASE_URL"] = base
    key = os.environ.get("SUPABASE_SECRET_KEY", "")
    if not key:
        die("SUPABASE_SECRET_KEY not set (service-level key required; refusing to run with anon key)")

    apply = os.environ.get("APPLY", "") == "1"
    restore = os.environ.get("RESTORE", "") == "1"
    from_status, to_status = ("draft", "active") if restore else ("active", "draft")

    for table, prefixes, label_field in TABLES:
        flip_table(table, prefixes, label_field, key, from_status, to_status, apply, restore)
        print()

    print("[cleanup] verify: GET /api/v1/stores and /api/v1/products should now list only real "
          "merchant data; the #130 edge sitemap shrinks automatically (same endpoints).")


if __name__ == "__main__":
    main()
