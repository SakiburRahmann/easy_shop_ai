/**
 * Account endpoints (profile + saved shipping addresses).
 *   GET    /account/me                    — profile
 *   PATCH  /account/me                    — update profile fields
 *   POST   /account/addresses             — add saved address (max 20)
 *   DELETE /account/addresses/:index      — remove saved address by index
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, badRequest, unprocessable, HttpError } from '../lib/http';
import { getBody, reader, writer } from './helpers';
import { shippingAddressSchema } from '../contracts/requests';
import { requireAuth } from '../lib/auth';

export const accountRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

interface ProfileRow {
  id: string; email: string | null; full_name: string | null;
  avatar_url: string | null; phone: string | null; role: string;
  saved_addresses: Record<string, unknown>[] | null;
  created_at: string;
}

accountRoutes.get('/account/me', requireAuth, async (c) => {
  const { data } = await reader(c).select<ProfileRow[]>('profiles', {
    params: { id: `eq.${c.var.user!.id}`, select: '*', limit: '1' },
  });
  const p = data?.[0];
  if (!p) throw unprocessable('Profile not found — user may not have completed signup');
  return ok(c, {
    id: p.id, email: p.email, fullName: p.full_name, avatarUrl: p.avatar_url,
    phone: p.phone, role: p.role, savedAddresses: p.saved_addresses ?? [],
    createdAt: p.created_at,
  });
});

accountRoutes.patch('/account/me', requireAuth, async (c) => {
  const body = await getBody(c, (await import('zod')).z.object({
    fullName: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().min(5).max(40).optional(),
    avatarUrl: z.string().url().max(500).optional(),
  }));
  const patch: Record<string, unknown> = {};
  if (body.fullName !== undefined) patch['full_name'] = body.fullName;
  if (body.phone !== undefined) patch['phone'] = body.phone;
  if (body.avatarUrl !== undefined) patch['avatar_url'] = body.avatarUrl;
  if (Object.keys(patch).length === 0) throw badRequest('Nothing to update');
  await writer(c).update('profiles', patch, { params: { id: `eq.${c.var.user!.id}` } });
  return ok(c, { updated: true });
});

// Small inline import cleanup: `z` referenced above.
import { z } from 'zod';

accountRoutes.post('/account/addresses', requireAuth, async (c) => {
  const address = await getBody(c, shippingAddressSchema);
  const db = writer(c.env);
  const { data } = await db.select<{ saved_addresses: Record<string, unknown>[] | null }[]>('profiles', {
    params: { id: `eq.${c.var.user!.id}`, select: 'saved_addresses', limit: '1' },
  });
  const addresses = data?.[0]?.saved_addresses ?? [];
  if (addresses.length >= 20) throw badRequest('Maximum of 20 saved addresses');
  addresses.push(address as Record<string, unknown>);
  await db.update('profiles', { saved_addresses: addresses }, {
    params: { id: `eq.${c.var.user!.id}` },
  }).catch((err: unknown) => {
    if (err instanceof HttpError) throw unprocessable(err.message, err.details);
    throw err;
  });
  return ok(c, { count: addresses.length, index: addresses.length - 1 }, 201);
});

accountRoutes.delete('/account/addresses/:index', requireAuth, async (c) => {
  const index = Number(c.req.param('index'));
  if (!Number.isInteger(index) || index < 0) throw badRequest('Invalid address index');
  const db = writer(c.env);
  const { data } = await db.select<{ saved_addresses: Record<string, unknown>[] | null }[]>('profiles', {
    params: { id: `eq.${c.var.user!.id}`, select: 'saved_addresses', limit: '1' },
  });
  const addresses = [...(data?.[0]?.saved_addresses ?? [])];
  if (index >= addresses.length) throw badRequest('Address index out of range');
  addresses.splice(index, 1);
  await db.update('profiles', { saved_addresses: addresses }, {
    params: { id: `eq.${c.var.user!.id}` },
  });
  return ok(c, { count: addresses.length });
});
