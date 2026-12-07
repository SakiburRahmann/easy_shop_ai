/**
 * Expo config plugin: removes FirebaseInitProvider from the merged Android
 * manifest (tools:node="remove").
 *
 * Why (launch-crash fix, owner 2026-12-07): expo-notifications pulls in
 * firebase-messaging, whose FirebaseInitProvider auto-initializes Firebase
 * BEFORE MainActivity on every launch. Without a google-services.json (a
 * Firebase project the owner must provision — it cannot be invented), that
 * initialization fails and the app process dies within milliseconds.
 *
 * This plugin is the manifest-level half of the fix; the JS half is the lazy,
 * guarded expo-notifications access in src/lib/push.ts. REMOVE THIS PLUGIN
 * from app.json when google-services.json + android.googleServicesFile are
 * configured — push registration then works again with no code changes.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const FIREBASE_INIT_PROVIDER = 'com.google.firebase.provider.FirebaseInitProvider';

function withFirebaseInitRemoved(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;
    // Ensure the tools namespace exists so tools:node="remove" is legal.
    if (!manifest.manifest.$['xmlns:tools']) {
      manifest.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }
    // <application> is the first (and only) application element.
    const application = manifest.manifest.application[0];
    application.provider = application.provider || [];

    const alreadyPatched = application.provider.some(
      (p) =>
        p.$['android:name'] === FIREBASE_INIT_PROVIDER && p.$['tools:node'] === 'remove'
    );
    if (!alreadyPatched) {
      application.provider.push({
        $: {
          'android:name': FIREBASE_INIT_PROVIDER,
          // Attribute key is literally "tools:node" (namespace-qualified).
          'tools:node': 'remove',
        },
      });
    }
    return config;
  });
}

module.exports = withFirebaseInitRemoved;
