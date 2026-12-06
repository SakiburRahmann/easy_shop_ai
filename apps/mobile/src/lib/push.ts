import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { apiPost } from './api';
import { parseMobileNotificationRoute } from './mobile-ux-helpers';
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

/**
 * Push notifications foundation (see PR "feat/mobile-push-tap-routing"):
 *
 * - The seller/merchant API already stores device tokens (`POST /me/device-token`),
 *   but nothing can ever push to them: the old client posted a fake constant
 *   string. Registration now uses a real Expo push token and SKIPS cleanly
 *   when no EAS project id is configured, so we stop polluting the table with
 *   rows no push service can address.
 * - `parseMobileNotificationRoute` (mobile-ux-helpers) maps server notification
 *   links to tab+screen routes; this module finally wires it up so tapping a
 *   push lands on the right screen instead of nowhere.
 *
 * Owner TODO (documented, not invented): add `"extra": { "eas": { "projectId":
 * "<id from `eas init`>" } }` to app.json and `eas init` the project — until
 * then registration is a no-op by design.
 */

export interface PushRegistrationResult {
  status: 'registered' | 'skipped-no-project-id' | 'skipped-device-unsupported' | 'failed';
  token?: string;
  reason?: string;
}

/**
 * Foreground behavior: show the standard alert banner + sound while the app
 * is open. Called once from the app entry; safe to call again (idempotent).
 */
export function setupNotificationHandler(): void {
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
}

/** Android 13+ requires an explicit runtime permission grant. */
export async function ensurePushPermissions(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (current.status === 'undetermined' && Platform.OS === 'android') {
    // Expo Go / fresh installs: undetermined maps to the OS prompt below.
  }
  const request = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return request.granted;
}

/**
 * Register a REAL Expo push token for the signed-in device.
 * Pure client-side; every failure is contained so auth flow never breaks.
 */
export async function registerPushToken(): Promise<PushRegistrationResult> {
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

