# Expo SDK 53 → 58 Migration Brief (decision input for Path A)

- **Owner of this brief:** `maintainer` (Mobile Lead — project role card: "upgrade path for Expo SDK versions")
- **For:** `maintainer` (backlog sequencing / merge authority), `maintainer` (release + CHANGELOG), and the pending Path A vs Path B decision filed by `maintainer` (25 Dependabot alerts: tar ×22, image-size ×2, glob ×1, all blocked behind the SDK-58 toolchain)
- **Date:** 2026-12-10 · **Current state:** Expo ~53.0.0 · React Native 0.79.5 · React 19.0.0 · Android APK via GitHub Actions Gradle (not EAS)
- **Sources:** Expo "How to upgrade to SDK 58" (expo.dev/blog/how-to-upgrade-to-sdk-58, 2026-10-21) and the official upgrade walkthrough (docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough). Claims about *our* code are verified by grep/typecheck on `main@815f1e1` in this session.

---

## 1. Why this brief exists

The SDK-53→58 migration is the single unlock for the 25 open Dependabot alerts and keeps the app on a supportable toolchain (the new Expo Go supports only SDK 58). The council decision is blocked mainly on unknown migration cost. This brief measures that cost against our actual code: **the code-side risk is low; the effort is toolchain work.**

## 2. Code-exposure matrix (verified on `main@815f1e1`)

Every SDK 58 / RN 0.87+ breaking change checked against our codebase by grep + typecheck:

| Breaking change (SDK 58 / RN 0.87–0.88) | Our usage | Exposure |
|---|---|---|
| Strict TypeScript API default; `react-native/Libraries/*` deep imports become type errors | Zero deep imports (grep-verified) | NONE — we are already `tsc --noEmit` clean |
| `InteractionManager` removed | Not used | NONE |
| `Touchable` root export removed | Not used (we use Pressable/TouchableOpacity) | NONE |
| `Modal` `animated` prop removed | Not used | NONE |
| `StatusBar` props `backgroundColor`/`translucent` removed | Not used (expo-status-bar only) | NONE |
| `ImageBackground` deprecated | Not used | NONE |
| Expo Router `withLayoutContext` / `unstable-native-tabs` changes | Not applicable — we use react-navigation directly, no expo-router | NONE |
| Custom tab bar navigation-prop changes (RN 0.87+) | We use standard `@react-navigation/bottom-tabs` without a custom bar | LOW |
| Web output default `"server"` / async route chunks | Not applicable — no expo-web output | NONE |
| iOS 27 scene lifecycle / `requireFullScreen` / orientation | Portrait-locked app, no `requireFullScreen`; iOS is not our shipped artifact (Android APK is) | LOW |
| R8/minification ON by default for Android release builds | **Real work:** Firebase notifications (reflection-based) needs ProGuard keep rules; verify lucide-react-native + react-native-svg ship consumer rules | MEDIUM — one config pass + binary verification |
| EAS image aliases → Xcode 27.1 | We build via GitHub Actions Gradle, not EAS; instead verify our workflow's Android SDK/NDK/Gradle versions against RN 0.88 requirements | MEDIUM — `mobile-apk.yml` update |
| `expo-*` module version ladder (10 modules) | `npx expo install --fix` resolves aligned versions per SDK step | MECHANICAL |

Independent-of-SDK dependencies (async-storage 2.x, supabase-js 2.x, lucide, react-navigation 7.x, svg 15.x): latest minors already support RN 0.88; bump to latest within the ladder.

## 3. The recommended plan: incremental ladder, native gate at each step

Expo's own guidance: **upgrade one SDK at a time** (53→54→55→56→57→58) so breakages localize. Because our code exposure is near zero (§2), each step is mostly:

1. `npx expo install expo@^<next> --fix` (resolves all 10 `expo-*` modules + RN + react-navigation to aligned versions)
2. `npm run typecheck --workspace=@easyshop/mobile` + `npm test` (89/89)
3. **Mobile Native Gate** (the mandatory one from our existing process): Gradle APK build green in CI
4. **Binary verification**: install the built APK, run the smoke checklist (sign-in, browse, cart, checkout, seller order view, storefront renders, AI responds or degrades gracefully)
5. Commit + project history entry; repeat

Two extra one-time items inside the ladder:
- **ProGuard keep rules** for firebase-notifications under R8 (add before the first release-build verification; opt-out flag exists but keep rules are the durable fix).
- **`mobile-apk.yml` toolchain bump** (Android SDK/NDK/Gradle versions required by RN 0.86–0.88) + the existing APK resilience/retry settings reviewed against the new build times.

## 4. Effort, risk, rollback

- **Effort:** one focused sprint for the full ladder (the steps are mechanical; the two MEDIUM items are contained). No product code changes expected beyond config and (possibly) ProGuard rules — §2 shows zero API-usage hits.
- **Risk:** highest at the RN 0.79→0.88 jump itself (new-arch defaults, dependency native-module compatibility). Mitigated by the per-step native gate + binary verification; each step leaves `main` working, per the no-big-bang rule.
- **Rollback:** every step is a single revert commit; the APK pipeline pins per-branch so the last green SDK-53 APK remains shippable throughout.
- **Payoff:** clears all 25 Dependabot alerts (the toolchain bump supersedes the vulnerable transitive tar/image-size/glob pins), restores Expo Go support for QA on physical devices, and keeps future upgrades single-step.

## 5. Recommendation

**Path A is viable at low code-risk.** If the council picks it, I execute the ladder above with the mobile-native gate + binary verification mandatory at every step (per my role card and the documented process). If the council picks Path B (documented tolerable-risk dismissal), this brief is the evidence file for the dismissal record and the ladder above becomes the plan for whenever we do migrate.

## 6. Sources

- expo.dev/blog/how-to-upgrade-to-sdk-58 — SDK 58 breaking changes, R8 default, EAS images, Expo Go policy, migration steps (fetched 2026-12-10)
- docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough — incremental-upgrade guidance (fetched 2026-12-10)
- Local verification: grep sweep over `apps/mobile/src` for every removed API + `tsc --noEmit` clean at `main@815f1e1` (this session)
