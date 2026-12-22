import { Hono } from 'hono';
import { z } from 'zod';
import { AddressSchema } from '@easyshop/shared';
import { isSafeHttpUrl, isValidUuid } from '../lib/security';
import {
  canRecoverUnconfirmedUser,
  findAuthUserByEmail,
  isDuplicateEmailErrorMessage,
  mapAdminCreateUserError,
  SignUpPayloadSchema,
} from '../lib/auth-signup.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { createAdminClient, createAnonClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';
import { requireAuth } from '../middleware/auth.js';
import { authSignupLimiter } from '../middleware/limiters.js';

export const authRoutes = new Hono<AppEnv>();

/**
 * Server-side sign-up.
 *
 * Why this exists: the client-side flow (`supabase.auth.signUp`) is subject to
 * the project's "Confirm email" setting, and the built-in Supabase SMTP
 * rate-limits confirmation emails so aggressively (2/hour on free plans) that
 * most users never receive them. They are stuck forever with
 * "Email not confirmed" at sign-in — reported by the owner on 2026-12-05.
 *
 * Creating the account through the GoTrue admin API with `email_confirm:
 * true` yields an instantly usable account with zero SMTP dependency. The
 * client signs in immediately afterwards. The `handle_new_user` DB trigger
 * still fires, so the profile row is created as usual.
 *
 * Duplicate emails: accounts stuck in the confirmation queue (unconfirmed and
 * never signed in) get a re-sent signup confirmation link — mailbox-proof
 * recovery only. No password is ever written for an existing account here.
 */
authRoutes.post('/auth/sign-up', authSignupLimiter.middleware, async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
  const parsed = SignUpPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? 'Invalid sign-up details';
    throw new ApiError(400, 'VALIDATION_ERROR', firstMsg, parsed.error.flatten());
  }
  const body = parsed.data;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    user_metadata: { full_name: body.fullName },
  });
  if (error) {
    const msg = error.message ?? 'Sign-up failed';
    if (isDuplicateEmailErrorMessage(msg)) {
      // The account already exists. The ONLY duplicate case we act on is the
      // stuck-confirmation cohort (unconfirmed AND never signed in): accounts
      // created by the client-side supabase.auth.signUp fallbacks (web
      // API-unreachable path, mobile sign-up) or before the 2026-12-05
      // email_confirm bypass. For those we re-send GoTrue's signup
      // confirmation link, so ONLY the mailbox owner can activate the
      // account. We deliberately NEVER set a password on an account the
      // caller has not proven ownership of: the old recovery path
      // (updateUserById with a new password + email_confirm) let anyone who
      // knew the email take the account over in one unauthenticated request.
      const existing = await findAuthUserByEmail(admin, body.email);
      if (canRecoverUnconfirmedUser(existing)) {
        // Mailbox-proof recovery: GoTrue's canonical resend endpoint emails
        // the signup confirmation link to the address ON FILE. The caller
        // cannot choose a destination, cannot extract a token, and no
        // credential is ever written — possession of the email address alone
        // grants nothing beyond a fresh email to the real owner. This flow is
        // rare by construction (it only fires for stuck accounts), so the
        // free-plan SMTP budget applies to a handful of resends, not to
        // normal signups — those bypass SMTP via email_confirm: true above.
        // GoTrue itself refuses resends for already-confirmed users; any
        // failure is swallowed into the same constant 409 below.
        const anon = createAnonClient(c.env);
        const { error: resendError } = await anon.auth.resend({
          type: 'signup',
          email: body.email,
        });
        if (resendError) {
          console.warn('auth-signup confirmation resend failed', {
            reason: resendError.message,
          });
        }
      }
    }
    // Constant response for every duplicate-email case — whether or not a
    // resend fired, the caller learns nothing beyond "account exists" (which
    // the duplicate error already told them). No oracle, no takeover.
    throw mapAdminCreateUserError(msg);
  }
  return jsonOk(
    c,
    {
      user: {
        id: data.user?.id ?? null,
        email: data.user?.email ?? body.email,
        fullName: body.fullName,
      },
      confirmed: true,
    },
    201
  );
});

authRoutes.get('/me', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { data: profile, error } = await admin
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const { data: stores } = await admin
    .from('stores')
    .select('id, slug, name, logo_url, status')
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });

  return jsonOk(c, {
    profile: {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      avatarUrl: profile.avatar_url,
      phone: profile.phone,
      role: profile.role,
      savedAddresses: Array.isArray(profile.saved_addresses) ? profile.saved_addresses : [],
    },
    stores: (stores ?? []).map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      logoUrl: s.logo_url,
      status: s.status,
    })),
  });
});

const UpdateProfileSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  avatarUrl: z.string().url().refine(isSafeHttpUrl, 'Avatar URL must use http or https').nullable().optional(),
  savedAddresses: z.array(AddressSchema).max(10).optional(),
});

authRoutes.patch('/me', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const body = await parseJsonBody(c, UpdateProfileSchema);
  const admin = createAdminClient(c.env);

  const updates: Record<string, unknown> = {};
  if (body.fullName !== undefined) updates.full_name = body.fullName;
  if (body.phone !== undefined) updates.phone = body.phone;
  if (body.avatarUrl !== undefined) updates.avatar_url = body.avatarUrl;
  if (body.savedAddresses !== undefined) updates.saved_addresses = body.savedAddresses;

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'EMPTY_UPDATE', 'Provide at least one profile field to update');
  }

  const { data, error } = await admin
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  return jsonOk(c, {
    id: data.id,
    email: data.email,
    fullName: data.full_name,
    avatarUrl: data.avatar_url,
    phone: data.phone,
    role: data.role,
    savedAddresses: Array.isArray(data.saved_addresses) ? data.saved_addresses : [],
  });
});

authRoutes.post('/me/become-seller', requireAuth, async (c) => {
  const user = c.get('user')!;
  const admin = createAdminClient(c.env);
  if (user.role === 'customer') {
    const { error } = await admin
      .from('profiles')
      .update({ role: 'seller' })
      .eq('id', user.id);
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  }
  return jsonOk(c, { role: user.role === 'super_admin' ? 'super_admin' : 'seller' });
});

const DeviceTokenSchema = z.object({
  expoPushToken: z.string().trim().min(5).max(300),
  platform: z.enum(['ios', 'android', 'web']).default('android'),
});

authRoutes.post('/me/device-token', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const body = await parseJsonBody(c, DeviceTokenSchema);
  const admin = createAdminClient(c.env);
  const { error } = await admin.from('device_tokens').upsert(
    {
      user_id: userId,
      expo_push_token: body.expoPushToken,
      platform: body.platform,
    },
    { onConflict: 'user_id,expo_push_token' }
  );
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { registered: true });
});

authRoutes.get('/notifications', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(
    c,
    (data ?? []).map((n) => ({
      id: n.id,
      storeId: n.store_id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      isRead: Boolean(n.is_read),
      metadata: n.metadata ?? {},
      createdAt: n.created_at,
    }))
  );
});

authRoutes.post('/notifications/read-all', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false)
    .select('id');
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { read: true, updatedCount: (data ?? []).length });
});

authRoutes.post('/notifications/:id/read', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const id = c.req.param('id');
  if (!isValidUuid(id)) throw new ApiError(400, 'INVALID_NOTIFICATION_ID', 'Invalid notification ID');
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
  return jsonOk(c, { read: true });
});
