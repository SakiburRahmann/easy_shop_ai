import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Expo push delivery.
 *
 * The API wrote rows into `notifications` for the seller (human_chat_requested,
 * customer_chat_message, ai_escalation, ...) but never sent a push to the
 * seller's phone: the mobile app had no token registered and the worker had no
 * delivery code. This module is the delivery half.
 *
 * Delivery is best-effort and never throws: a push failure must not fail the
 * chat message or order request that triggered it. Tokens are read from
 * `device_tokens` (written by POST /me/device-token from the mobile app).
 */

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

export interface PushPayload {
  title: string;
  body: string;
  link?: string | null;
}

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  channelId: 'default';
  data: { link: string };
}

/** True for tokens minted by expo-notifications (ExponentPushToken[...] / ExpoPushToken[...]). */
export function isExpoPushToken(token: unknown): token is string {
  return (
    typeof token === 'string' &&
    /^(ExponentPushToken|ExpoPushToken)\[[^\]\s]+\]$/.test(token.trim())
  );
}

export function buildExpoPushMessages(
  tokens: readonly unknown[],
  payload: PushPayload
): ExpoPushMessage[] {
  const messages: ExpoPushMessage[] = [];
  for (const token of tokens) {
    if (!isExpoPushToken(token)) continue;
    messages.push({
      to: token.trim(),
      title: payload.title,
      body: payload.body ?? '',
      sound: 'default',
      channelId: 'default',
      data: { link: payload.link ?? '' },
    });
  }
  return messages;
}

export interface SendPushInput extends PushPayload {
  userId: string;
}

export interface CreateNotificationInput extends SendPushInput {
  storeId?: string | null;
  type: string;
  metadata?: Record<string, unknown>;
}

/**
 * Write the in-app notification row and push it to every registered device of
 * the user. Best-effort: never throws, so a notification outage can never
 * fail the action that triggered it (chat reply, order, return, quote).
 */
export async function createNotificationWithPush(
  admin: Pick<SupabaseClient, 'from'>,
  input: CreateNotificationInput
): Promise<void> {
  try {
    await admin.from('notifications').insert({
      user_id: input.userId,
      store_id: input.storeId ?? null,
      type: input.type,
      title: input.title,
      body: input.body ?? '',
      link: input.link ?? null,
      ...(input.metadata ? { metadata: input.metadata } : {}),
    });
  } catch {
    // Row insert is best-effort; still attempt the push below.
  }
  await sendPushToUser(admin, input);
}

/**
 * Send an Expo push to every registered device of one user. Returns the
 * number of messages accepted by Expo (0 when the user has no valid tokens or
 * delivery failed).
 */
export async function sendPushToUser(
  admin: Pick<SupabaseClient, 'from'>,
  input: SendPushInput
): Promise<number> {
  let tokens: unknown[];
  try {
    const { data } = await admin
      .from('device_tokens')
      .select('expo_push_token')
      .eq('user_id', input.userId);
    tokens = (data ?? []).map((row: { expo_push_token?: unknown }) => row.expo_push_token);
  } catch {
    return 0;
  }

  const messages = buildExpoPushMessages(tokens, input);
  if (messages.length === 0) return 0;

  try {
    const res = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
    return res.ok ? messages.length : 0;
  } catch {
    return 0;
  }
}
