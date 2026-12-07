#!/usr/bin/env python3
"""Rate-limit burst probe (maintainer security work) — CONCLUSIVE from a CI runner.

Rationale: the Worker's authoritative limiter is a Durable Object keyed by
(bucket, client IP). Probing it from a rotating-IP vantage (agent sandboxes)
distributes the burst across keys and can never trip the limit, so the
result is inconclusive by construction. GitHub Actions runners present ONE
stable egress IP for the job, so a controlled burst here is a real test of
the DO limiter in production.

Flow (all rows tagged with a run-unique [qa:<id>] marker, throwaway store,
cleanup at the end):
  1. password-grant login with the QA account (same convention as
     qa_api_e2e.py);
  2. create a throwaway store `[qa:rlp:<id>]`;
  3. burst 14 lead submissions (limit is 10/min per IP per limiters.ts);
  4. expect ~10x 201 then at least one 429; report the exact code sequence;
  5. best-effort delete the throwaway store.

Exit 0 when the limiter tripped, 1 when the burst sailed through
(that would mean the DO limiter is degraded in production — page the lane).

Env: BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, QA_EMAIL, QA_PASSWORD
(same inputs as e2e-qa.yml).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("BASE_URL", "https://easyshop-api.easyshop-api.workers.dev/api/v1")
SB_URL = os.environ.get("SUPABASE_URL", "").rstrip("/").removesuffix("/rest/v1")
SB_ANON = os.environ.get("SUPABASE_ANON_KEY", "") or os.environ.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
QA_EMAIL = os.environ.get("QA_EMAIL", "")
QA_PASSWORD = os.environ.get("QA_PASSWORD", "")

RUN = str(int(time.time()))
MARK = f"[qa:rlp:{RUN}]"


def http(method, url, token=None, payload=None, extra=None, timeout=25, full=False):
    h = {"apikey": SB_ANON, "Content-Type": "application/json", "User-Agent": f"qa-rlp-{RUN}"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    if extra:
        h.update(extra)
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, headers=h, data=data, method=method)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            b = resp.read().decode("utf-8", "ignore")
            return resp.status, b if full else b[:400]
    except urllib.error.HTTPError as e:
        b = e.read().decode("utf-8", "ignore")
        return e.code, b if full else b[:400]
    except Exception as e:
        return 0, str(e)[:200]


def login():
    if not (SB_URL and SB_ANON and QA_EMAIL and QA_PASSWORD):
        print("SKIP: missing SUPABASE_URL/ANON/ QA credentials (run via e2e-qa.yml)")
        sys.exit(2)
    st, body = http("POST", f"{SB_URL}/auth/v1/token?grant_type=password",
                    payload={"email": QA_EMAIL, "password": QA_PASSWORD}, full=True)
    if st != 200:
        print(f"SKIP: QA login failed HTTP {st}: {body[:160]}")
        sys.exit(2)
    return json.loads(body)["access_token"]


def main():
    token = login()
    print("login: ok")

    slug = f"qa-rlp-{RUN}"
    st, body = http("POST", f"{BASE}/stores", token=token,
                    payload={"name": f"QA RateLimit Probe {MARK}", "slug": slug,
                             "tagline": "rate limiter verification",
                             "description": f"Created by automated QA suite. {MARK}",
                             "categoryId": "pets", "subcategoryId": "pet-store-supplies",
                             "currency": "USD"})
    print(f"throwaway store {slug}: HTTP {st}")
    if st not in (200, 201):
        print(f"cannot create store; aborting probe (no side effects). body: {body[:240]}")
        sys.exit(2)

    print(f"bursting 14 lead submissions (limit 10/min) against /stores/{slug}/leads ...")
    codes = []
    for i in range(14):
        st, body = http("POST", f"{BASE}/stores/{slug}/leads",
                        payload={"name": f"RL Probe {MARK}", "email": f"rlp{i}@easyshopai.test",
                                 "message": f"rate limiter verification {MARK}"})
        codes.append(st)

    print("codes:", codes)
    n201 = codes.count(201) + codes.count(200)
    n429 = codes.count(429)
    verdict = n201 <= 10 and n429 >= 1
    print(f"verdict: {'LIMITER ACTIVE' if verdict else 'LIMITER BYPASSED'} "
          f"(allowed {n201}, throttled {n429})")

    # best-effort cleanup: delete the throwaway store
    st, body = http("GET", f"{BASE}/stores/{slug}")
    store_id = ""
    try:
        store_id = json.loads(body).get("data", {}).get("id", "")
    except Exception:
        pass
    if store_id:
        st, _ = http("DELETE", f"{BASE}/stores/{store_id}", token=token)
        print(f"cleanup: store delete HTTP {st}")

    report = {"run": RUN, "codes": codes, "allowed": n201, "throttled": n429,
              "verdict": "LIMITER ACTIVE" if verdict else "LIMITER BYPASSED"}
    with open("scripts/e2e/qa_rate_limit_report.json", "w") as f:
        json.dump(report, f, indent=2)
    sys.exit(0 if verdict else 1)


if __name__ == "__main__":
    main()
