/**
 * Studio site documents (seller side).
 *
 * The seller composes pages from a section library; the platform renders them.
 * Everything is validated with the shared `siteDocumentSchema` and repaired
 * (`repairSiteDocument`) before it is stored, so an impossible palette, a
 * duplicate id or an empty home page can never reach a customer.
 */
import { Hono } from 'hono';
import {
  buildStarterSite,
  parseSiteDocument,
  repairSiteDocument,
  siteDocumentSchema,
  type SiteDocument,
} from '@easyshop/shared';
import type { EnvShape } from '../lib/env';
import { ownedShop, requireAuth } from '../lib/auth';
import { param, parseBody } from '../lib/validation';
import type { Shop } from '@easyshop/shared';

export const siteRoutes = new Hono<EnvShape>();

function starterFor(shop: Shop): SiteDocument {
  return buildStarterSite({
    name: shop.name,
    description: shop.description,
    businessType: shop.businessType,
    templateId: shop.templateId,
    contact: shop.contact,
    policies: shop.policies,
    deliveryZones: shop.deliveryRules.zones,
  });
}

/** The saved document (null when the seller has not designed one) + a starter. */
siteRoutes.get('/shops/:shopId/site', requireAuth, async (c) => {
  const shop = await ownedShop(c, param(c, 'shopId'));
  if (shop instanceof Response) return shop;

  const db = c.get('db');
  const { data, error } = await db.from('shops').select('site').eq('id', shop.id).maybeSingle();
  if (error) return c.json({ error: error.message }, 500);

  const saved = parseSiteDocument((data as Record<string, unknown> | null)?.site);
  // `starter` is always a fresh house starter, so the editor can offer a clean
  // document even when the seller already published one.
  return c.json({ site: saved, starter: starterFor(shop) });
});

/** Saves the whole document. Idempotent; the client owns edit history. */
siteRoutes.patch('/shops/:shopId/site', requireAuth, async (c) => {
  const shop = await ownedShop(c, param(c, 'shopId'));
  if (shop instanceof Response) return shop;

  const input = await parseBody(c, siteDocumentSchema);
  const document = repairSiteDocument(input);

  const db = c.get('db');
  const { data, error } = await db
    .from('shops')
    .update({
      site: document,
      // Keep marketplace cards, deep links and the preset fallback coherent.
      template_id: document.templateId,
      theme: {
        primaryColor: document.tokens.primary,
        accentColor: document.tokens.accent,
        font: document.tokens.font,
      },
    })
    .eq('id', shop.id)
    .select('site')
    .single();
  if (error || !data) return c.json({ error: error?.message ?? 'Could not save the site' }, 500);

  return c.json({ site: parseSiteDocument((data as Record<string, unknown>).site) ?? document });
});

/** Reverts to the house theme preset (keeps the document? no: clears it). */
siteRoutes.delete('/shops/:shopId/site', requireAuth, async (c) => {
  const shop = await ownedShop(c, param(c, 'shopId'));
  if (shop instanceof Response) return shop;

  const db = c.get('db');
  const { error } = await db.from('shops').update({ site: null }).eq('id', shop.id);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});
