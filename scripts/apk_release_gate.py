#!/usr/bin/env python3
"""Mobile APK release gate — structural launch-correctness checks.

Runs against the built release APK BEFORE it is published to the
mobile-latest GitHub Release. Any failure aborts the workflow, so an APK
that structurally cannot launch never reaches users.

Origin: owner 2026-12-07 — "the app doesn't open... Don't guess things. run
the app in your own environment, see what's wrong, fix it then ship." The
published APK was verified by hand with exactly these checks (maintainer
forensics); this script makes them a permanent release requirement.

Checks (fail-fast, each prints PASS/FAIL):
  1. AndroidManifest package is the expected application id
     (easyshop.ai) — a mismatch breaks the Firebase google-services
     plugin ("No matching client found") at build time and identity at
     runtime.
  2. easyshop.ai.MainApplication / MainActivity exist in dex (dex stores
     classes as Lpkg/Name;), and NO stale com.easyshop.ai classes remain.
  3. Firebase resources baked: google_app_id value with the owner's
     Firebase project number 1:147380993895 (google-services gradle plugin
     ran) — its absence means the FirebaseInitProvider auto-init dies and
     the process crashes within milliseconds of launch (the 02:12 APK
     failure mode).
  4. FirebaseInitProvider and FirebaseMessagingService declared in the
     manifest.
  5. JS bundle carries non-empty baked env: Supabase project URL and API
     origin (empty-string EXPO_PUBLIC_* values produce a blank-screen/
     dead-app release even when the build "succeeds").
"""

import re
import sys
import zipfile

EXPECTED_PACKAGE = 'easyshop.ai'
FIREBASE_PROJECT_NUMBER = '147380993895'
REQUIRED_BUNDLE_MARKS = (
    'supabase.co',
    'pages.dev',
)


def fail(msg: str) -> None:
    print(f'APK GATE FAIL: {msg}')
    sys.exit(1)


def main() -> None:
    apk_path = sys.argv[1]
    z = zipfile.ZipFile(apk_path)

    man = z.read('AndroidManifest.xml')
    manifest_text = man.decode('utf-16-le', errors='ignore')

    # 1. application id
    tokens = set(re.findall(r'[\x20-\x7e]{4,}', manifest_text))
    if f'{EXPECTED_PACKAGE}.MainActivity' not in tokens:
        fail(f'manifest does not reference {EXPECTED_PACKAGE}.MainActivity — wrong application id?')
    print(f'PASS manifest references {EXPECTED_PACKAGE}.MainActivity')

    # 2. entry-point classes in dex (L-form), no stale com.* classes
    dexes = {n: z.read(n) for n in z.namelist() if n.endswith('.dex')}
    for cls in (f'L{EXPECTED_PACKAGE.replace(".", "/")}/MainApplication;',
                f'L{EXPECTED_PACKAGE.replace(".", "/")}/MainActivity;'):
        if not any(cls.encode() in d for d in dexes.values()):
            fail(f'entry-point class {cls} missing from all dex files')
    print('PASS entry-point classes present in dex')
    stale = any(b'Lcom/easyshop/ai/' in d for d in dexes.values())
    if stale:
        fail('stale com.easyshop.ai classes remain in dex (mixed old/new build)')
    print('PASS no stale com.easyshop.ai classes')

    # 3. Firebase resources baked (google-services plugin output)
    arsc = z.read('resources.arsc')
    if FIREBASE_PROJECT_NUMBER.encode() not in arsc:
        fail('google_app_id value missing from resources.arsc — google-services plugin did not run; FirebaseInitProvider would crash at launch')
    print('PASS Firebase google_app_id resources baked')

    # 4. Firebase provider/service declared
    if 'FirebaseInitProvider' not in manifest_text:
        fail('FirebaseInitProvider missing from merged manifest')
    print('PASS FirebaseInitProvider declared')
    if 'FirebaseMessagingService' not in manifest_text:
        fail('FirebaseMessagingService missing from merged manifest — push dead')
    print('PASS FirebaseMessagingService declared')

    # 5. JS bundle env values
    bundles = [n for n in z.namelist() if n.endswith('index.android.bundle')]
    if not bundles:
        fail('index.android.bundle missing from APK assets')
    bundle = z.read(bundles[0])
    for mark in REQUIRED_BUNDLE_MARKS:
        if mark.encode() not in bundle:
            fail(f'JS bundle missing baked value containing "{mark}" — EXPO_PUBLIC_* env was empty at build time')
    print('PASS JS bundle carries real baked env values')

    print('APK GATE: ALL CHECKS PASSED')


if __name__ == '__main__':
    main()
