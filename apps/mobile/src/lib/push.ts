import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { apiPost } from './api';
import { resolveEasProjectId } from './push-config';
export { resolveEasProjectId } from './push-config';
export {
  extractNotificationLink,
  navigateNotificationRoute,
  routeFromNotificationResponse,
} from './push-route';

type NotificationsModule = typeof import('expo-notifications');

/**
 * Launch-crash fix (2026-12-07 02:13: "app doesn't work. Doesn't even
 * start... closes in a few milliseconds").
 *
 * ROOT CAUSE (verified by unpacking the released APK):
 * - `com.google.firebase.provider.FirebaseInitProvider` ships in the merged
 *   manifest (expo-notifications -> firebase-messaging 24.0.1) and auto-runs
 *   BEFORE MainActivity on every launch.
 * - The APK contains NO Google Services resources (no google-services.json —
 *   a Firebase project must be provisioned by the owner; it cannot be
 *   invented by an agent).
 * - FirebaseInitProvider fails to initialize the default FirebaseApp, and the
 *   first expo-notifications native call then throws
 *   "Default FirebaseApp is not initialized" -> the process dies within
 *   milliseconds of tapping the icon.
 *
 * FIX (two layers, both required):
 * 1. plugins/with-firebase-init-removed.js — manifest-level:
 *    <provider tools:node="remove"> so Firebase auto-init can never run at
 *    startup. Until the owner provisions a Firebase project and adds
 *    google-services.json, push registration is intentionally unavailable
 *    (graceful skip, documented below).
 * 2. THIS module: expo-notifications is imported LAZILY inside try/catch.
 *    Nothing in the app touches the native module during startup; every push
 *    API call degrades to a clean no-op when the native side is unavailable.
 *
 * When the owner adds `google-services.json` + `android.googleServicesFile`
 * in app.json and removes the provider-removal plugin from app.json plugins,
 * everything here starts working again with NO further code changes.
 */

/**
 * Lazy, crash-proof access to expo-notifications. Returns null when the
 * native module cannot initialize (Firebase unconfigured) instead of
 * killing the process — the app must always launch.
 */
function getNotificationsSafe(): NotificationsModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as NotificationsModule;
  } catch (err) {
    console.warn(
      '[push] expo-notifications unavailable at startup:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

export interface PushRegistrationResult {
  status:
    | 'registered'
    | 'skipped-no-project-id'
    | 'skipped-device-unsupported'
    | 'skipped-native-unavailable'
    | 'failed';
  token?: string;
  reason?: string;
}

/**
 * Foreground behavior: show the standard alert banner while the app is open.
 * Safe no-op when the native module is unavailable. Idempotent.
 */
export function setupNotificationHandlerSafe(): void {
  const Notifications = getNotificationsSafe();
  if (!Notifications) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        // SDK 53 honors these two as well; they keep banner behavior stable
        // across Android 13+ notification permission prompts.
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch (err) {
    console.warn('[push] setNotificationHandler failed:', err instanceof Error ? err.message : String(err));
  }
}

/**
 * Startup-safe replacement for expo-notifications' useLastNotificationResponse:
 * wires cold-start + warm tap routing ONLY when the native module is healthy,
 * and stays a clean no-op otherwise. The app renders normally either way.
 */
export function useSafeNotificationResponse():
  | import('expo-notifications').NotificationResponse
  | undefined {
  const [response, setResponse] = useState<
    import('expo-notifications').NotificationResponse | undefined
  >(undefined);

  useEffect(() => {
    const Notifications = getNotificationsSafe();
    if (!Notifications) return;
    let subscription: { remove: () => void } | null = null;
    try {
      setupNotificationHandlerSafe();
      // Cold start: the user tapped the notification that launched the app.
      Notifications.getLastNotificationResponseAsync?.()
        .then((r) => {
          if (r) setResponse(r);
        })
        .catch(() => {});
      // Warm taps while the app is open.
      subscription = Notifications.addNotificationResponseReceivedListener((r) => setResponse(r));
    } catch (err) {
      console.warn('[push] listener setup failed:', err instanceof Error ? err.message : String(err));
    }
    return () => subscription?.remove();
  }, []);

  return response;
}

/**
 * Android 8+ drops notifications that target a channel that does not exist.
 * Create the default channel once before asking for a token or showing a
 * local alert (heads-up banner + sound). Idempotent and crash-proof.
 */
export async function ensureNotificationChannel(): Promise<void> {
  const Notifications = getNotificationsSafe();
  if (!Notifications || Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General notifications',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
  } catch (err) {
    console.warn('[push] setNotificationChannel failed:', err instanceof Error ? err.message : String(err));
  }
}

/** Android 13+ requires an explicit runtime permission grant. */
export async function ensurePushPermissions(): Promise<boolean> {
  const Notifications = getNotificationsSafe();
  if (!Notifications) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const request = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return request.granted;
}

/**
 * Show an immediate local notification. Used for in-app seller alerts that
 * arrive over realtime: works on every device with the native module, with
 * no EAS project or push credentials required.
 */
export async function showLocalNotification(input: {
  title: string;
  body?: string;
  link?: string | null;
}): Promise<boolean> {
  const Notifications = getNotificationsSafe();
  if (!Notifications) return false;
  try {
    await ensureNotificationChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: input.title,
        body: input.body ?? '',
        sound: 'default',
        data: { link: input.link ?? '' },
      },
      trigger: null,
    });
    return true;
  } catch (err) {
    console.warn('[push] local notification failed:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

/**
 * Register a REAL Expo push token for the signed-in device.
 * Pure client-side; every failure is contained so auth flow never breaks.
 * Requires: (1) native Firebase healthy (google-services.json present), and
 * (2) app.json extra.eas.projectId — until both exist this is a clean skip.
 */
export async function registerPushToken(): Promise<PushRegistrationResult> {
  const Notifications = getNotificationsSafe();
  if (!Notifications) {
    return {
      status: 'skipped-native-unavailable',
      reason: 'Firebase/notifications native module not initialized — add google-services.json (setup TODO)',
    };
  }
  try {
    // Permission + Android channel are needed for local alerts too, so ask
    // before checking the remote-push project id.
    await ensureNotificationChannel();
    if (!(await ensurePushPermissions())) {
      return { status: 'skipped-device-unsupported', reason: 'notification permission denied' };
    }

    const projectId = resolveEasProjectId(
      Constants.expoConfig?.extra,
      (Constants.easConfig as { projectId?: string } | undefined)?.projectId,
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID
    );

    if (!projectId) {
      return {
        status: 'skipped-no-project-id',
        reason: 'EAS project id not configured (extra.eas.projectId or EXPO_PUBLIC_EAS_PROJECT_ID)',
      };
    }

    // Expo push service token on both platforms. (getDevicePushTokenAsync
    // returns a raw FCM/APNs token, which is NOT valid for Expo's push API —
    // wrapping it in ExponentPushToken[...] made every send fail.)
    const expoToken = await Notifications.getExpoPushTokenAsync({ projectId });
    const expoPushToken = expoToken?.data;
    if (!expoPushToken) {
      return { status: 'failed', reason: 'push service returned no token' };
    }

    await apiPost('/me/device-token', { expoPushToken, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    return { status: 'registered', token: expoPushToken };
  } catch (err) {
    return { status: 'failed', reason: err instanceof Error ? err.message : String(err) };
  }
}
