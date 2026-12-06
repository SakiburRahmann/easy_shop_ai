import { useEffect } from 'react';
import type { ProductDTO } from '@easyshop/shared';

/**
 * Client-side SEO head management for the static-export SPA pages.
 *
 * Next.js `metadata` exports only cover the crawlable defaults at build time
 * (every dynamic page exports a single placeholder file). Once client data
 * loads, pages should call `useSeoHead` to sync `document.title`, the meta
 * description, the canonical URL, and a JSON-LD structured-data block to the
 * ACTUAL entity (Backlog items #4 + #6, 2026-12-06).
 *
 * Everything is idempotent: nodes are upserted by selector, and the JSON-LD
 * script uses a stable DOM id so repeated runs never duplicate tags.
 */

export interface SeoHeadInput {
  /** Full document title, e.g. "ANC Headphones — SonicLabs | EasyShop AI". */
  title?: string;
  /** Meta description (truncated by callers to ~155 chars). */
  description?: string;
  /** Absolute path for <link rel="canonical">, e.g. "/product/anc-headphones". */
  canonicalPath?: string;
  /** Structured data object (schema.org). Null clears any previous block. */
  jsonLd?: Record<string, unknown> | null;
  /** Stable DOM id for the JSON-LD script tag. */
  jsonLdId?: string;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  const selector = `meta[${attr}="${key}"]`;
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function useSeoHead(input: SeoHeadInput): void {
  const { title, description, canonicalPath, jsonLd, jsonLdId = 'easyshop-jsonld' } = input;
  const jsonLdJson = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    if (typeof document === 'undefined') return;

    if (title) document.title = title;
    if (description) upsertMeta('name', 'description', description);

    if (canonicalPath) {
      let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
      }
      link.setAttribute('href', new URL(canonicalPath, window.location.origin).toString());
    }

    // JSON-LD: replace the existing block with this page's data (or clear it).
    const existing = document.getElementById(jsonLdId);
    if (existing) existing.remove();
    if (jsonLdJson) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = jsonLdId;
      script.textContent = jsonLdJson;
      document.head.appendChild(script);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, description, canonicalPath, jsonLdJson, jsonLdId]);
}

export type SeoProduct = Pick<
  ProductDTO,
  | 'id'
  | 'title'
  | 'subtitle'
  | 'description'
  | 'brand'
  | 'slug'
  | 'images'
  | 'priceCents'
  | 'stockQty'
  | 'trackInventory'
  | 'ratingAvg'
  | 'ratingCount'
  | 'storeName'
  | 'storeSlug'
  | 'fulfillmentType'
> & {
  /** Seller SKU when the caller has one (not on ProductDTO; falls back to id). */
  sku?: string;
};

export interface SeoProductOptions {
  /** Site origin for absolute URLs, e.g. "https://easyshopai.pages.dev". */
  origin?: string;
  /** ISO 4217 currency for the Offer; falls back to USD (seed default). */
  currency?: string;
  /** Canonical path of this PDP, e.g. "/product/anc-studio-wireless-headphones". */
  urlPath?: string;
}

/**
 * Build a schema.org/Product block for Google rich results (price, stock,
 * rating). Pure so it is unit-testable without a DOM.
 */
export function buildProductJsonLd(product: SeoProduct, opts: SeoProductOptions = {}): Record<string, unknown> {
  const availability =
    product.fulfillmentType !== 'physical' || !product.trackInventory || product.stockQty > 0
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock';

  const offer: Record<string, unknown> = {
    '@type': 'Offer',
    price: (product.priceCents / 100).toFixed(2),
    priceCurrency: opts.currency && opts.currency.length === 3 ? opts.currency.toUpperCase() : 'USD',
    availability,
    itemCondition: 'https://schema.org/NewCondition',
  };
  if (opts.origin && opts.urlPath) {
    offer.url = new URL(opts.urlPath, opts.origin).toString();
  }

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    ...(product.description ? { description: product.description.slice(0, 1000) } : {}),
    ...(product.images.length > 0 ? { image: product.images.slice(0, 5) } : {}),
    sku: product.sku || product.id,
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    ...(product.storeName ? { seller: { '@type': 'Organization', name: product.storeName } } : {}),
    offers: offer,
  };

  if (product.ratingCount > 0 && product.ratingAvg > 0) {
    jsonLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Math.min(5, Math.round(product.ratingAvg * 10) / 10),
      reviewCount: product.ratingCount,
    };
  }

  return jsonLd;
}
