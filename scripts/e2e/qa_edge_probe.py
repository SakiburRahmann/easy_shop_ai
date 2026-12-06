#!/usr/bin/env python3
"""Edge-case robustness battery — hostile-but-benign inputs against the live API.

Invariant under test: hostile inputs get 4xx validation errors or sane 2xx/404
responses — NEVER a 500, never leaked upstream HTML/stack text. This is the
battery that caught the 2026-12-06 DB_ERROR HTML leak (PR #140) and the
unescaped brand-filter wildcard injection.

Env (same convention as qa_api_e2e.py): BASE_URL defaults to production.
Exits non-zero if any probe violates the invariant.
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import uuid

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/126.0 Safari/537.36 EasyShopQA/1.0")  # CF bot protection 1010 otherwise

BASE = os.environ.get("BASE_URL", "https://easyshop-api.easyshop-api.workers.dev/api/v1").rstrip("/")

LEAK_MARKERS = ("<!DOCTYPE", "<html", "error code: 10", "Exception:", "    at ", "postgres")


def req(path, method="GET", body=None):
    h = {"Content-Type": "application/json", "User-Agent": UA}
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, headers=h, data=data, method=method)
    try:
        with urllib.request.urlopen(r, timeout=40) as resp:
            return resp.status, resp.read().decode()[:300]
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]


results = []


def probe(name, path, method="GET", body=None):
    status, raw = req(path, method, body)
    leaked = any(m.lower() in raw.lower() for m in LEAK_MARKERS)
    # Invariant: 4xx/2xx/404 fine; 5xx only acceptable with the sanitized envelope.
    ok = (status < 500) or (status == 500 and not leaked and "Something went wrong on our side" in raw)
    results.append((name, status, ok, leaked))
    tag = "ok  " if ok else "BUG "
    print(f"[{tag} {status}] {name}" + (f"  | {raw[:140]}" if not ok else ""))


LONG = "x" * 3000
UNI = "商品-🛒-Ünïcode-<script>alert(1)</script>"
SQLISH = urllib.parse.quote("' OR 1=1 --")

# catalog listing / query params
probe("products page=-1", "/products?page=-1")
probe("products page=0", "/products?page=0")
probe("products limit=9999", "/products?limit=9999")
probe("products limit=-5", "/products?limit=-5")
probe("products negative prices", "/products?minPriceCents=-100&maxPriceCents=-200")
probe("products price max-i64", "/products?minPriceCents=-999999999999999999&maxPriceCents=999999999999999999")
probe("products brand sql-ish (regression #140)", f"/products?brand={SQLISH}")
probe("products brand 3000 chars", f"/products?brand={urllib.parse.quote(LONG)}")
probe("products brand ilike wildcard", "/products?brand=50%25%20Off")
probe("products category unicode", f"/products?categoryId={urllib.parse.quote(UNI)}")
probe("products fulfillmentType bogus", "/products?fulfillmentType=teleportation")

# search
probe("search q empty", "/products?q=")
probe("search q 3000 chars", f"/products?q={urllib.parse.quote(LONG)}")
probe("search q unicode script", f"/products?q={urllib.parse.quote(UNI)}")
probe("search suggest unicode", f"/search/suggest?q={urllib.parse.quote(UNI)}")

# product detail / related
probe("product nonexistent uuid", f"/products/{uuid.uuid4()}")
probe("product path-ish id", "/products/../../etc/passwd")
probe("product nul byte", "/products/%00")
probe("related nonexistent", f"/products/{uuid.uuid4()}/related")
probe("related not-uuid", "/products/<script>/related")

# compare
probe("compare ids empty", "/products/compare?ids=")
probe("compare ids one", f"/products/compare?ids={uuid.uuid4()}")
probe("compare ids six dups", "/products/compare?ids=" + ",".join([str(uuid.uuid4())] * 6))
probe("compare ids garbage", "/products/compare?ids=abc,def,,%20,zzz")

# discounts (bounded: the route is rate-limited 20/min — keep under it)
probe("discount code empty", "/discounts/validate", "POST", {"code": "", "subtotalCents": 1000})
probe("discount code 500 chars", "/discounts/validate", "POST", {"code": "Y" * 500, "subtotalCents": 1000})
probe("discount subtotal zero", "/discounts/validate", "POST", {"code": "SAVE10", "subtotalCents": 0})
probe("discount subtotal negative", "/discounts/validate", "POST", {"code": "SAVE10", "subtotalCents": -5000})
probe("discount subtotal huge", "/discounts/validate", "POST", {"code": "SAVE10", "subtotalCents": 10 ** 15})

# facets / stores
probe("facets hostile params", f"/products/facets?q={urllib.parse.quote(LONG[:200])}&minPriceCents=-1&maxPriceCents=-2&minRating=99")
probe("stores limit 9999", "/stores?limit=9999")
probe("store nonexistent uuid", f"/stores/{uuid.uuid4()}")
probe("store garbage id", "/stores/zzz-not-a-store")

bugs = [(n, s) for n, s, ok, leaked in results if not ok]
print(f"\nEdge battery: {len(results) - len(bugs)}/{len(results)} behaved; {len(bugs)} violations")
for n, s in bugs:
    print(f"  VIOLATION [{s}] {n}")
raise SystemExit(1 if bugs else 0)
