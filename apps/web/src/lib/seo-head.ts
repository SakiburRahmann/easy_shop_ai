import { useEffect } from 'react';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';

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
 *
 * Nodes the hook CREATES are cleaned up on unmount, and mutations to nodes
 * owned by Next's static metadata are reverted on unmount, so nothing this
 * hook injects or mutates lingers into the next route (2026-12-08 SEO audit).
 */

export interface SeoHeadInput {
  /** Full document title, e.g. "ANC Headphones — SonicLabs | EasyShop AI". */
  title?: string;
  /** Meta description (truncated by callers to ~155 chars). */
  description?: string;
  /** Absolute path for <link rel="canonical">, e.g. "/product/anc-headphones". */
  canonicalPath?: string;
  /**
   * Robots directive to pin while this route is mounted, e.g. "noindex, follow"
   * for faceted /search variants. Restored to the previous value on unmount.
   */
  robots?: string;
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
  // Default jsonLdId CONTRACT (2026-12-08): server-side injectors that target
  // a page whose client also renders JSON-LD here MUST emit their block with
  // this exact id (functions/product/[[slug]].ts does; functions/stores.ts
  // passes its own id via jsonLdId on the /stores client). The hook replaces
  // by id — an unmatched server block would DUPLICATE after hydration.
  const { title, description, canonicalPath, robots, jsonLd, jsonLdId = 'easyshop-jsonld' } = input;
  const jsonLdJson = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    if (typeof document === 'undefined') return;

    // Lifecycle rule (2026-12-08 SEO audit): nodes CREATED by this hook are
    // removed on cleanup, and mutations to PRE-EXISTING (Next-owned) nodes
    // are reverted to the captured previous value. Without this, injected
    // canonical/JSON-LD/robots nodes lingered across SPA navigations — e.g.
    // PDP -> /search left canonical=/product/<slug> in the head forever
    // (duplicate canonicals) and a faceted-search noindex would have stuck
    // to every later route.
    const created: Array<Element> = [];
    let canonicalEl: HTMLLinkElement | null = null;
    let prevCanonicalHref: string | null = null;
    let robotsEl: HTMLMetaElement | null = null;
    let prevRobotsContent: string | null = null;

    if (title) document.title = title;
    if (description) upsertMeta('name', 'description', description);

    if (canonicalPath) {
      let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
        created.push(link);
      } else {
        canonicalEl = link;
        prevCanonicalHref = link.getAttribute('href');
      }
      link.setAttribute('href', new URL(canonicalPath, window.location.origin).toString());
    }

    if (robots) {
      let meta = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'robots');
        document.head.appendChild(meta);
        created.push(meta);
      } else {
        robotsEl = meta;
        prevRobotsContent = meta.getAttribute('content');
      }
      meta.setAttribute('content', robots);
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
      created.push(script);
    }

    return () => {
      for (const el of created) el.remove();
      if (canonicalEl) {
        if (prevCanonicalHref === null) canonicalEl.removeAttribute('href');
        else canonicalEl.setAttribute('href', prevCanonicalHref);
      }
      if (robotsEl) {
        if (prevRobotsContent === null) robotsEl.removeAttribute('content');
        else robotsEl.setAttribute('content', prevRobotsContent);
      }
    };
  }, [title, description, canonicalPath, robots, jsonLdJson, jsonLdId]);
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
  /** Seller SKU when the caller has one (JSON-LD falls back to id). */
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

/** The store fields the directory JSON-LD needs (StoreDTO subset, unit-testable). */
export type SeoStore = Pick<
  StoreDTO,
  'slug' | 'name' | 'tagline' | 'description' | 'ratingAvg' | 'ratingCount'
>;

export interface SeoStoresOptions {
  /** Site origin for absolute URLs, e.g. "https://easyshopai.pages.dev". */
  origin?: string;
  /** Total stores matching the query across ALL pages; defaults to the list length. */
  total?: number;
}

/**
 * Build a schema.org/ItemList block for the stores directory so search engines
 * see the actual directory contents (store names, canonical store URLs,
 * ratings) instead of a bare `/stores` placeholder (Backlog #7, 2026-12-07).
 * Pure so it is unit-testable without a DOM; callers pass the CURRENT page's
 * results and null when nothing is loaded so the block never goes stale.
 */
export function buildStoresJsonLd(stores: SeoStore[], opts: SeoStoresOptions = {}): Record<string, unknown> {
  const itemListElement = stores.map((store, i) => {
    const item: Record<string, unknown> = { '@type': 'Store', name: store.name };
    if (opts.origin) {
      item.url = new URL(`/store/${store.slug}`, opts.origin).toString();
    }
    const blurb = (store.tagline || store.description || '').trim();
    if (blurb) {
      item.description = blurb.slice(0, 160);
    }
    if (store.ratingCount > 0 && store.ratingAvg > 0) {
      item.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Math.min(5, Math.round(store.ratingAvg * 10) / 10),
        reviewCount: store.ratingCount,
      };
    }
    return {
      '@type': 'ListItem',
      position: i + 1,
      item,
    };
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    numberOfItems: typeof opts.total === 'number' && opts.total > 0 ? opts.total : stores.length,
    itemListElement,
  };
}


export interface SeoStorePageInput {
  slug: string;
  name: string;
  description?: string | null;
  tagline?: string | null;
  ogImage?: string | null;
  coverUrl?: string | null;
  ratingAvg?: number | null;
  ratingCount?: number | null;
  pageSlug?: string;
  pageTitle?: string;
  origin?: string;
  faqItems?: Array<{ question: string; answer: string }>;
  /** Business info (migrations 2023/2024): only seller-configured fields flow
   * into the Store node's telephone / PostalAddress / GeoCoordinates /
   * OpeningHoursSpecification — the structured-data advantage the 09:28Z
   * directive asks for. Fields the seller left unset are omitted (schema.org
   * penalizes fabricated local-business data — omit, never invent). */
  phone?: string | null;
  addressText?: string | null;
  addressLat?: number | null;
  addressLng?: number | null;
  openingHours?: Array<{ day: number; closed?: boolean; open?: string | null; close?: string | null }> | null;
  /** Open blog post (migration 2026): when set, the graph gains a BlogPosting
   * node and the breadcrumbs gain Blog -> Post — the structured-data face of
   * the blog page class. Invalid dates are omitted, never invented. */
  post?: {
    slug: string;
    title: string;
    excerpt?: string | null;
    coverUrl?: string | null;
    publishedAt?: string | null;
    updatedAt?: string | null;
  } | null;
}

/**
 * Build schema.org @graph JSON-LD for a storefront page: Store entity +
 * BreadcrumbList (Home -> Stores -> Store [-> Subpage]) + optional FAQPage
 * when the rendered page contains visible FAQ items.
 */
export function buildStoreJsonLd(input: SeoStorePageInput): Record<string, unknown> {
  const origin = (input.origin || "https://easyshopai.pages.dev").replace(/\/+$/, "");
  const slug = input.slug.trim();
  const pageSlug = (input.pageSlug || "home").trim().toLowerCase() || "home";
  const storeUrl = `${origin}/store/${encodeURIComponent(slug)}`;
  const pageUrl =
    pageSlug === "home" ? storeUrl : `${storeUrl}/${encodeURIComponent(pageSlug)}`;
  const description =
    (input.description || input.tagline || "Explore products, live Store AI chat, and curated collections.").trim();
  const image = (input.ogImage || input.coverUrl || "").trim();

  const storeNode: Record<string, unknown> = {
    "@type": "Store",
    "@id": `${storeUrl}#store`,
    name: input.name.trim() || slug,
    description: description.slice(0, 500),
    url: storeUrl,
    ...(image ? { image: [image] } : {}),
  };

  // Business info (migrations 2023/2024): omit unset fields entirely — never
  // invent a phone, address, pin or hour the seller did not configure.
  const phone = (input.phone ?? "").trim();
  if (phone) {
    storeNode.telephone = phone;
  }
  const address = (input.addressText ?? "").trim();
  if (address) {
    storeNode.address = {
      "@type": "PostalAddress",
      streetAddress: address,
    };
  }
  if (
    typeof input.addressLat === "number" &&
    typeof input.addressLng === "number" &&
    input.addressLat >= -90 &&
    input.addressLat <= 90 &&
    input.addressLng >= -180 &&
    input.addressLng <= 180
  ) {
    storeNode.geo = {
      "@type": "GeoCoordinates",
      latitude: input.addressLat,
      longitude: input.addressLng,
    };
  }
  if (Array.isArray(input.openingHours)) {
    // schema.org OpeningHoursSpecification: dayOfWeek uses the DayOfWeek
    // enumeration; the stored rows follow the JS Date.getDay() convention
    // (0 = Sunday), which maps 1:1 onto the enumeration's order.
    const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
    const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
    const spec = input.openingHours
      .filter(
        (h): h is { day: number; open: string; close: string } =>
          Number.isInteger(h.day) &&
          h.day >= 0 &&
          h.day <= 6 &&
          !h.closed &&
          typeof h.open === "string" &&
          typeof h.close === "string" &&
          HHMM.test(h.open) &&
          HHMM.test(h.close) &&
          h.close > h.open
      )
      .map((h) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: `https://schema.org/${DAY_NAMES[h.day]}`,
        opens: h.open,
        closes: h.close,
      }));
    if (spec.length > 0) {
      storeNode.openingHoursSpecification = spec;
    }
  }

  if (
    typeof input.ratingCount === "number" &&
    input.ratingCount > 0 &&
    typeof input.ratingAvg === "number" &&
    input.ratingAvg > 0
  ) {
    storeNode.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Math.min(5, Math.round(input.ratingAvg * 10) / 10),
      reviewCount: input.ratingCount,
    };
  }

  const breadcrumbs: Array<Record<string, unknown>> = [
    { "@type": "ListItem", position: 1, name: "Marketplace", item: origin },
    { "@type": "ListItem", position: 2, name: "Stores", item: `${origin}/stores` },
    { "@type": "ListItem", position: 3, name: input.name.trim() || slug, item: storeUrl },
  ];
  // Open blog post (migration 2026): the breadcrumb trail runs one level
  // deeper (Store -> Blog -> Post) and the graph gains the BlogPosting node
  // (assembled below, right after the base graph).
  let blogPosting: Record<string, unknown> | null = null;
  if (pageSlug !== "home") {
    const label = (input.pageTitle || pageSlug).trim();
    breadcrumbs.push({
      "@type": "ListItem",
      position: 4,
      name: label,
      item: pageUrl,
    });
    const openPost = input.post;
    if (pageSlug === "blog" && openPost && openPost.slug.trim()) {
      const postUrl = `${storeUrl}/blog/${encodeURIComponent(openPost.slug.trim())}`;
      breadcrumbs.push({
        "@type": "ListItem",
        position: 5,
        name: openPost.title.trim() || openPost.slug.trim(),
        item: postUrl,
      });
      const postImage = (openPost.coverUrl || "").trim();
      const publishedMs = openPost.publishedAt ? Date.parse(openPost.publishedAt) : NaN;
      const updatedMs = openPost.updatedAt ? Date.parse(openPost.updatedAt) : NaN;
      const hasValidPublished = !Number.isNaN(publishedMs);
      const posting: Record<string, unknown> = {
        "@type": "BlogPosting",
        "@id": `${postUrl}#blogposting`,
        headline: openPost.title.trim() || openPost.slug.trim(),
        url: postUrl,
        ...(postImage ? { image: [postImage] } : {}),
        ...(openPost.excerpt && openPost.excerpt.trim()
          ? { description: openPost.excerpt.trim().slice(0, 500) }
          : {}),
        author: { "@type": "Organization", name: input.name.trim() || slug },
        publisher: { "@type": "Organization", name: input.name.trim() || slug },
        mainEntityOfPage: { "@type": "WebPage", "@id": postUrl },
        isPartOf: { "@id": `${storeUrl}#store` },
      };
      if (hasValidPublished) {
        posting.datePublished = new Date(publishedMs).toISOString();
        posting.dateModified = new Date(
          !Number.isNaN(updatedMs) ? updatedMs : publishedMs
        ).toISOString();
      }
      blogPosting = posting;
    }
  }

  const graph: Array<Record<string, unknown>> = [
    storeNode,
    {
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbs,
    },
  ];

  if (blogPosting) {
    graph.push(blogPosting);
  }

  const faqs = (input.faqItems ?? []).filter((f) => f.question.trim() && f.answer.trim());
  if (faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: faqs.slice(0, 20).map((f) => ({
        "@type": "Question",
        name: f.question.trim(),
        acceptedAnswer: {
          "@type": "Answer",
          text: f.answer.trim(),
        },
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
