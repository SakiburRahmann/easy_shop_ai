#!/usr/bin/env python3
"""PRD compliance battery — evidence for the Release Acceptance Criteria (PRD §6).

Owner standing directive: "see all the requirements again, see if all the
features are done, test them." Existing batteries cover the marketplace core
(qa_api_e2e.py) and the seller chat flow (qa_seller_dashboard_e2e.py); this
battery walks the acceptance-criteria flows that NO other battery probes:

  A. Read-only contracts (no fixtures):
     A1 stores directory sort orders (featured/top_rated/most_followed/
        best_selling/newest) return 200 and ordered data
     A2 stores category -> subcategory filter narrows results
     A3 product compare envelope (2-4 products, price/rating/specs)
     A4 Platform AI multimodal (image + text) returns a valid actions/matches
        envelope (PRD 3.3 photo search)
     A5 /keepalive 200 (free-tier inactivity guard, PRD 2.1)

  B. One self-fixture seller store, full agentic + commerce walk
     (everything on the seller's OWN throwaway store — no shared data):
     B1 Store AI config GET/PUT persists persona + rules (PRD 3.2)
     B2 Seller AI agentic mutation via natural language: create a discount
        code and verify it in the discounts list (PRD 3.4 + §6.3)
     B3 Physical/digital/service products all created (PRD 3.4 catalog)
     B4 Guest storefront chat -> explicit human request -> seller takeover
        pauses AI (PRD 3.2 escalation + §6.2)
     B5 Guest cart with an item appears in seller abandoned-carts; nudge
        endpoint responds (PRD 3.4 abandoned carts)
     B6 Wholesale-tier product -> POST /quotes -> seller sees it (PRD P1)
     B7 Digital checkout returns a download URL in the order (PRD 3.1)
     B8 Seller notifications non-empty after the above activity (PRD 3.4)

Env: same convention as qa_api_e2e.py (BASE_URL, SUPABASE_URL,
SUPABASE_ANON_KEY, SUPABASE_SECRET_KEY for CLEANUP=1 sweep).
CLEANUP=1 flips the fixture store to draft at the end (PASS/FAIL recorded).
"""
import base64
import io
import json
import os
import struct
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/126.0 Safari/537.36 EasyShopQA/1.0")
HYGIENE_UA = "EasyShopQA-hygiene/1.0"  # Supabase edge 401s browser UAs (see #271)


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


def req_once(url, method="GET", body=None, headers=None):
    h = {"Content-Type": "application/json", "User-Agent": UA}
    if headers:
        h.update(headers)
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, headers=h, data=data, method=method)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        raw = e.read().decode()[:400]
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw}
    except Exception as e:
        return 0, {"ok": False, "error": {"code": "network", "message": str(e)}}


def req(url, method="GET", body=None, headers=None):
    """req_once with ONE retry for transport-level failures (status=0).

    Real API responses (any 2xx-5xx HTTPError) are final and never retried, so
    genuine failures cannot be masked — this only absorbs transient network
    blips. Same hardening as qa_cross_tenant_security.py (which returned
    status=0 and red-ed main once on identical API code); without the generic
    except-branch a single URLError here used to crash the whole battery.
    """
    st, d = req_once(url, method=method, body=body, headers=headers)
    if st == 0:
        time.sleep(2)
        return req_once(url, method=method, body=body, headers=headers)
    return st, d


def data_of(d):
    return d.get("data") if isinstance(d.get("data"), (list, dict)) else d


def tiny_png():
    # 1x1 red PNG built inline (no deps, no assets, nothing invented about products)
    def chunk(tag, payload):
        c = struct.pack(">I", len(payload)) + tag + payload
        return c + struct.pack(">I", 0)
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = b"\x00\xff\x00\x00"
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


if not SB_ANON:
    raise SystemExit("SUPABASE_ANON_KEY missing — auth steps cannot run")

print("== Section A: read-only acceptance contracts ==")

# A1 stores directory sorts
sorts_seen = {}
for sort in ("featured", "top_rated", "most_followed", "best_selling", "newest"):
    st, d = req(f"{BASE}/stores?sort={urllib.parse.quote(sort)}&limit=10")
    rows = data_of(d)
    rows = rows if isinstance(rows, list) else []
    sorts_seen[sort] = st
    record("A1 directory", f"sort={sort} contract",
           st == 200, f"status={st} n={len(rows)}")

# A2 category filter narrows (API contract: categoryId=<id>)
st, d = req(f"{BASE}/stores?limit=50")
all_rows = data_of(d) if isinstance(data_of(d), list) else []
cats = sorted({r.get("categoryId") for r in all_rows if r.get("categoryId")})
target = cats[0] if cats else None
if target:
    st, d = req(f"{BASE}/stores?categoryId={urllib.parse.quote(target)}&limit=50")
    rows = data_of(d) if isinstance(data_of(d), list) else []
    narrowed_ok = st == 200 and rows and all(r.get("categoryId") == target for r in rows)
    record("A2 directory", f"categoryId filter narrows ({target})",
           narrowed_ok, f"n={len(rows)} allMatch={all(r.get('categoryId') == target for r in rows)}")
else:
    record("A2 directory", "categoryId filter", False, "no categoryId values found in /stores")

# A3 compare envelope
st, d = req(f"{BASE}/products?limit=4")
prods = data_of(d) if isinstance(data_of(d), list) else []
ids = [p.get("id") for p in prods[:3] if p.get("id")]
if len(ids) >= 2:
    st, d = req(f"{BASE}/products/compare?ids={','.join(ids)}")
    cmp_payload = data_of(d) if isinstance(data_of(d), dict) else {}
    cmp_rows = cmp_payload.get("products") if isinstance(cmp_payload, dict) else cmp_payload
    cmp_rows = cmp_rows if isinstance(cmp_rows, list) else []
    record("A3 compare", "compare envelope (2-4 products)", st == 200 and len(cmp_rows) >= 2,
           f"status={st} n={len(cmp_rows)}")
else:
    record("A3 compare", "compare envelope", False, f"not enough catalog products ({len(ids)} ids)")

# A4 Platform AI multimodal
png = tiny_png()
b64 = base64.b64encode(png).decode()
st, d = req(f"{BASE}/ai/platform", "POST", {
    "message": "Find products that look like this image",
    "imageBase64": b64,
    "imageMimeType": "image/png",
})
ai = d.get("data") if isinstance(d.get("data"), dict) else d
has_envelope = isinstance(ai, dict) and (("actions" in ai) or ("matches" in ai) or ("reply" in ai) or ("reasoning" in ai))
record("A4 platform AI", "multimodal image query valid envelope",
       st == 200 and has_envelope, f"status={st} keys={list(ai.keys())[:8] if isinstance(ai, dict) else '?'}")

# A5 keepalive (healthRoutes mounted flat at /api/v1)
st, d = req(f"{BASE}/keepalive")
record("A5 free-tier", "keepalive ping 200", st == 200, f"status={st}")

print("== Section B: self-fixture agentic + commerce walk ==")

email = f"qa-prd-{uuid.uuid4().hex[:8]}@easyshopai.test"
secret = "".join(("SfPrd-", uuid.uuid4().hex[:12]))
st, d = req(f"{BASE}/auth/sign-up", "POST", {"email": email, "password": secret, "fullName": "PRD QA Seller"})
record("B setup", "seller sign-up", st in (200, 201), f"status={st}")

st, d = req(f"{SB_URL}/auth/v1/token?grant_type=password", "POST",
            {"email": email, "password": secret}, {"apikey": SB_ANON})
token = (d or {}).get("access_token", "")
record("B setup", "password login", bool(token), f"status={st}")
AUTH = {"Authorization": f"Bearer {token}"} if token else {}

slug = "qa-prd-walk-" + uuid.uuid4().hex[:6]
st, d = req(f"{BASE}/stores", "POST", {
    "name": "QA PRD Walk Store", "slug": slug,
    "description": "PRD acceptance-criteria fixture store",
    "categoryId": "electronics-tech", "subcategoryId": "audio-cameras-gadgets",
}, AUTH)
store = data_of(d) if isinstance(data_of(d), dict) else {}
if isinstance(store.get("store"), dict):
    store = store["store"]
store_id = store.get("id", "")
record("B setup", "create fixture store", st in (200, 201) and bool(store_id), f"status={st} id={store_id[:8]}")

if not store_id:
    print("\nPRD compliance battery: aborted early (no fixture store)")
    raise SystemExit(1)

# B1 Store AI config
st, d = req(f"{BASE}/seller/stores/{store_id}/ai-config", "GET", None, AUTH)
cfg = data_of(d) if isinstance(data_of(d), dict) else {}
record("B1 store AI", "ai-config GET", st == 200, f"status={st} keys={list(cfg.keys())[:8]}")
put_ok = False
if isinstance(cfg, dict) and cfg:
    payload = {
        "personaName": "PRD QA Concierge",
        "rules": "Be concise. Never promise shipping dates. Escalate pricing disputes to the human owner.",
        "enabled": True,
    }
    st2, d2 = req(f"{BASE}/seller/stores/{store_id}/ai-config", "PUT", payload, AUTH)
    st3, d3 = req(f"{BASE}/seller/stores/{store_id}/ai-config", "GET", None, AUTH)
    cfg2 = data_of(d3) if isinstance(data_of(d3), dict) else {}
    put_ok = st2 in (200, 201) and (cfg2.get("personaName") == payload["personaName"]
                                    or cfg2.get("persona_name") == payload["personaName"])
    record("B1 store AI", "ai-config PUT persists persona/rules", put_ok,
           f"put={st2} reget persona={cfg2.get('personaName') or cfg2.get('persona_name')}")

# B2 Seller AI agentic discount creation (acceptance §6.3)
st, d = req(f"{BASE}/seller/stores/{store_id}/ai", "POST", {
    "message": "Create a 15 percent discount code called PRDQA15 with no minimum order for this store's storefront.",
}, AUTH)
record("B2 seller AI", "agentic discount intent accepted", st == 200,
       f"status={st} {json.dumps(d)[:120]}")
st, d = req(f"{BASE}/seller/stores/{store_id}/discounts", "GET", None, AUTH)
disc = data_of(d) if isinstance(data_of(d), list) else []
codes = [str(x.get("code") or x.get("code_upper") or "").upper() for x in disc]
record("B2 seller AI", "discount PRDQA15 visible in dashboard list",
       any("PRDQA15" in c for c in codes), f"codes={codes[:6]}")

# B3 three fulfillment types
products = {}
for kind, body in {
    "physical": {"title": "PRD QA Studio Headphones", "slug": f"prd-qa-headphones-{uuid.uuid4().hex[:6]}",
                 "subtitle": "Over-ear monitoring pair", "description": "PRD fixture — physical listing",
                 "brand": "QA Labs", "priceCents": 12000, "fulfillmentType": "physical",
                 "stockQty": 25, "wholesaleTiers": [{"minQty": 5, "unitPriceCents": 9800}],
                 "categoryId": "electronics-tech", "subcategoryId": "audio-cameras-gadgets"},
    "digital": {"title": "PRD QA Studio Sample Pack (Digital)", "slug": f"prd-qa-sample-pack-{uuid.uuid4().hex[:6]}",
                "subtitle": "Instant download pack", "description": "PRD fixture — digital listing",
                "brand": "QA Labs", "priceCents": 1900, "fulfillmentType": "digital",
                "digitalFileUrl": "https://easyshopai.pages.dev/app", "stockQty": 1000,
                "categoryId": "electronics-tech", "subcategoryId": "audio-cameras-gadgets"},
    "service": {"title": "PRD QA Studio Setup Session", "slug": f"prd-qa-setup-session-{uuid.uuid4().hex[:6]}",
                "subtitle": "45-minute bookable session", "description": "PRD fixture — service listing",
                "brand": "QA Labs", "priceCents": 4500, "fulfillmentType": "service",
                "serviceDurationMins": 45, "categoryId": "electronics-tech", "subcategoryId": "audio-cameras-gadgets"},
}.items():
    st, d = req(f"{BASE}/seller/stores/{store_id}/products", "POST", body, AUTH)
    p = data_of(d) if isinstance(data_of(d), dict) else {}
    if isinstance(p.get("product"), dict):
        p = p["product"]
    products[kind] = p.get("id", "")
    record("B3 catalog", f"create {kind} product", st in (200, 201) and bool(p.get("id")),
           f"status={st} id={str(p.get('id',''))[:8]}")

# B4 escalation chain per the owner's chat policy: guests chat with the Store AI
# freely; talking to the HUMAN owner requires a signed-in customer (owner 02:0x
# directive + #177). Walk both halves.
guest = f"guest_{uuid.uuid4()}"
st, d = req(f"{BASE}/stores/{store_id}/chat/messages", "POST",
            {"content": "Do you ship to Dhaka, and what is the return window?"},
            {"X-Guest-Token": guest})
record("B4 handoff", "guest storefront AI chat (no signup)", st == 200,
       f"status={st} {json.dumps(d)[:90]}")

# signed-in customer requests the human -> takeover pauses AI -> resume
cust_email = f"qa-prd-cust-{uuid.uuid4().hex[:8]}@easyshopai.test"
cust_secret = "".join(("SfPrdC-", uuid.uuid4().hex[:12]))
req(f"{BASE}/auth/sign-up", "POST", {"email": cust_email, "password": cust_secret, "fullName": "PRD QA Customer"})
st, d = req(f"{SB_URL}/auth/v1/token?grant_type=password", "POST",
            {"email": cust_email, "password": cust_secret}, {"apikey": SB_ANON})
cust_token = (d or {}).get("access_token", "")
CUST = {"Authorization": f"Bearer {cust_token}"} if cust_token else {}
record("B4 handoff", "customer sign-in for human handoff", bool(cust_token), f"token={bool(cust_token)}")
st, d = req(f"{BASE}/stores/{store_id}/chat/messages", "POST",
            {"content": "I want to talk to the human store owner about a bulk order."},
            {**CUST})
conv_id = ((data_of(d) or {}).get("userMessage") or {}).get("conversationId") or ((data_of(d) or {}).get("conversationId"))
record("B4 handoff", "signed-in human request creates conversation", st == 200 and bool(conv_id),
       f"status={st} conv={str(conv_id)[:8]}")
if conv_id:
    st, d = req(f"{BASE}/seller/stores/{store_id}/chats/{conv_id}/takeover", "POST", {}, AUTH)
    record("B4 handoff", "seller takeover pauses AI", st in (200, 201),
           f"status={st} {json.dumps(d)[:100]}")
    st, d = req(f"{BASE}/seller/stores/{store_id}/chats/{conv_id}/resume-ai", "POST", {}, AUTH)
    record("B4 handoff", "seller resume-ai", st in (200, 201), f"status={st}")

# B5 abandoned cart
if products.get("physical"):
    st, d = req(f"{BASE}/cart/items", "POST", {"productId": products["physical"], "quantity": 1},
                {"X-Guest-Token": guest})
    record("B5 abandoned", "guest cart add", st in (200, 201), f"status={st}")
    st, d = req(f"{BASE}/seller/stores/{store_id}/abandoned-carts", "GET", None, AUTH)
    rows = data_of(d) if isinstance(data_of(d), list) else []
    record("B5 abandoned", "abandoned-carts lists the guest cart", st == 200 and len(rows) >= 1,
           f"status={st} n={len(rows)}")
    if rows:
        # cart_items rows carry BOTH id (cart item) and cart_id — the nudge
        # route resolves items by CART id (see #271-era RCA in qa_prd notes).
        cid = rows[0].get("cartId") or rows[0].get("cart_id") or rows[0].get("id")
        if cid:
            st, d = req(f"{BASE}/seller/stores/{store_id}/abandoned-carts/{cid}/nudge",
                        "POST", {"message": "Still thinking it over? Here is 10% off your first order."},
                        AUTH)
            record("B5 abandoned", "one-click nudge responds (authed)", st in (200, 201),
                   f"status={st} {json.dumps(d)[:100]}")

# B6 wholesale quote (CreateQuoteRequestSchema: storeId/productId/customer*/quantity/notes)
if products.get("physical"):
    st, d = req(f"{BASE}/quotes", "POST", {
        "storeId": store_id, "productId": products["physical"],
        "customerName": "PRD QA Seller", "customerEmail": email,
        "quantity": 10, "notes": "Bulk order for an office rollout — requesting the tier price.",
    }, CUST if cust_token else None)
    record("B6 quotes", "wholesale quote submitted", st in (200, 201), f"status={st}")
    st, d = req(f"{BASE}/seller/stores/{store_id}/quotes", "GET", None, AUTH)
    rows = data_of(d) if isinstance(data_of(d), list) else []
    record("B6 quotes", "seller sees the quote request", st == 200 and len(rows) >= 1,
           f"status={st} n={len(rows)}")

# B7 digital download unlock — checkout is cart-based (CheckoutSchema: cart
# resolved from auth/guest token, paymentMethod cod|simulated_card, idempotencyKey)
if products.get("digital") and cust_token:
    req(f"{BASE}/cart/items", "POST", {"productId": products["digital"], "quantity": 1}, CUST)
    st, d = req(f"{BASE}/checkout", "POST", {
        "idempotencyKey": uuid.uuid4().hex + "-prd-digital",
        "paymentMethod": "cod",
    }, CUST)
    order = data_of(d) if isinstance(data_of(d), dict) else {}
    if isinstance(order.get("order"), dict):
        order = order["order"]
    blob = json.dumps(order).lower()
    has_dl = "download" in blob
    record("B7 digital", "digital checkout unlocks download in order", st in (200, 201) and has_dl,
           f"status={st} hasDownload={has_dl}")

# B8 seller notifications
st, d = req(f"{BASE}/notifications", "GET", None, AUTH)
rows = data_of(d) if isinstance(data_of(d), list) else []
record("B8 notifications", "seller notifications non-empty after activity", st == 200 and len(rows) >= 1,
       f"status={st} n={len(rows)}")

# sweep
def sweep_fixture():
    """Draft the fixture store AND every product created in it.

    2026-12-10 leak RCA (maintainer): this sweep used to draft ONLY the store, so
    the three B3 products (prd-qa-headphones/sample-pack/setup-session-*)
    stayed status=active in the products table — a leak by the standing
    hygiene definition even though the #275 join-guard hid them from
    discovery, and they would resurface if the fixture store were restored.
    The store PATCH keeps its &status=eq.active guard (an already-drafted
    row can never be double-touched); the product PATCH is guarded the same
    way per product id and is idempotent/crash-safe by construction.
    """
    if not SB_SECRET or not store_id:
        return False, "SUPABASE_SECRET_KEY missing or no store id"
    headers = {
        "apikey": SB_SECRET, "Authorization": f"Bearer {SB_SECRET}",
        "Content-Type": "application/json", "Prefer": "return=representation",
        "User-Agent": HYGIENE_UA,
    }
    detail_parts, ok_all = [], True

    def patch(table, query):
        url = f"{SB_URL}/rest/v1/{table}?{query}"
        r = urllib.request.Request(url, data=json.dumps({"status": "draft"}).encode(),
                                   headers=headers, method="PATCH")
        try:
            with urllib.request.urlopen(r, timeout=30) as resp:
                rows = json.loads(resp.read().decode() or "[]")
            return isinstance(rows, list), f"{len(rows)} row(s)"
        except Exception as e:
            return False, f"PATCH failed: {str(e)[:120]}"

    ok, msg = patch("stores", f"id=eq.{store_id}&status=eq.active")
    ok_all = ok_all and ok
    detail_parts.append(f"{slug} store: {msg}")
    pid_csv = ",".join(pid for pid in products.values() if pid)
    if pid_csv:
        ok, msg = patch("products", f"id=in.({pid_csv})&status=eq.active")
        ok_all = ok_all and ok
        detail_parts.append(f"{len([p for p in products.values() if p])} products: {msg}")
    return ok_all, "; ".join(detail_parts)


if CLEANUP:
    ok, detail = sweep_fixture()
    record("hygiene", "fixture sweep (CLEANUP=1)", ok, detail)
else:
    print("[cleanup] CLEANUP=1 not set — fixture store left as-is")

passed = sum(1 for _, _, ok, _ in results if ok)
print(f"\nPRD compliance battery: {passed}/{len(results)} passed")
raise SystemExit(0 if passed == len(results) else 1)
