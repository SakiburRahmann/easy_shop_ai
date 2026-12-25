#!/usr/bin/env python3
"""QA-06 Charter §10 telemetry — Lighthouse + lab Core Web Vitals on key pages.

Runs Lighthouse (mobile form factor, simulated throttling — the §10 "mobile,
throttled" contract) against the production web deploy on the three key
surfaces (home, marketplace /stores, a real product PDP resolved live from
the API), evaluates the Charter §10 budgets, renders a $GITHUB_STEP_SUMMARY
markdown table and archives the raw JSON reports for artifacts.

Budgets (Charter §10 — "initial budgets; may only be tightened"):
  Performance >= 0.85, Accessibility >= 0.95, Best Practices >= 0.95, SEO >= 0.95
  LCP <= 2.5s, CLS <= 0.1, TBT <= 200ms.
TBT is the LAB PROXY for the INP budget: INP is a field metric (CrUX) and
Lighthouse cannot measure it in a lab run; the summary labels it as such so
nobody mistakes TBT for INP itself.

Gate policy mirrors EVALS_HARD_GATE (e2e-qa.yml): while the repo variable
LIGHTHOUSE_HARD_GATE is unset, every breach is an informational ::warning::
and the run stays green; setting LIGHTHOUSE_HARD_GATE=true flips the same
breaches to hard failures. Merging this therefore changes nothing
operationally until the owner/leads flip the variable — the same activation
protocol the AI-evals gate uses.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import urllib.request

API_BASE = os.environ.get("API_BASE", "https://easyshop-api.easyshop-api.workers.dev/api/v1")
WEB_BASE = os.environ.get("WEB_BASE", "https://easyshopai.pages.dev").rstrip("/")
OUT_DIR = os.environ.get("OUT_DIR", "lighthouse-reports")
LH_VERSION = os.environ.get("LH_VERSION", "13.9.1")
HARD_GATE = os.environ.get("LIGHTHOUSE_HARD_GATE", "").strip().lower() == "true"
UA = "EasyShopQA/1.0 (charter-s10-telemetry)"

# Charter §10 budgets (may only be tightened).
BUDGETS = {
    "performance": 0.85,
    "accessibility": 0.95,
    "best-practices": 0.95,
    "seo": 0.95,
}
CWV_BUDGETS = {  # numericValue units: ms / unitless / ms
    "largest-contentful-paint": ("LCP", 2500.0, "<= 2.5s"),
    "cumulative-layout-shift": ("CLS", 0.1, "<= 0.1"),
    "total-blocking-time": ("TBT (lab proxy for INP)", 200.0, "<= 200ms"),
}


def api_slug() -> str:
    """Resolve one real product slug from the live API (a PDP on a made-up
    slug would 404 — QA-05 taught how visible that is)."""
    req = urllib.request.Request(f"{API_BASE}/products?limit=1", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        payload = json.load(resp)
    data = payload.get("data") or []
    slug = (data[0] or {}).get("slug") if isinstance(data, list) and data else None
    if not slug:
        raise RuntimeError("could not resolve a real product slug from /products?limit=1")
    return str(slug)


def find_chrome() -> str:
    # CHROME_PATH is the Lighthouse convention — honor it first (the CI runner
    # has Chrome preinstalled on PATH; local runs can point CHROME_PATH at any
    # binary, e.g. a @puppeteer/browsers download).
    pre = os.environ.get("CHROME_PATH", "").strip()
    if pre and os.path.isfile(pre):
        return pre
    for name in ("google-chrome-stable", "google-chrome", "chromium", "chromium-browser"):
        path = shutil.which(name)
        if path:
            return path
    raise RuntimeError("no Chrome/Chromium binary found for Lighthouse")


def run_lighthouse(url: str, out_path: str, chrome: str) -> None:
    cmd = [
        "npx", "--yes", f"lighthouse@{LH_VERSION}", url,
        "--form-factor=mobile",
        "--throttling-method=simulate",
        "--only-categories=performance,accessibility,best-practices,seo",
        "--output=json", f"--output-path={out_path}",
        f"--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage",
        "--max-wait-for-load=45000",
        "--quiet",
    ]
    env = dict(os.environ, CHROME_PATH=chrome)
    subprocess.run(cmd, check=True, timeout=240, env=env,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def evaluate() -> tuple[list[dict], list[str]]:
    chrome = find_chrome()
    slug = api_slug()
    pages = ["/", "/stores", f"/product/{slug}"]
    os.makedirs(OUT_DIR, exist_ok=True)

    rows: list[dict] = []
    breaches: list[str] = []
    for page in pages:
        name = "home" if page == "/" else page.strip("/").replace("/", "-")
        out = os.path.join(OUT_DIR, f"{name}.json")
        run_lighthouse(WEB_BASE + page, out, chrome)
        with open(out, encoding="utf-8") as fh:
            report = json.load(fh)

        cats = report.get("categories", {})
        audits = report.get("audits", {})
        row: dict = {"page": page}
        for cat, floor in BUDGETS.items():
            score = (cats.get(cat) or {}).get("score")
            if score is None:
                breaches.append(f"{page}: category {cat} produced no score (report error)")
                row[cat] = None
            else:
                row[cat] = score
                if score < floor:
                    breaches.append(
                        f"{page}: {cat} {score:.2f} < §10 floor {floor:.2f}")
        for audit_id, (label, cap, human) in CWV_BUDGETS.items():
            value = (audits.get(audit_id) or {}).get("numericValue")
            if value is None:
                breaches.append(f"{page}: audit {audit_id} missing")
                row[audit_id] = None
            else:
                row[audit_id] = value
                if value > cap:
                    shown = f"{value:.3f}" if audit_id == "cumulative-layout-shift" \
                        else f"{value:.0f}ms"
                    breaches.append(
                        f"{page}: {label} {shown} exceeds §10 cap {human}")
        rows.append(row)
    return rows, breaches


def pct(score):
    return "—" if score is None else f"{score * 100:.0f}"


def cwv_fmt(value, audit_id):
    if value is None:
        return "—"
    if audit_id == "cumulative-layout-shift":
        return f"{value:.3f}"
    return f"{value / 1000:.2f}s"


def summary(rows: list[dict], breaches: list[str]) -> str:
    lines = [
        "## Charter §10 telemetry — Lighthouse (mobile, throttled) + lab CWV",
        "",
        "Budgets: Performance ≥ 85 · Accessibility ≥ 95 · Best Practices ≥ 95 · "
        "SEO ≥ 95 · LCP ≤ 2.5s · CLS ≤ 0.1 · TBT ≤ 200ms.",
        "",
        "| Page | Perf | A11y | BP | SEO | LCP | CLS | TBT |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for row in rows:
        lines.append(
            f"| `{row['page']}` | {pct(row['performance'])} | {pct(row['accessibility'])} "
            f"| {pct(row['best-practices'])} | {pct(row['seo'])} "
            f"| {cwv_fmt(row['largest-contentful-paint'], 'largest-contentful-paint')} "
            f"| {cwv_fmt(row['cumulative-layout-shift'], 'cumulative-layout-shift')} "
            f"| {cwv_fmt(row['total-blocking-time'], 'total-blocking-time')} |"
        )
    lines += [
        "",
        "_TBT is the lab proxy for the §10 INP budget — INP is a field (CrUX) "
        "metric and cannot be measured in a Lighthouse lab run._",
    ]
    if breaches:
        lines += ["", "**§10 budget breaches:**", ""]
        lines += [f"- {b}" for b in breaches]
        mode = "HARD GATE (LIGHTHOUSE_HARD_GATE=true) — run FAILS" if HARD_GATE \
            else "informational mode (set repo variable LIGHTHOUSE_HARD_GATE=true to enforce)"
        lines += ["", f"Gate mode: {mode}."]
    else:
        lines += ["", "**All §10 budgets met on all key pages.**"]
    return "\n".join(lines)


def main() -> int:
    try:
        rows, breaches = evaluate()
    except Exception as exc:  # probe/harness failure — report honestly
        msg = f"§10 telemetry harness failed: {type(exc).__name__}: {exc}"
        print(f"::warning::{msg}")
        if "GITHUB_STEP_SUMMARY" in os.environ:
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as fh:
                fh.write(f"## Charter §10 telemetry\n\n{msg}\n")
        return 1 if HARD_GATE else 0

    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as fh:
            fh.write(summary(rows, breaches) + "\n")
    print(summary(rows, breaches))

    for breach in breaches:
        print(f"::{'error' if HARD_GATE else 'warning'}::{breach}")
    if breaches and HARD_GATE:
        print(f"LIGHTHOUSE_HARD_GATE=true: {len(breaches)} §10 breach(es) — failing the run.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
