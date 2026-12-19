#!/usr/bin/env python3
"""Design-system prohibition gate (RFC 005; DESIGN_LANGUAGE.md section 2
"Hard prohibitions" — the slop guard for the owner-directed full redesign).

Three tiers:
  1. HARD FAIL — purple/indigo/violet/fuchsia Tailwind color classes anywhere
     in web/mobile src; emoji-as-icons in JSX text (the 2026-12-06 purge held
     these at zero; any occurrence is a NEW violation); fake-liveness
     animations (`animate-ping`) in runtime source — the owner's 2026-12-18
     AI-slop directive ("heartbeat and dot blinking symbols showing live"):
     blinking/pinging halo dots read as fake activity even when the underlying
     count is real, so status dots must be static color states. Loading
     skeletons (`animate-pulse`) are placeholders, not liveness claims, and
     stay allowed; honest processing indicators (the AI widget's typing dots)
     are a custom CSS class, not Tailwind `animate-*`, and stay allowed.
  2. FAIL beyond allowlist — bg-gradient-to-* classes. Image-overlay and
     hairline-divider gradients are legitimate editorial patterns; every
     currently-approved site is listed in the config with its reason and the
     design lead's approval date. New uses fail until added BY the design lane.
  3. FAIL on growth — raw 6-digit hex colors outside the token homes
     (globals.css, theme.ts, lib/templates/presets.ts). The redesign burns
     the baseline down; growth past the baseline fails. Baseline is recorded
     in the config and may only decrease.

Usage: python3 scripts/ci/check_design_prohibitions.py
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
CONFIG = ROOT / "scripts/ci/design_prohibitions.json"

HEX_RE = re.compile(r"#[0-9a-fA-F]{6}\b")
PURPLE_RE = re.compile(
    r"\b(bg|text|border|ring|from|to|via|fill|stroke|shadow|outline|decoration|accent|caret|divide)"
    r"-(purple|indigo|violet|fuchsia)-[0-9]{2,3}\b"
)
GRADIENT_RE = re.compile(r"\bbg-gradient-to-[a-z]+\b")
# fake-liveness: the pulsing "live" halo dot (owner AI-slop directive
# 2026-12-18). Data-backed status must be a STATIC color state; a pinging
# halo is activity theater. Narrow class on purpose: animate-pulse skeletons
# and custom processing animations are legitimate.
PING_RE = re.compile(r"\banimate-ping\b")
# emoji-as-icons: TRUE emoji only (pictographs, flags, emoji-presentation
# chars). Typographic glyphs — ★ (2605), ✓ (2713), ✕ (2715), ○ (25CB) — are
# legitimate text symbols in ratings/status, not emoji, and are not flagged.
EMOJI_RE = re.compile(
    "[\U0001F300-\U0001FAFF\U0001F1E6-\U0001F1FF\u2705\u274C\u2764\u2764\uFE0F]"
)

HEX_ALLOWED_FILES = {
    "apps/web/src/app/globals.css",          # the web token home
    "apps/mobile/src/lib/theme.ts",          # the mobile token home
    "apps/web/src/lib/templates/presets.ts",  # curated AST template palettes
}
SCAN_DIRS = ["apps/web/src", "apps/mobile/src"]
TEST_RE = re.compile(r"\.test\.(ts|tsx)$")


def main():
    cfg = json.loads(CONFIG.read_text())
    failures = []
    tier1 = tier2 = tier3_hits = 0
    ping_hits = 0
    hex_total = 0

    for d in SCAN_DIRS:
        for f in (ROOT / d).rglob("*"):
            if f.suffix not in (".ts", ".tsx") or TEST_RE.search(f.name):
                continue
            rel = f.relative_to(ROOT).as_posix()
            text = f.read_text(encoding="utf-8", errors="replace")
            for i, line in enumerate(text.splitlines(), 1):
                if PURPLE_RE.search(line):
                    tier1 += 1
                    failures.append(f"TIER1 {rel}:{i} purple-family class: {PURPLE_RE.search(line).group(0)}")
                if EMOJI_RE.search(line) and "<" in text[max(0, text.find(line) - 200):]:
                    # only flag inside JSX-bearing component files, comments excluded
                    if "//" not in line.split("<")[0] and not line.strip().startswith(("*", "//")):
                        tier1 += 1
                        failures.append(f"TIER1 {rel}:{i} emoji-as-icon: {line.strip()[:60]}")
                if PING_RE.search(line):
                    ping_hits += 1
                    failures.append(
                        f"TIER1 {rel}:{i} fake-liveness animation (animate-ping) — owner AI-slop "
                        f"directive 2026-12-18: status dots are static color states"
                    )
                m = GRADIENT_RE.search(line)
                if m:
                    key = f"{rel}:{i}"
                    if key not in cfg["gradient_allowlist"]:
                        tier2 += 1
                        failures.append(f"TIER2 {key} bg-gradient without allowlist entry: {m.group(0)}")
                n_hex = len(HEX_RE.findall(line))
                if n_hex and rel not in HEX_ALLOWED_FILES:
                    hex_total += n_hex

    baseline = cfg["hex_baseline_outside_token_homes"]
    if hex_total > baseline:
        failures.append(
            f"TIER3 raw-hex count {hex_total} > baseline {baseline} (growth needs the design lane's "
            f"sign-off + a one-time baseline bump in the same PR, with the reason)"
        )

    print(f"tier1 purple/emoji violations: {tier1}")
    print(f"tier1 fake-liveness (animate-ping) violations: {ping_hits}")
    print(f"tier2 unlisted gradients: {tier2}")
    print(f"tier3 raw hex outside token homes: {hex_total} (baseline {baseline})")
    if failures:
        print("\nFAIL — design prohibitions:")
        for f in failures:
            print(" ", f)
        sys.exit(1)
    print("Design prohibitions: PASS")


if __name__ == "__main__":
    main()
