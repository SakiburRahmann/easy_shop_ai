import { Hono } from 'hono';
import { z } from 'zod';
import { AddressSchema } from '@easyshop/shared';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { createAdminClient } from '../lib/supabase.js';
import { activateStuckUnconfirmedAccount } from '../lib/auth-recovery.js';
import type { AppEnv } from '../lib/types.js';
import { requireAuth } from '../middleware/auth.js';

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
 */
const SignUpSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(72),
  fullName: z.string().trim().min(1).max(120),
});

authRoutes.post('/auth/sign-up', async (c) => {
  const body = await parseJsonBody(c, SignUpSchema);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    user_metadata: { full_name: body.fullName },
  });
  if (error) {
    const msg = error.message ?? 'Sign-up failed';
    if (/already (been )?registered|already exists|duplicate/i.test(msg)) {
      // The email belongs to an existing auth user. If that user is a stuck
      // account from the pre-#18 era (created client-side, never confirmed —
      // the "email already exists even if it's a new email" report), activate
      // it so the password sign-in below can succeed. Confirmed accounts keep
      // the 409.
      const recovery = await activateStuckUnconfirmedAccount(admin, body.email);
      if (recovery.activated) {
        return jsonOk(
          c,
          {
            user: {
              id: null,
              email: body.email,
              fullName: body.fullName,
            },
            confirmed: true,
            activated: true,
          },
          200
        );
      }
      throw new ApiError(
        409,
        'EMAIL_EXISTS',
        'An account with this email already exists. Please sign in — or use "Forgot password?" on the sign-in page if you have forgotten your password.'
      );
    }
    if (/email_address_invalid|invalid email/i.test(msg)) {
      throw new ApiError(
        400,
        'EMAIL_INVALID',
        'This email address is not accepted. Please use a standard email domain.'
      );
    }
    if (/rate.?limit|too many/i.test(msg)) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many sign-up attempts. Please try again in a few minutes.');
    }
    throw new ApiError(502, 'SIGNUP_FAILED', `Sign-up is temporarily unavailable: ${msg}`);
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
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().max(40).nullable().optional(),
  avatarUrl: z.string().url().nullable().optional(),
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
  expoPushToken: z.string().min(5).max(300),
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

authRoutes.post('/notifications/:id/read', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const id = c.req.param('id');
  const admin = createAdminClient(c.env);
  const { error } = await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { read: true });
});
