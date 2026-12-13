# Firebase wiring (Android) — without committing google-services.json

## Why this file is not in git

`apps/mobile/google-services.json` carries the Firebase **Android API key**
(`AIza…`). The key ships inside every installed APK by design — it is a client
identifier, not a server credential — but external secret scanners
(GitGuardian, GitHub secret scanning, gitleaks default rules) flag any
`AIza…` key found in a public repository, and each flag costs the team a
security-review round-trip. The file is therefore **untracked** since the
GitGuardian incident of 2026-12-10.

## What still requires it

`expo prebuild` (via `plugins/with-google-services.js`) copies the file into
the generated Android project and injects the `com.google.gms.google-services`
Gradle plugin, and `scripts/apk_release_gate.py` verifies the baked
`google_app_id` resources on every release build. The APK pipeline cannot
build without it — by explicit owner directive the release gate fails loudly.

## How to restore it

**CI (mobile-apk.yml, the normal path):**

1. Take the real `google-services.json` (owner-provisioned 2026-12-07,
   Firebase console project `easyshopai`, Android package `easyshop.ai`).
2. `base64 google-services.json | pbcopy` (or pipe to a file) and add the
   output as the repository secret `GOOGLE_SERVICES_JSON_B64`
   (Settings → Secrets and variables → Actions).
3. `mobile-apk.yml` restores and JSON-validates the file automatically before
   prebuild.

**Local development:**

1. `cp apps/mobile/google-services.example.json apps/mobile/google-services.json`
2. Fill in the real values from the Firebase console
   (Project settings → General → Your apps → Android `easyshop.ai`).
3. The file stays untracked — `.gitignore` covers it.

## Console-side hardening (the actual leak fix)

Removing the file from the repo does not remove it from git history, and an
Android API key is extractable from any APK anyway. The real mitigation, in
Google Cloud Console → APIs & Services → Credentials → the Android key:

1. **Application restrictions** → Android apps → add package name
   `easyshop.ai` + the release SHA-1 fingerprint.
2. **API restrictions** → limit to the APIs Firebase actually uses
   (Firebase Installations, Firebase Cloud Messaging, Firebase Auth).
3. If the project was ever exposed without restrictions: **rotate** the key
   (create a new Android key, update `google-services.json`, delete the old
   one) and mark the GitGuardian finding resolved.

Until the key is restricted, treat the GitGuardian finding as a known,
documented, low-risk exposure — not as a leak of a server-side secret.
