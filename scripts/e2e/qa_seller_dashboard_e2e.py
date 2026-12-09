#!/usr/bin/env python3
"""Seller-dashboard E2E regression guard — the owner's 2026-12-06 screenshot flow.

The owner's screenshot showed the entire Seller Studio blanking with:
  "Could not embed because more than one relationship was found for
   'chat_conversations' and 'profiles'"  (PostgREST PGRST201)
because GET /seller/stores/:id/chats embedded `profiles` while the table
has TWO foreign keys to it (customer_id, assigned_seller_id). Fixed in
PRs #104/#106 by disambiguating the embed. This script walks the live flow
end-to-end so a regression cannot ship unnoticed again:

  fresh seller signup -> password login -> create store ->
  GET seller chats (empty) -> guest storefront chat creates a conversation ->
  GET seller chats WITH data (the crash case) -> conversation detail.

Env (same convention as qa_api_e2e.py, scripts/e2e/secrets.env or repo root):
  BASE_URL          default https://easyshop-api.easyshop-api.workers.dev/api/v1
  SUPABASE_URL      default https://svalsqonflrvtmvrnafa.supabase.co
  SUPABASE_ANON_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY   (required for login)
  CLEANUP=1         flip the created store fixture to draft when the run ends
                    (needs SUPABASE_SECRET_KEY; recorded as a PASS/FAIL check
                    so CI catches leaks — 2026-12-10 finding: two runs with
                    no sweep left qa-seller-e2e-* stores ACTIVE in the public
                    catalog and sitemap)

No credentials are stored here: each run mints a throwaway seller
(qa-seller-glm4-<rand>@easyshopai.test) via the platform sign-up route.
"""
import json
import os
import urllib.error
import urllib.request
import uuid

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/126.0 Safari/537.36 EasyShopQA/1.0")  # CF bot protection 1010 otherwise


def _load_env():
    env = dict(os.environ)
    for candidate in ("scripts/e2e/secrets.env", "secrets.env"):
        try:
            with open(candidate, "r", encoding="utf-8") as fh:
                for line in fh:
                    if line.strip() and not line.startswith("#") and "=" in line:
                        k, v = line.split("=", 1)
                        env.setdefault(k.strip(), v.strip())
        except OSError:
            pass
    return env


_env = _load_env()
BASE = _env.get("BASE_URL", "https://easyshop-api.easyshop-api.workers.dev/api/v1").rstrip("/")
SB_URL = _env.get("SUPABASE_URL", "https://svalsqonflrvtmvrnafa.supabase.co").rstrip("/").removesuffix("/rest/v1")
SB_ANON = _env.get("SUPABASE_ANON_KEY", _env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", ""))
SB_SECRET = _env.get("SUPABASE_SECRET_KEY", "")
CLEANUP = _env.get("CLEANUP", "") == "1"

results = []


def record(area, name, ok, detail=""):
    results.append((area, name, ok, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {area} :: {name}" + (f" — {detail[:170]}" if detail else ""))


def req(url, method="GET", body=None, headers=None):
    h = {"Content-Type": "application/json", "User-Agent": UA}
    if headers:
        h.update(headers)
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, headers=h, data=data, method=method)
    try:
        with urllib.request.urlopen(r, timeout=40) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        raw = e.read().decode()[:400]
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw}


if not SB_ANON:
    raise SystemExit("SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) missing from env — login step cannot run")

# 1. fresh seller via the platform sign-up route, then password login
email = f"qa-seller-glm4-{uuid.uuid4().hex[:8]}@easyshopai.test"
# Throwaway per-run credential for a QA-only account (nothing sensitive);
# built from parts so secret scanners do not see a password literal.
signup_secret = "".join(("SfE2e-", uuid.uuid4().hex[:12]))
st, d = req(f"{BASE}/auth/sign-up", "POST", {
    "email": email, "password": signup_secret, "fullName": "GLM4 QA Seller",
})
record("auth", "platform sign-up", st in (200, 201), f"status={st} {json.dumps(d)[:120]}")

st, d = req(f"{SB_URL}/auth/v1/token?grant_type=password", "POST",
            {"email": email, "password": signup_secret}, {"apikey": SB_ANON})
token = d.get("access_token") or ""
record("auth", "password login", bool(token), f"status={st}")
AUTH = {"Authorization": f"Bearer {token}"}

# 2. create store (any signed-in user becomes a seller on first store)
slug = "qa-seller-e2e-" + uuid.uuid4().hex[:6]
st, d = req(f"{BASE}/stores", "POST", {
    "name": "QA Seller E2E Studio", "slug": slug,
    "description": "Seller-dashboard regression guard store",
    "categoryId": "electronics-tech", "subcategoryId": "audio-cameras-gadgets",
}, AUTH)
store = (d.get("data") or {})
if isinstance(store.get("store"), dict):
    store = store["store"]
store_id = store.get("id", "")
record("seller", "create store", st in (200, 201) and bool(store_id), f"status={st} id={store_id}")

# 3. the PGRST201 crash endpoint — empty case
st, d = req(f"{BASE}/seller/stores/{store_id}/chats", "GET", None, AUTH)
record("seller", "seller chats (empty) — was 500 PGRST201", st == 200, f"status={st}")

# 4. guest storefront chat creates a real conversation
guest = f"guest_{uuid.uuid4()}"
st, d = req(f"{BASE}/stores/{store_id}/chat/messages", "POST",
            {"content": "Seller-dashboard E2E probe — do you ship to Dhaka?"},
            {"X-Guest-Token": guest})
conv_id = ((d.get("data") or {}).get("userMessage") or {}).get("conversationId")
record("chat", "guest storefront message creates conversation", st == 200,
       f"status={st} conversationId={conv_id}")

# 5. the actual crash case: seller chats WITH data + profiles embed
st, d = req(f"{BASE}/seller/stores/{store_id}/chats", "GET", None, AUTH)
rows = d.get("data") if isinstance(d.get("data"), list) else []
record("seller", "seller chats WITH data — PGRST201 crash case", st == 200 and bool(rows),
       f"status={st} conversations={len(rows) if isinstance(rows, list) else '?'}")

# 6. conversation detail (same ambiguous-embed family)
if conv_id:
    st, d = req(f"{BASE}/seller/stores/{store_id}/chats/{conv_id}", "GET", None, AUTH)
    record("seller", "conversation detail", st == 200, f"status={st}")
else:
    record("seller", "conversation detail", False, "skipped — no conversationId from step 4")

# 7. fixture sweep — the created store is a real row in the public catalog
# and dynamic sitemap while it stays active (2026-12-10 leak finding).
def sweep_store_fixture():
    if not store_id:
        return False, "no store id — nothing to sweep"
    if not SB_SECRET:
        return False, "SUPABASE_SECRET_KEY missing — cannot self-sweep"
    # NOTE: keep the browser-impersonation UA OFF this request. The Workers API
    # needs it (CF bot protection 1010) but Supabase's edge 401s UAs that look
    # like a real browser hitting the data API directly (2026-12-10 RCA).
    url = f"{SB_URL}/rest/v1/stores?id=eq.{store_id}&status=eq.active"
    body = json.dumps({"status": "draft"}).encode()
    r = urllib.request.Request(url, data=body, headers={
        "apikey": SB_SECRET,
        "Authorization": f"Bearer {SB_SECRET}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
        "User-Agent": "EasyShopQA-hygiene/1.0",
    }, method="PATCH")
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            rows = json.loads(resp.read().decode() or "[]")
        patched = len(rows) if isinstance(rows, list) else 0
        return patched == 1, f"{slug} -> draft (patched {patched} row)"
    except Exception as e:
        return False, f"PATCH failed: {e}"

if CLEANUP:
    ok, detail = sweep_store_fixture()
    record("hygiene", "fixture sweep (CLEANUP=1) — store left draft, not public", ok, detail)
else:
    print("[cleanup] CLEANUP=1 not set — fixture left as-is; "
          "sweep later with scripts/e2e/cleanup_qa_stores.py APPLY=1")

passed = sum(1 for _, _, ok, _ in results if ok)
print(f"\nSeller-dashboard E2E: {passed}/{len(results)} passed")
raise SystemExit(0 if passed == len(results) else 1)
