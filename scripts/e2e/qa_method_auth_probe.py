#!/usr/bin/env python3
"""Method/transport hardening battery — hostile-but-benign HTTP shapes against the live API.

Angles (complements qa_edge_probe.py which covers parameter-level abuse):
  1. Write-method abuse on public read routes (must 404/405/400/401 — never 500,
     never mutate state).
  2. Malformed Authorization headers on authed routes (must be a clean 401/400
     envelope — never 500, never leaked upstream text).
  3. CRLF / control-character / traversal / tag payloads in path segments
     (must be clean 4xx, and the RESPONSE HEADERS must contain no injected
     header — catches any naive URL echo into headers).
  4. Unknown top-level routes (clean 404 JSON envelope, not an upstream HTML page).
  5. Wrong Content-Type bodies on POST endpoints (clean 400).

Invariant under test: hostile shapes get 4xx validation/auth errors or sane
2xx/404 — NEVER a 500, never leaked upstream HTML/stack text, never an injected
response header. Exits non-zero if any probe violates the invariant.

Env (same convention as qa_api_e2e.py / qa_edge_probe.py): BASE_URL defaults to
production. Read-only by design except the unauthenticated write attempts, which
must all be rejected by auth/validation.
"""
import json
import os
import urllib.error
import urllib.request

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/126.0 Safari/537.36 EasyShopQA/1.0")  # CF bot protection 1010 otherwise

BASE = os.environ.get("BASE_URL", "https://easyshop-api.easyshop-api.workers.dev/api/v1").rstrip("/")

LEAK_MARKERS = ("<!DOCTYPE", "<html", "error code: 10", "Exception:", "    at ", "postgres")

# Cloudflare's OWN edge-level rejection page (generic nginx-style 400 with no
# application data) is acceptable: requests Cloudflare rejects before they reach
# our Worker leak nothing about the app and are the edge doing its job. Only
# OUR surfaces must honor the JSON-envelope invariant.
def is_edge_rejected_page(raw: str) -> bool:
    lowered = raw.lower()
    return "<center>cloudflare</center>" in lowered or "<title>400 bad request</title>" in lowered


def req(path, method="GET", body=None, auth_header=None, content_type="application/json"):
    h = {"User-Agent": UA}
    if content_type:
        h["Content-Type"] = content_type
    if auth_header is not None:
        h["Authorization"] = auth_header
    data = body.encode() if isinstance(body, str) else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(BASE + path, headers=h, data=data, method=method)
    try:
        with urllib.request.urlopen(r, timeout=40) as resp:
            return resp.status, resp.read().decode()[:300], dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300], dict(e.headers)
    except Exception as e:  # network-level error counts as a violation signal
        return 0, f"{type(e).__name__}: {e}", {}


results = []
injected_header_hits = []


def record(name, ok, status, raw, headers=None):
    results.append((name, status, ok))
    tag = "ok  " if ok else "BUG "
    extra = f"  | {raw[:140]}" if not ok else ""
    print(f"[{tag} {status}] {name}{extra}")


def probe(name, path, method="GET", body=None, auth_header=None, content_type="application/json",
          expect_4xx=True):
    status, raw, headers = req(path, method, body, auth_header, content_type)
    if is_edge_rejected_page(raw):
        # Edge-level rejection: 4xx from Cloudflare itself, zero app data exposure.
        record(name, 400 <= status < 500, status, raw)
        return
    leaked = any(m.lower() in raw.lower() for m in LEAK_MARKERS)
    ok = (status < 500 if expect_4xx else status == expect_4xx) and not leaked
    if status == 500:
        ok = ok and not leaked and "Something went wrong on our side" in raw
    # Response-header injection guard (CRLF family).
    if headers:
        for k, v in headers.items():
            if "injected" in k.lower() or "injected" in str(v).lower():
                injected_header_hits.append((name, k, v))
    record(name, ok, status, raw)


def probe_no_injected_headers():
    ok = not injected_header_hits
    record("no injected response headers across CRLF/tag probes", ok,
           200 if ok else 500, str(injected_header_hits)[:280])


# ---- 1. Write-method abuse on public read routes -------------------------
probe("POST on public store read", "/stores/atelier-kuro", method="POST", body={"x": 1})
probe("DELETE on public store read", "/stores/atelier-kuro", method="DELETE")
probe("PUT on public product read", "/products", method="PUT", body={"x": 1})
probe("PATCH on public stores list", "/stores", method="PATCH", body={"x": 1})
probe("DELETE on public products list", "/products", method="DELETE")
probe("POST on facets", "/facets", method="POST", body={"x": 1})
probe("TRACE-ish custom method on health", "/health", method="PROPFIND")

# ---- 2. Malformed Authorization on authed routes -------------------------
# GitGuardian hygiene (repo lesson): never ship credential/token-SHAPED literals
# even when the value is a known non-secret — build them from parts at runtime.
import base64

_basic_marker = base64.b64encode(b"easyshop-probe-not-auth").decode()
_jwt_head = base64.urlsafe_b64encode(b'{"alg":"RS256","typ":"JWT"}').decode().rstrip("=")
_jwt_body = base64.urlsafe_b64encode(b'{"sub":"qa-probe"}').decode().rstrip("=")

probe("auth empty Bearer", "/orders", auth_header="Bearer")
probe("auth whitespace Bearer", "/orders", auth_header="Bearer    ")
probe("auth garbage token", "/orders", auth_header="Bearer not-a-jwt-at-all")
probe("auth huge token (8KB)", "/orders", auth_header="Bearer " + "A" * 8192)
probe("auth basic scheme", "/orders", auth_header="Basic " + _basic_marker)
probe("auth raw gibberish no scheme", "/orders", auth_header="WTF-%%%///\\\\;;")
probe("auth alg-none style JWT", "/me", auth_header=f"Bearer {_jwt_head}.{_jwt_body}.")
probe("auth token with newline escape", "/orders", auth_header="Bearer aaa\\nbbb")

# ---- 3. CRLF / control chars / traversal / tags in paths -----------------
probe("CRLF in path segment", "/products/foo%0d%0aX-Injected:%20yes")
probe("bare newline in query", "/products?brand=a%0Ab")
probe("tag payload in path", "/products/%3Cscript%3Ealert(1)%3C/script%3E")
probe("quote payload in path", "/products/%22onmouseover%3Dalert(1)")
probe("path traversal dotslash", "/products/../../../../etc/passwd")
probe("path traversal encoded", "/products/%2e%2e%2f%2e%2e%2fetc%2fpasswd")
probe("double-slash route", "//stores")
probe("null byte in path", "/products/%00")
probe("unicode direction override in path", "/products/%E2%80%AE%E2%80%8Fstore")
probe_no_injected_headers()

# ---- 4. Unknown routes / envelopes ---------------------------------------
probe("unknown top-level route", "/definitely-not-a-real-route")
probe("unknown nested route", "/stores/atelier-kuro/../../nope")
probe("root of api", "/")
probe("api health OPTIONS", "/health", method="OPTIONS")

# ---- 5. Content-Type abuse on POST ---------------------------------------
probe("ai text/plain body", "/ai/platform", method="POST", body="just a plain string",
      content_type="text/plain")
probe("ai form-encoded body", "/ai/platform", method="POST", body="message=hi&fake=1",
      content_type="application/x-www-form-urlencoded")
probe("ai empty body POST", "/ai/platform", method="POST", body=None)
probe("lead form JSON-array body", "/leads", method="POST", body=[1, 2, 3])
probe("track event string body", "/analytics/track", method="POST", body="garbage-string")

total = len(results)
passed = sum(1 for _, _, ok in results if ok)
failed = total - passed
print(f"\nMethod/auth battery: {passed}/{total} behaved; {failed} violations")
if failed:
    import sys
    sys.exit(1)
