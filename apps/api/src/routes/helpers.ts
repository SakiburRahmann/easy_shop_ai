/**
 * Route-layer helpers: query validation, row mappers (snake_case -> camelCase),
 * filter builders shared by marketplace & store catalog endpoints.
 *
 * NOTE ON SOURCES: rows come straight from Lane 1's live schema
 * (stores / products / product_variants / carts / cart_items / orders /
 * order_items / product_reviews / store_reviews / wishlists / discounts).
 */
import type { Context } from 'hono';
import { z } from 'zod';
import { badRequest, notFound } from '../lib/http';
import { encodeCursor } from '../lib/pagination';
import type { Env } from '../types';
import { serviceClient, anonClient, PgRest } from '../lib/supabase';
import type { Paginated } from '../lib/http';
import type {
  ProductCard, ProductDetail, ProductVariant, StoreCard, StorePreviewProduct,
  ListingType,
} from '../contracts/api-models';
import { findCategory } from '../contracts/taxonomy';

/** Parse + validate a querystring with a zod schema (400 on failure). */
export function getQuery<S extends z.ZodTypeAny>(c: Context, schema: S): z.infer<S> {
  const raw = c.req.query();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest('Invalid query parameters', parsed.error.flatten().fieldErrors);
  }
  return parsed.data;
}

/** Parse + validate a JSON body with a zod schema (400 on failure). */
export async function getBody<S extends z.ZodTypeAny>(c: Context, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw badRequest('Request body must be valid JSON');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw badRequest('Invalid request body', parsed.error.flatten().fieldErrors);
  }
  return parsed.data;
}

/** Which PostgREST credential a route should read with. Accepts ctx or Env. */
export function toEnv(src: Context | Env): Env {
  if ('env' in src) return (src as Context).env as Env;
  return src as Env;
}
export function reader(src: Context | Env): PgRest {
  return anonClient(toEnv(src));
}
export function writer(src: Context | Env): PgRest {
  return serviceClient(toEnv(src));
}

/** Standard list response from a counted query. */
export function toPage<T>(items: T[], total: number | null, limit: number, offset: number): Paginated<T> {
  const nextOffset = offset + items.length;
  const hasMore = total !== null ? nextOffset < total : items.length === limit;
  return {
    items,
    nextCursor: hasMore ? encodeCursor(nextOffset) : null,
    total: total ?? items.length,
  };
}

/* ------------------------------------------------------------------ */
/* Row mappers                                                         */
/* ------------------------------------------------------------------ */

interface ProductRow {
  id: string;
  slug: string;
  store_id: string;
  title: string;
  subtitle: string | null;
  category_id: string;
  subcategory_id: string | null;
  fulfillment_type: string;
  price_cents: number;
  compare_at_price_cents: number | null;
  images: string[] | null;
  rating_avg: number;
  rating_count: number;
  sales_count: number;
  stock_qty: number | null;
  track_inventory: boolean | null;
  is_featured: boolean | null;
}

const asListingType = (v: string): ListingType =>
  v === 'digital' || v === 'service' ? v : 'physical';

export function firstImage(images: string[] | null | undefined, fallback?: string | null): string | null {
  if (images && images.length > 0) return images[0] ?? null;
  return fallback ?? null;
}

export function mapProductCard(row: ProductRow, store?: { slug: string; name: string }): ProductCard {
  return {
    id: row.id,
    slug: row.slug,
    storeId: row.store_id,
    storeSlug: store?.slug ?? '',
    storeName: store?.name ?? '',
    title: row.title,
    subtitle: row.subtitle,
    categoryId: row.category_id,
    subcategoryId: row.subcategory_id,
    listingType: asListingType(row.fulfillment_type),
    priceCents: row.price_cents,
    compareAtPriceCents: row.compare_at_price_cents,
    image: firstImage(row.images),
    ratingAvg: row.rating_avg,
    ratingCount: row.rating_count,
    salesCount: row.sales_count,
    stockQty: row.stock_qty,
    isFeatured: row.is_featured ?? false,
  };
}

export function mapStoreCard(row: StoreRow, previewProducts: StorePreviewProduct[]): StoreCard {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    categoryId: row.category_id,
    subcategoryId: row.subcategory_id,
    logoUrl: row.logo_url,
    coverUrl: row.cover_url,
    ratingAvg: row.rating_avg,
    ratingCount: row.rating_count,
    followerCount: row.follower_count,
    productCount: row.product_count,
    salesCount: row.sales_count,
    isFeatured: row.is_featured ?? false,
    previewProducts,
  };
}

export function mapVariant(row: {
  id: string; title: string; options: Record<string, string> | null;
  price_cents: number | null; stock_qty: number; image_url: string | null; is_default: boolean | null;
}): ProductVariant {
  return {
    id: row.id,
    title: row.title,
    options: row.options,
    priceCents: row.price_cents,
    stockQty: row.stock_qty,
    imageUrl: row.image_url,
    isDefault: row.is_default ?? false,
  };
}

/* ------------------------------------------------------------------ */
/* Filter builders                                                     */
/* ------------------------------------------------------------------ */

/** Escape a user string for safe interpolation into PostgREST filter values. */
export function pgEscape(value: string): string {
  return value.replace(/[(),*]/g, ' ').replace(/"/g, '').replace(/\s+/g, ' ').trim();
}

export function ilikePattern(value: string): string {
  return `"*${pgEscape(value)}*"`;
}

/**
 * Validate taxonomy filters and translate to PostgREST params.
 * Unknown slugs are rejected so facet navigation always shows real data.
 */
export function taxonomyParams(category?: string, subcategory?: string): Record<string, string> {
  const params: Record<string, string> = {};
  if (category) {
    if (!findCategory(category)) throw badRequest(`Unknown category "${category}"`);
    params['category_id'] = `eq.${category}`;
  }
  if (subcategory) {
    const cat = category ? findCategory(category) : undefined;
    if (cat && !cat.subcategories.some((s) => s.slug === subcategory)) {
      throw badRequest(`Unknown subcategory "${subcategory}" for category "${category}"`);
    }
    params['subcategory_id'] = `eq.${subcategory}`;
  }
  return params;
}

export const STORE_SORT_PARAMS: Record<string, string> = {
  featured: 'is_featured.desc,sales_count.desc',
  top_rated: 'rating_avg.desc,rating_count.desc',
  most_followed: 'follower_count.desc',
  best_selling: 'sales_count.desc',
  newest: 'created_at.desc',
};

export const DEFAULT_STORE_SORT = 'is_featured.desc,sales_count.desc';

export const PRODUCT_SORT_PARAMS: Record<string, string> = {
  relevance: 'is_featured.desc,sales_count.desc',
  price_asc: 'price_cents.asc',
  price_desc: 'price_cents.desc',
  rating: 'rating_avg.desc,rating_count.desc',
  newest: 'created_at.desc',
  best_selling: 'sales_count.desc',
};

export const DEFAULT_PRODUCT_SORT = 'is_featured.desc,sales_count.desc';

export interface StoreRow {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  category_id: string;
  subcategory_id: string | null;
  logo_url: string | null;
  cover_url: string | null;
  rating_avg: number;
  rating_count: number;
  follower_count: number;
  product_count: number;
  sales_count: number;
  is_featured: boolean | null;
  status: string;
  currency: string;
  seo_title: string | null;
  seo_description: string | null;
  og_image_url: string | null;
  created_at: string;
}

/** Fetch a public active store by slug or 404. */
export async function fetchStoreBySlug(c: Context, slug: string): Promise<StoreRow> {
  const { data } = await reader(c).select<StoreRow[]>(
    'stores',
    { params: { slug: `eq.${slug}`, status: 'eq.active', limit: 1 } },
  );
  const row = data?.[0];
  if (!row) throw notFound(`Store "${slug}" not found`);
  return row;
}

/** Fetch preview product thumbnails (top 4) for a set of store ids. */
export async function fetchPreviewProducts(
  c: Context,
  storeIds: string[],
): Promise<Map<string, StorePreviewProduct[]>> {
  const result = new Map<string, StorePreviewProduct[]>();
  if (storeIds.length === 0) return result;
  const { data } = await reader(c).select<{
    id: string; store_id: string; slug: string; title: string;
    images: string[] | null; price_cents: number;
  }[]>('products', {
    params: {
      store_id: `in.(${storeIds.join(',')})`,
      status: 'eq.active',
      select: 'id,store_id,slug,title,images,price_cents',
      order: 'is_featured.desc,sales_count.desc',
      limit: String(Math.min(storeIds.length * 8, 400)),
    },
  });
  for (const row of data ?? []) {
    const list = result.get(row.store_id) ?? [];
    if (list.length < 4) {
      list.push({
        id: row.id, slug: row.slug, title: row.title,
        image: firstImage(row.images), priceCents: row.price_cents,
      });
      result.set(row.store_id, list);
    }
  }
  return result;
}
