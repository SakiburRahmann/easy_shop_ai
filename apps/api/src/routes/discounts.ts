/**
 * Discount validation (application happens inside `place_order` RPC).
 *   POST /discounts/validate — check a code against subtotal; return a quote
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok } from '../lib/http';
import { getBody, reader } from './helpers';
import { validateDiscountSchema } from '../contracts/requests';
import type { DiscountQuote } from '../contracts/api-models';

export const discountRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

interface DiscountRow {
  id: string;
  code: string;
  type: string;
  value: number;
  min_order_cents: number | null;
  max_uses: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  store_id: string | null;
  description: string | null;
}

discountRoutes.post('/validate', async (c) => {
  const input = await getBody(c, validateDiscountSchema);
  const db = reader(c);

  const { data } = await db.select<DiscountRow[]>('discounts', {
    params: { code: `eq.${input.code}`, select: '*', limit: '1' },
  });
  const row = data?.[0];

  const invalid = (reason: string): DiscountQuote => ({
    code: input.code, type: 'fixed', value: 0, discountCents: 0,
    description: row?.description ?? null, valid: false, reason,
  });

  if (!row || !row.is_active) return ok(c, invalid('Discount code not found or inactive'));
  if (row.store_id && input.storeId && row.store_id !== input.storeId) {
    return ok(c, invalid('This code is not valid for that store'));
  }
  const now = new Date();
  if (row.starts_at && new Date(row.starts_at) > now) return ok(c, invalid('This code is not active yet'));
  if (row.expires_at && new Date(row.expires_at) < now) return ok(c, invalid('This code has expired'));
  if (row.max_uses !== null && row.used_count >= row.max_uses) {
    return ok(c, invalid('This code has reached its usage limit'));
  }
  if (row.min_order_cents !== null && input.subtotalCents < row.min_order_cents) {
    return ok(c, invalid(`Requires a minimum order of ${(row.min_order_cents / 100).toFixed(2)}`));
  }

  // `value` semantics (seed data convention): percentage = 0..100, fixed = CENTS.
  const discountCents = row.type === 'percentage'
    ? Math.floor((input.subtotalCents * row.value) / 100)
    : Math.min(row.value, input.subtotalCents);

  const quote: DiscountQuote = {
    code: row.code,
    type: row.type === 'percentage' ? 'percentage' : 'fixed',
    value: row.value,
    discountCents,
    description: row.description,
    valid: true,
    reason: null,
  };
  return ok(c, quote);
});
