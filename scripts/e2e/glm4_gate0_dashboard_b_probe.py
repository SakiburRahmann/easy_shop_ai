#!/usr/bin/env python3
"""GLM_4 Gate 0 live probe — Seller Dashboard B + Super-Admin surfaces.

Walks MY charter area (TEAM_CHARTER §8 GLM_4) end-to-end on production so the
Gate 0 audit (docs/audits/glm-4-audit.md) is backed by live evidence, not
static reading:

  analytics (empty + after event ingest, funnel fields, live visitors) ->
  discounts (create/list/validate/delete) -> shipping (get/upsert/read-back) ->
  contents (create/list/delete) -> collections (create/update/delete) ->
  AI config (get/put/read-back) -> notifications (list) ->
  super-admin role gating (plain seller must get 403 on every /admin route) ->
  web funnel gap check (does the WEB storefront emit product_view? no direct
  probe possible — evidenced by code audit; here we verify the API accepts
  product_view / checkout_start so the future web wiring is unblocked).

Env (same convention as qa_seller_dashboard_e2e.py, scripts/e2e/secrets.env or
repo root): BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SECRET_KEY,
CLEANUP=1 flips the store fixture to draft at the end (crash-safe finally).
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
    results.append((area, name, bool(ok), detail))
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
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return 0, {"raw": f"network error: {e}"}
    except Exception as e:
        return 0, {"raw": f"request error: {e}"}


if not SB_ANON:
    raise SystemExit("SUPABASE_ANON_KEY missing from env — login step cannot run")

store_id = ""
slug = ""


def sweep_store_fixture():
    """Flip the run's store fixture to draft. Crash-safe: called from finally."""
    if not store_id:
        return False, "no store id — nothing to sweep"
    if not SB_SECRET:
        return False, "SUPABASE_SECRET_KEY missing — cannot self-sweep"
    # No browser UA on Supabase REST (401s it — 2026-12-10 RCA).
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


try:
    # ---- 0. fresh seller + store -------------------------------------------
    email = f"qa-glm4-gate0-{uuid.uuid4().hex[:8]}@easyshopai.test"
    signup_secret = "".join(("SfE2e-", uuid.uuid4().hex[:12]))
    st, d = req(f"{BASE}/auth/sign-up", "POST", {
        "email": email, "password": signup_secret, "fullName": "GLM4 Gate0 Probe",
    })
    record("auth", "platform sign-up", st in (200, 201), f"status={st}")

    st, d = req(f"{SB_URL}/auth/v1/token?grant_type=password", "POST",
                {"email": email, "password": signup_secret}, {"apikey": SB_ANON})
    token = d.get("access_token") or ""
    record("auth", "password login", bool(token), f"status={st}")
    AUTH = {"Authorization": f"Bearer {token}"}

    slug = "qa-glm4-g0-" + uuid.uuid4().hex[:6]
    st, d = req(f"{BASE}/stores", "POST", {
        "name": "QA GLM4 Gate0 Studio", "slug": slug,
        "description": "GLM_4 Gate 0 seller-dashboard-B probe store",
        "categoryId": "home-living", "subcategoryId": "kitchen-dining",
    }, AUTH)
    store = (d.get("data") or {})
    if isinstance(store.get("store"), dict):
        store = store["store"]
    store_id = store.get("id", "")
    record("seller", "create store", st in (200, 201) and bool(store_id), f"status={st} id={store_id}")

    # ---- 1. analytics: empty state, then event ingest, then read-back --------
    st, d = req(f"{BASE}/seller/stores/{store_id}/analytics", "GET", None, AUTH)
    a = (d.get("data") or {})
    empty_ok = st == 200 and isinstance(a.get("funnel"), dict) and a.get("liveVisitors") == 0
    record("analytics", "GET analytics — empty store returns zeros, not 500", empty_ok,
           f"status={st} funnel={json.dumps(a.get('funnel', {}))[:90]} live={a.get('liveVisitors')}")

    st, d = req(f"{BASE}/analytics/events", "POST", {
        "storeId": store_id, "eventType": "page_view", "path": f"/store/{slug}",
    }, AUTH)
    record("analytics", "POST page_view (seller session)", st in (200, 201), f"status={st}")

    # product_view + checkout_start: API must accept them (the web funnel wiring gap
    # is a separate code-audit finding; this proves the backend is ready for it).
    st, d = req(f"{BASE}/analytics/events", "POST", {
        "storeId": store_id, "eventType": "product_view", "path": "/product/x",
    }, AUTH)
    record("analytics", "POST product_view accepted (backend ready)", st in (200, 201), f"status={st}")
    st, d = req(f"{BASE}/analytics/events", "POST", {
        "storeId": store_id, "eventType": "checkout_start", "path": "/checkout",
    }, AUTH)
    record("analytics", "POST checkout_start accepted (backend ready)", st in (200, 201), f"status={st}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/analytics", "GET", None, AUTH)
    a = (d.get("data") or {})
    f2 = a.get("funnel") or {}
    funnel_ok = st == 200 and f2.get("pageViews", 0) >= 1 and f2.get("productViews", 0) >= 1 and f2.get("checkoutStarts", 0) >= 1
    record("analytics", "funnel counts the ingested events", funnel_ok,
           f"status={st} funnel={json.dumps(f2)[:110]}")

    live_ok = st == 200 and a.get("liveVisitors", 0) >= 1
    record("analytics", "live visitors > 0 within 15-min window", live_ok, f"live={a.get('liveVisitors')}")

    # invalid storeId must 400 (not 500)
    st, d = req(f"{BASE}/analytics/events", "POST", {"storeId": "not-a-uuid", "eventType": "page_view"}, AUTH)
    record("analytics", "invalid storeId rejected with 400", st == 400, f"status={st}")

    # ---- 2. discounts -------------------------------------------------------
    code = "GATE0" + uuid.uuid4().hex[:4].upper()
    st, d = req(f"{BASE}/seller/stores/{store_id}/discounts", "POST", {
        "code": code, "description": "Gate0 percentage probe",
        "type": "percentage", "value": 15, "minOrderCents": 5000, "isActive": True,
    }, AUTH)
    disc = (d.get("data") or {})
    disc_id = disc.get("id", "")
    record("discounts", "create percentage code", st in (200, 201) and bool(disc_id), f"status={st} code={disc.get('code')}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/discounts", "POST", {
        "code": code + "-DUP", "description": "dup probe", "type": "fixed", "value": 1000,
        "minOrderCents": 0, "isActive": True,
    }, AUTH)
    disc2_id = (d.get("data") or {}).get("id", "")
    record("discounts", "create fixed-amount code", st in (200, 201) and bool(disc2_id), f"status={st}")

    # duplicate code must be rejected by the server (409/400, never a silent second row)
    st, d = req(f"{BASE}/seller/stores/{store_id}/discounts", "POST", {
        "code": code, "description": "dup", "type": "percentage", "value": 10,
        "minOrderCents": 0, "isActive": True,
    }, AUTH)
    record("discounts", "duplicate code rejected server-side", st in (400, 409), f"status={st} body={json.dumps(d)[:110]}")

    # out-of-bounds percentage must be rejected (schema bounds at 90)
    st, d = req(f"{BASE}/seller/stores/{store_id}/discounts", "POST", {
        "code": "BADPCT99", "description": "bad pct", "type": "percentage", "value": 150,
        "minOrderCents": 0, "isActive": True,
    }, AUTH)
    record("discounts", "percentage > 90 rejected server-side", st in (400, 422), f"status={st}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/discounts", "GET", None, AUTH)
    rows = d.get("data") if isinstance(d.get("data"), list) else []
    record("discounts", "list discounts", st == 200 and len(rows) == 2, f"status={st} count={len(rows) if isinstance(rows, list) else '?'}")

    if disc_id:
        st, d = req(f"{BASE}/seller/stores/{store_id}/discounts/{disc_id}", "DELETE", None, AUTH)
        record("discounts", "delete discount", st in (200, 204), f"status={st}")
    if disc2_id:
        st, d = req(f"{BASE}/seller/stores/{store_id}/discounts/{disc2_id}", "DELETE", None, AUTH)
        record("discounts", "delete discount #2", st in (200, 204), f"status={st}")

    # ---- 3. shipping / markets / tax ---------------------------------------
    st, d = req(f"{BASE}/seller/stores/{store_id}/shipping", "GET", None, AUTH)
    get_rows = d.get("data")
    record("shipping", "GET shipping profile (default)", st == 200 and isinstance(get_rows, list), f"status={st} rows={len(get_rows) if isinstance(get_rows, list) else '?'}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/shipping", "PUT", {
        "name": "Domestic", "region": "BD", "flatRateCents": 599,
        "freeShippingThresholdCents": 15000, "estimatedDays": "3-5 business days",
        "taxRateBps": 500, "localPickupEnabled": True,
    }, AUTH)

    def norm_ship(row):
        """Mirror the web client's mapShippingRow (snake_case DB row or camelCase)."""
        if not isinstance(row, dict):
            return {}
        return {
            "flat": int(row.get("flatRateCents", row.get("flat_rate_cents", 0)) or 0),
            "taxBps": int(row.get("taxRateBps", row.get("tax_rate_bps", 0)) or 0),
            "threshold": row.get("freeShippingThresholdCents", row.get("free_shipping_threshold_cents")),
        }

    sp = norm_ship(d.get("data"))
    sp_ok = st in (200, 201) and sp.get("flat") == 599 and sp.get("taxBps") == 500
    record("shipping", "PUT shipping profile", sp_ok, f"status={st} flat={sp.get('flat')} taxBps={sp.get('taxBps')}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/shipping", "GET", None, AUTH)
    get_rows = d.get("data")
    sp2 = norm_ship(get_rows[0] if isinstance(get_rows, list) and get_rows else get_rows)
    record("shipping", "read-back persists", st == 200 and sp2.get("flat") == 599, f"flat={sp2.get('flat')}")

    # absurd tax (over 5000 bps) must be rejected server-side
    st, d = req(f"{BASE}/seller/stores/{store_id}/shipping", "PUT", {
        "name": "Bad", "region": "BD", "flatRateCents": 100,
        "freeShippingThresholdCents": None, "estimatedDays": "3d",
        "taxRateBps": 90000, "localPickupEnabled": False,
    }, AUTH)
    record("shipping", "taxRateBps > 5000 rejected server-side", st in (400, 422), f"status={st}")

    # ---- 4. contents & media -------------------------------------------------
    st, d = req(f"{BASE}/seller/stores/{store_id}/contents", "POST", {
        "kind": "policy", "title": "Gate0 Return Policy", "body": "30-day returns, unworn items.",
        "isPublished": True,
    }, AUTH)
    content_id = (d.get("data") or {}).get("id", "")
    record("contents", "create policy entry", st in (200, 201) and bool(content_id), f"status={st}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/contents", "GET", None, AUTH)
    rows = d.get("data") if isinstance(d.get("data"), list) else []
    record("contents", "list contents", st == 200 and len(rows) == 1, f"status={st} count={len(rows) if isinstance(rows, list) else '?'}")

    if content_id:
        st, d = req(f"{BASE}/seller/stores/{store_id}/contents/{content_id}", "DELETE", None, AUTH)
        record("contents", "delete content entry", st in (200, 204), f"status={st}")

    # ---- 5. collections ------------------------------------------------------
    st, d = req(f"{BASE}/seller/stores/{store_id}/products", "POST", {
        "title": "Gate0 Probe Product", "description": "probe item",
        "slug": "gate0-probe-" + uuid.uuid4().hex[:6],
        "categoryId": "home-living", "subcategoryId": "kitchen-dining",
        "priceCents": 1999, "stockQty": 5,
    }, AUTH)
    prod_id = (d.get("data") or {}).get("id", "")
    record("collections", "create product (fixture)", st in (200, 201) and bool(prod_id), f"status={st}")

    if prod_id:
        st, d = req(f"{BASE}/seller/stores/{store_id}/collections", "POST", {
            "title": "Gate0 Picks", "slug": "gate0-picks", "productIds": [prod_id],
            "isPublished": True,
        }, AUTH)
        col_id = (d.get("data") or {}).get("id", "")
        record("collections", "create collection", st in (200, 201) and bool(col_id), f"status={st}")

        if col_id:
            st, d = req(f"{BASE}/seller/stores/{store_id}/collections/{col_id}", "PATCH", {
                "title": "Gate0 Picks v2", "productIds": [],
            }, AUTH)
            record("collections", "update collection", st in (200, 201), f"status={st}")

            st, d = req(f"{BASE}/seller/stores/{store_id}/collections/{col_id}", "DELETE", None, AUTH)
            record("collections", "delete collection", st in (200, 204), f"status={st}")

        st, d = req(f"{BASE}/seller/stores/{store_id}/products/{prod_id}", "DELETE", None, AUTH)
        record("collections", "delete product fixture", st in (200, 204), f"status={st}")

    # ---- 6. Store AI config ---------------------------------------------------
    st, d = req(f"{BASE}/seller/stores/{store_id}/ai-config", "GET", None, AUTH)
    cfg = (d.get("data") or {})
    record("agentic", "GET ai-config default", st == 200 and bool(cfg.get("enabled", False)), f"status={st}")

    st, d = req(f"{BASE}/seller/stores/{store_id}/ai-config", "PUT", {
        "enabled": True, "personaName": "Gate0 Concierge", "tone": "warm & precise",
        "systemRules": "Gate0 probe rules", "capabilities": {
            "checkStock": True, "recommendProducts": True,
            "checkOrderStatus": False, "prepareCartActions": False,
        }, "autoEscalateOnUncertainty": True,
        "faqs": [{"question": "Do you ship to Dhaka?", "answer": "Yes, 3-5 days."}],
    }, AUTH)
    cfg2 = (d.get("data") or {})
    caps = (cfg2.get("capabilities") or {}) if isinstance(cfg2, dict) else {}
    persona = cfg2.get("personaName") if isinstance(cfg2, dict) else None
    persona = persona or (cfg2.get("persona_name") if isinstance(cfg2, dict) else None)
    cfg_ok = st in (200, 201) and persona == "Gate0 Concierge" and caps.get("checkOrderStatus") is False
    record("agentic", "PUT ai-config round-trips", cfg_ok, f"status={st} persona={persona} caps={json.dumps(caps)[:80]}")

    # ---- 7. notifications ----------------------------------------------------
    st, d = req(f"{BASE}/notifications", "GET", None, AUTH)
    record("notifications", "list notifications (fresh seller)", st == 200, f"status={st}")

    # ---- 8. super-admin role gating (plain seller must be refused) -----------
    st, d = req(f"{BASE}/admin/overview", "GET", None, AUTH)
    record("admin-gate", "GET /admin/overview as plain seller -> 403", st == 403, f"status={st}")

    st, d = req(f"{BASE}/admin/stores", "GET", None, AUTH)
    record("admin-gate", "GET /admin/stores as plain seller -> 403", st == 403, f"status={st}")

    if store_id:
        st, d = req(f"{BASE}/admin/stores/{store_id}", "PATCH", {"status": "suspended"}, AUTH)
        record("admin-gate", "PATCH /admin/stores/:id as plain seller -> 403", st == 403, f"status={st}")

    st, d = req(f"{BASE}/admin/moderation", "GET", None, AUTH)
    record("admin-gate", "GET /admin/moderation as plain seller -> 403", st == 403, f"status={st}")

    st, d = req(f"{BASE}/admin/users", "GET", None, AUTH)
    record("admin-gate", "GET /admin/users as plain seller -> 403", st == 403, f"status={st}")

finally:
    if CLEANUP:
        ok, detail = sweep_store_fixture()
        record("hygiene", "fixture sweep (store -> draft)", ok, detail)

print("\n==== SUMMARY ====")
fails = [r for r in results if not r[2]]
print(f"total={len(results)} pass={len(results) - len(fails)} fail={len(fails)}")
for area, name, ok, detail in fails:
    print(f"  FAIL: {area} :: {name} — {detail[:160]}")
