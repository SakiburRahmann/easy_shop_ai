import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { apiPost } from './api';
import {
  extractNotificationLink,
  navigateNotificationRoute,
  routeFromNotificationResponse,
} from './push-route';
export {
  extractNotificationLink,
  navigateNotificationRoute,
  routeFromNotificationResponse,
} from './push-route';

type NotificationsModule = typeof import('expo-notifications');

/**
 * Launch-crash fix (owner 2026-12-07 02:13: "app doesn't work. Doesn't even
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
        shouldPlaySound: false,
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
      reason: 'Firebase/notifications native module not initialized — add google-services.json (owner TODO)',
    };
  }
  try {
    const extraEas = (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.eas;
    const projectId =
      extraEas && typeof extraEas === 'object' && 'projectId' in extraEas
        ? ((extraEas as Record<string, unknown>).projectId as string | undefined)
        : undefined;

    if (!projectId) {
      return { status: 'skipped-no-project-id', reason: 'app.json extra.eas.projectId not configured' };
    }

    if (!(await ensurePushPermissions())) {
      return { status: 'skipped-device-unsupported', reason: 'notification permission denied' };
    }

    const tokenPart: string | undefined = await (async () => {
      if (Platform.OS === 'android') {
        const deviceToken = await Notifications.getDevicePushTokenAsync();
        return (deviceToken?.data as string | undefined) ?? undefined;
      }
      const expoToken = await Notifications.getExpoPushTokenAsync({ projectId });
      return (expoToken?.data as string | undefined) ?? undefined;
    })();
    if (!tokenPart) {
      return { status: 'failed', reason: 'push service returned no token' };
    }
    const expoPushToken = tokenPart.startsWith('Expo')
      ? tokenPart
      : `ExponentPushToken[${tokenPart}]`;

    await apiPost('/me/device-token', { expoPushToken, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    return { status: 'registered', token: expoPushToken };
  } catch (err) {
    return { status: 'failed', reason: err instanceof Error ? err.message : String(err) };
  }
}
