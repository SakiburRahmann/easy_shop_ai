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
 *   2. root build.gradle.kts  — id("com.google.gms.google-services") version
 *      "4.6.0" apply false.
 *   3. app build.gradle.kts   — id("com.google.gms.google-services").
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

const ROOT_SNIPPET = `plugins {
    id("com.google.gms.google-services") version "4.6.0" apply false`;
const APP_SNIPPET = `plugins {
    id("com.google.gms.google-services")`;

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
    if (!config.modResults.contents.includes('com.google.gms.google-services')) {
      config.modResults.contents = config.modResults.contents.replace(
        /^plugins\s*\{/m,
        ROOT_SNIPPET,
      );
    }
    return config;
  });

  config = withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes('com.google.gms.google-services')) {
      config.modResults.contents = config.modResults.contents.replace(
        /^plugins\s*\{/m,
        APP_SNIPPET,
      );
    }
    return config;
  });

  return config;
}

module.exports = withGoogleServices;
