/**
 * Expo config plugin: wires the owner-provisioned Firebase project
 * (google-services.json, Firebase console project `easyshopai`, Android
 * package `easyshop.ai`) into every `expo prebuild` run.
 *
 * Why (owner 2026-12-07 02:44: uploaded google-services.json + Firebase
 * console instructions): expo prebuild --clean wipes android/ on every build,
 * so the JSON file and the google-services Gradle plugin must be applied as
 * config mods, exactly per the console instructions (plugin 4.6.0):
 *   1. android/app/google-services.json — copied via a dangerous mod.
 *   2. root build file — google-services classpath / `apply false` marker.
 *   3. app build file — apply the google-services plugin.
 *
 * IMPORTANT (bug fixed in this revision): Expo 58's prebuild generates
 * GROOVY build files (build.gradle with a `buildscript {}` block + `apply
 * plugin:` lines), NOT Kotlin DSL with a `plugins {}` block. The previous
 * revision injected a `plugins { id(...) }` snippet guarded by a
 * `^plugins\s*{` regex that never matched a Groovy file — the injection
 * silently no-oped and the APK shipped with the JSON but WITHOUT the plugin,
 * reproducing the exact launch crash we were fixing (verified locally by
 * running `expo prebuild --platform android --clean` and grepping the
 * generated files; owner 03:0x directive: "Don't guess things"). This
 * revision handles BOTH DSL shapes:
 *   - Groovy root: `classpath "com.google.gms:google-services:4.6.0"` inside
 *     buildscript.dependencies.
 *   - Groovy app: `apply plugin: "com.google.gms.google-services"`.
 *   - Kotlin root/app: plugins-block snippets (kept for future SDKs).
 *
 * The google-services plugin only generates resources (google_app_id etc.)
 * for firebase-messaging (pulled in by expo-notifications); it does NOT
 * initialize Firebase at runtime. This replaces
 * plugins/with-firebase-init-removed.js, whose manifest-level removal of
 * FirebaseInitProvider was the interim crash fix while no Firebase project
 * existed. push.ts stays lazily guarded either way.
 */
const { withProjectBuildGradle, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const KTS_ROOT_SNIPPET = `plugins {
    id("com.google.gms.google-services") version "4.6.0" apply false`;
const KTS_APP_SNIPPET = `plugins {
    id("com.google.gms.google-services")`;
const GROOVY_ROOT_MARKER = 'com.google.gms:google-services:4.6.0';
const GROOVY_ROOT_SNIPPET = `        classpath('com.google.gms:google-services:4.6.0')`;
const GROOVY_APP_SNIPPET = `apply plugin: "com.google.gms.google-services"`;

function injectGroovyClasspath(contents) {
  // Groovy root build.gradle: buildscript { dependencies { classpath(...) } }
  if (contents.includes(GROOVY_ROOT_MARKER)) return contents;
  return contents.replace(
    /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/,
    `$1\n${GROOVY_ROOT_SNIPPET}`,
  );
}

function injectGroovyApply(contents) {
  // Groovy app build.gradle: top-level `apply plugin:` lines.
  if (contents.includes('com.google.gms.google-services')) return contents;
  return contents.replace(
    /^(apply plugin:\s*["']com\.facebook\.react["']\s*)$/m,
    `$1\n${GROOVY_APP_SNIPPET}`,
  );
}

function withGoogleServices(config) {
  config = withDangerousMod(config, [
    'android',
    (config) => {
      const src = path.join(config.modRequest.projectRoot, 'google-services.json');
      const dest = path.join(config.modRequest.platformProjectRoot, 'app', 'google-services.json');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      return config;
    },
  ]);

  config = withProjectBuildGradle(config, (config) => {
    const c = config.modResults.contents;
    if (c.includes('com.google.gms.google-services')) return config;
    if (/^plugins\s*\{/m.test(c)) {
      // Kotlin DSL (or a Groovy file that already has a plugins block).
      config.modResults.contents = c.replace(/^plugins\s*\{/m, KTS_ROOT_SNIPPET);
    } else {
      config.modResults.contents = injectGroovyClasspath(c);
    }
    if (!config.modResults.contents.includes('google-services')) {
      throw new Error(
        'with-google-services: could not inject the google-services plugin into the root android build file — unsupported template shape. Build MUST fail loudly, not silently ship a crashing APK.',
      );
    }
    return config;
  });

  config = withAppBuildGradle(config, (config) => {
    const c = config.modResults.contents;
    if (c.includes('com.google.gms.google-services')) return config;
    if (/^plugins\s*\{/m.test(c)) {
      config.modResults.contents = c.replace(/^plugins\s*\{/m, KTS_APP_SNIPPET);
    } else {
      config.modResults.contents = injectGroovyApply(c);
    }
    if (!config.modResults.contents.includes('com.google.gms.google-services')) {
      throw new Error(
        'with-google-services: could not inject `apply plugin: com.google.gms.google-services` into android/app/build.gradle — unsupported template shape.',
      );
    }
    return config;
  });

  return config;
}

module.exports = withGoogleServices;
