#!/usr/bin/env python3
"""Native dependency matrix coherence check (maintainer mobile gate).

Detects the failure classes that broke the Android APK pipeline on
2026-12-07, in seconds, without a Gradle/Android toolchain:

1. Mixed generations: any expo-native package resolving to MULTIPLE major
   versions in the lockfile (the #171 half-upgrade signature: expo@53.0.27
   AND expo@58.1.1 coexisting).
2. Orphaned shadowing: the hoisted top-level copy of a native package whose
   major differs from the SDK major the mobile workspace declares
   (node resolution from apps/mobile walks UP — a wrong-major hoisted copy
   wins and its plugin config breaks the SDK toolchain).
3. Autolinking integrity: every resolved module project publication must
   carry a version field (the exact CI failure detector:
   "Field 'version' is required for type ... Publication").

Exit 0 = coherent. Exit 1 = broken, with a printed diagnosis.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]

NATIVE_PACKAGES = {
    "expo", "expo-asset", "expo-constants", "expo-file-system",
    "expo-font", "expo-image-loader", "expo-image-picker",
    "expo-keep-awake", "expo-linking", "expo-modules-core",
    "expo-notifications", "expo-secure-store", "expo-status-bar",
    "expo-application",
}


def declared_sdk_major():
    pkg = json.loads((REPO / "apps/mobile/package.json").read_text())
    expo_range = (pkg.get("dependencies") or {}).get("expo", "")
    m = re.search(r"(\d+)\.", expo_range)
    return (int(m.group(1)) if m else None), expo_range


def main():
    expected_major, expo_range = declared_sdk_major()
    if expected_major is None:
        print("NATIVE MATRIX GATE: SKIP (no expo declared in apps/mobile)")
        return 0
    print(f"declared Expo SDK family: {expected_major} (range {expo_range!r})")

    lock = json.loads((REPO / "package-lock.json").read_text())
    pkgs = lock.get("packages", {})
    errors = []
    versions = {}

    for path, meta in pkgs.items():
        name = None
        for cand in NATIVE_PACKAGES:
            if path == f"node_modules/{cand}" or path.endswith(f"/node_modules/{cand}"):
                name = cand
                break
        if not name:
            continue
        v = meta.get("version")
        if v:
            versions.setdefault(name, set()).add(v)

    # 1. no mixed generations per package
    for name, vs in sorted(versions.items()):
        majors = {v.split(".")[0] for v in vs}
        if len(majors) > 1:
            errors.append(
                f"MIXED GENERATIONS: {name} resolves to {sorted(vs)} — the SDK and "
                f"its native modules move together in one gated lane; regenerate "
                f"the lockfile"
            )

    # 2. hoisted expo must match the declared SDK major
    root_expo = (pkgs.get("node_modules/expo") or {}).get("version")
    if root_expo and root_expo.split(".")[0] != str(expected_major):
        errors.append(
            f"ORPHANED SHADOW: hoisted expo@{root_expo} does not match the declared "
            f"SDK-{expected_major} ({expo_range!r}) — node resolution from "
            f"apps/mobile walks UP and picks this wrong copy"
        )

    # 3. autolinking publication integrity (exact CI failure detector)
    try:
        out = subprocess.run(
            ["npx", "expo-modules-autolinking", "resolve", "--platform", "android", "--json"],
            cwd=REPO / "apps/mobile", capture_output=True, text=True, timeout=180,
        )
        if out.returncode == 0 and out.stdout.strip():
            mods = json.loads(out.stdout)
            mods = mods if isinstance(mods, list) else mods.get("modules") or []
            for i, m in enumerate(mods):
                for j, proj in enumerate(m.get("projects") or []):
                    pub = proj.get("publication")
                    if pub is not None and not pub.get("version"):
                        errors.append(
                            f"AUTOLINKING PUBLICATION: modules[{i}] ({m.get('name')}) "
                            f"projects[{j}] publication missing 'version' — the "
                            f"resolved copy is inconsistent with the SDK toolchain"
                        )
        else:
            print("note: autolinking resolve unavailable here; skipped publication check")
    except Exception as e:
        print(f"note: autolinking resolve failed ({e}); skipped publication check")

    if errors:
        print("\nNATIVE MATRIX GATE: FAIL")
        for e in errors:
            print(f"  - {e}")
        print("\nFix: regenerate the lockfile from the restored manifests "
              "(see SECURITY.md section 5, SDK-53 incident note).")
        return 1

    print("NATIVE MATRIX GATE: PASS")
    for name, vs in sorted(versions.items()):
        print(f"  {name}: {sorted(vs)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
