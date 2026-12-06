#!/usr/bin/env python3
"""QA-residue hygiene tool (reversible, dry-run default).

Hides probe-content rows that the QA suites left published on the SEEDED
flagship product/store. 2026-12-06 finding (now fixed, but the tool stays for
re-runs after any future probe wave):

- product_reviews: identical "QA" / "Automated QA review body" 5-star rows —
  6 of 7 reviews on the flagship PDP were probe rows, faking its "5.0 (7
  ratings)" aggregate.
- store_reviews: identical "Nice" / "Automated QA store review body" rows on
  the seeded SonicLabs Audio storefront (6 of 7).
- product_qna: 25x identical unanswered "Is this available in blue?" rows
  (qa_api_e2e.py posted the same literal on every run). The oldest duplicate
  and the genuine questions are kept.

Mechanics: flips status -> 'hidden'. PDP/storefront render only
'published'; the 0003_rls_hardening guard trigger permits service-role
moderation flips; flips are fully reversible (backup JSON written next to
this script before anything is touched).

Usage (env or secrets.env: SUPABASE_URL, SUPABASE_SECRET_KEY):
  python3 scripts/e2e/qa_residue_cleanup.py                   # dry run
  python3 scripts/e2e/qa_residue_cleanup.py --apply           # flip qna dupes
  python3 scripts/e2e/qa_residue_cleanup.py --apply --include-reviews
"""
import json, os, sys, urllib.request, urllib.error
from collections import Counter

def _load_env():
    loaded = dict(os.environ)
    candidates = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "secrets.env"),
                  os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "secrets.env"))]
    for c in candidates:
        if os.path.exists(c):
            for line in open(c):
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    loaded.setdefault(k.strip(), v.strip())
    return loaded

ENV = _load_env()
SB_URL = (ENV.get("SUPABASE_URL") or ENV.get("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/").removesuffix("/rest/v1")
SB_KEY = ENV.get("SUPABASE_SECRET_KEY") or ENV.get("SUPABASE_SERVICE_ROLE_KEY") or ""
if not SB_URL or not SB_KEY:
    print("ERROR: set SUPABASE_URL + SUPABASE_SECRET_KEY (service role) in env or secrets.env")
    sys.exit(2)

def sb(method, path, payload=None):
    r = urllib.request.Request(f"{SB_URL}/rest/v1/{path}", method=method,
                               data=json.dumps(payload).encode() if payload else None)
    r.add_header("apikey", SB_KEY)
    r.add_header("Authorization", f"Bearer {SB_KEY}")
    r.add_header("Content-Type", "application/json")
    r.add_header("Prefer", "return=representation")
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode() or "[]")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]

APPLY = "--apply" in sys.argv
INCLUDE_REVIEWS = "--include-reviews" in sys.argv
BACKUP_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "qa_residue_backup.json")

# The QA e2e suite targets the first active product = the seeded flagship.
# Probe rows are identified by the exact literals used by qa_api_e2e.py runs
# before the run-unique-marker fix, plus duplicate-text detection for Q&A.
QA_PRODUCT_REVIEW_MARKERS = ("Automated QA review body for testing.",)
QA_STORE_REVIEW_MARKERS = ("Automated QA store review body.",)

plan = []  # list of (table, label, rows_to_hide)

# --- 1. product_qna duplicates (any active product) ---
_, prods = sb("GET", "products?status=eq.active&select=id,title")
if not isinstance(prods, list):
    print(f"ERROR reading products: {prods}")
    sys.exit(2)
for p in prods:
    _, rows = sb("GET", f"product_qna?product_id=eq.{p['id']}&select=id,question,answer,answered_by,status,user_id,created_at")
    if not isinstance(rows, list):
        continue
    by_text = Counter((r["question"] or "").strip() for r in rows)
    dup_texts = {t for t, c in by_text.items() if c > 1}
    if not dup_texts:
        continue
    seen = set()
    hide = []
    for r in sorted(rows, key=lambda x: x["created_at"]):
        t = (r["question"] or "").strip()
        if t in dup_texts and not r.get("answer") and not r.get("answered_by") and r["status"] == "published":
            if t in seen:
                hide.append(r)
            else:
                seen.add(t)
    if hide:
        plan.append(("product_qna", p["title"], hide))

if INCLUDE_REVIEWS:
    for table, markers, scope in [
        ("product_reviews", QA_PRODUCT_REVIEW_MARKERS, "product_reviews?select=id,rating,title,body,status,created_at"),
        ("store_reviews", QA_STORE_REVIEW_MARKERS, "store_reviews?select=id,rating,title,body,status,created_at"),
    ]:
        _, rows = sb("GET", scope)
        if isinstance(rows, list):
            hide = [r for r in rows if r["status"] == "published" and any(m in (r.get("body") or "") for m in markers)]
            if hide:
                plan.append((table, f"{len(hide)} probe rows across catalog", hide))

total = sum(len(rows) for _, _, rows in plan)
print(f"RESIDUE PLAN: {total} rows to hide across {len(plan)} groups (apply: {APPLY})")
backup = []
for table, label, rows in plan:
    print(f"\n[{table}] {label}: hide {len(rows)}")
    for r in rows[:6]:
        label_txt = r.get("question") or r.get("title") or ""
        print(f"   - {r['created_at'][:19]} {label_txt[:52]!r}")
    if len(rows) > 6:
        print(f"   ... +{len(rows)-6} more")
    backup.extend({"table": table, **r} for r in rows)

with open(BACKUP_PATH, "w") as f:
    json.dump({
        "flipped_to_hidden": backup,
        "revert": 'PATCH <table>?id=in.(...) {"status": "published"} per row id',
    }, f, indent=2)
print(f"\nbackup saved: {BACKUP_PATH} ({len(backup)} rows)")

if not APPLY:
    print("DRY RUN — re-run with --apply to hide these rows (reversible via backup).")
    sys.exit(0)

for table, _, rows in plan:
    ids = [r["id"] for r in rows]
    id_list = "(" + ",".join(f'"{i}"' for i in ids) + ")"
    st, res = sb("PATCH", f"{table}?id=in.{id_list}", {"status": "hidden"})
    n = len(res) if isinstance(res, list) else res
    print(f"PATCH {table}: {st} -> {n} rows hidden")
