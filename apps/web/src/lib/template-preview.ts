import type { PageBuilderAST, ProductDTO, StoreDTO } from '@easyshop/shared';
import type { CollectionDTO, StorefrontPayload } from './studio-api';
import { UNSPLASH_HOST } from './img-variants';
import { DEMO_PRODUCTS } from './demo-studio-data';
import { instantiateTemplateAst, type AgencyTemplate } from './templates';

const PREVIEW_OWNER_ID = '00000000-0000-4000-8000-000000000099';
const PREVIEW_RATINGS: Array<{ rating: 5; title: string; body: string; authorName: string; createdAt: string }> = [
  {
    rating: 5,
    title: 'Exactly the look we wanted for the launch',
    body: 'Applied this theme in the editor and published the same afternoon — the storefront reads like an agency build.',
    authorName: 'Dana K.',
    createdAt: '2026-12-01T09:15:00Z',
  },
  {
    rating: 5,
    title: 'Preview sold us in seconds',
    body: 'Watched the live preview with our own colors before committing — zero surprises after publish.',
    authorName: 'Marcus T.',
    createdAt: '2026-11-24T16:40:00Z',
  },
];

/**
 * Host-exact Unsplash URL check (CodeQL #4): the old substring
 * `includes(UNSPLASH_HOST)` accepted spoof forms — attacker-controlled
 * suffix hosts (unsplash name embedded in a longer hostname), userinfo
 * tricks, and unsplash names embedded in a query string. Parse and compare
 * the hostname instead — same allowlist pattern as img-variants.thumbnailUrl.
 * The concrete spoof forms are pinned in template-preview.test.ts.
 */
function isUnsplashImageUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  return parsed.protocol === 'https:' && parsed.hostname === UNSPLASH_HOST;
}

export function collectTemplateImages(template: AgencyTemplate): string[] {
  const urls: string[] = [template.previewImageUrl, template.storyImageUrl];
  const walk = (node: unknown, depth: number): void => {
    if (depth > 6 || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (typeof value === 'string' && value.startsWith('https://')) {
        const looksLikeImage =
          isUnsplashImageUrl(value) ||
          /\.(jpe?g|png|webp|avif)(\?|$)/.test(value) ||
          /image|photo|cover|hero|src/i.test(key);
        if (looksLikeImage && !urls.includes(value)) urls.push(value);
      } else if (value && typeof value === 'object') {
        walk(value, depth + 1);
      }
    }
  };
  if (template.extraSection) walk(template.extraSection, 0);
  return urls.filter(Boolean).slice(0, 4);
}

function fulfillmentForCategory(categoryId: string): ProductDTO['fulfillmentType'] {
  if (categoryId === 'digital-products-b2b') return 'digital';
  if (categoryId === 'services-bookings-events') return 'service';
  return 'physical';
}

function synthesizePreviewProducts(template: AgencyTemplate, store: StoreDTO): ProductDTO[] {
  const images = collectTemplateImages(template);
  const fulfillmentType = fulfillmentForCategory(template.categoryId);
  const basePriceCents = fulfillmentType === 'digital' ? 7900 : fulfillmentType === 'service' ? 24000 : 12800;
  const count = Math.max(3, Math.min(images.length, 4));
  return Array.from({ length: count }, (_, i) => {
    const priceCents = basePriceCents + i * 3100;
    const name = `Signature Release ${String(i + 1).padStart(2, '0')}`;
    return {
      id: `preview-prod-${template.id}-${i + 1}`,
      storeId: store.id,
      storeName: store.name,
      storeSlug: store.slug,
      storeCurrency: store.currency,
      slug: `preview-${template.id}-${i + 1}`,
      title: name,
      subtitle: template.badge,
      description: template.storyBody,
      brand: store.name,
      fulfillmentType,
      categoryId: template.categoryId,
      subcategoryId: template.subcategoryIds[0] ?? 'general-store',
      priceCents,
      compareAtPriceCents: priceCents + 4000,
      stockQty: 24,
      trackInventory: true,
      serviceSlots: [],
      wholesaleTiers: [{ minQty: 5, unitPriceCents: Math.round(priceCents * 0.85) }],
      images: images.length > 0 ? [images[i % images.length]!] : [],
      specs: { Collection: template.badge, Edition: `No. ${i + 1}` },
      tags: [template.categoryId.replace(/-/g, ' '), 'preview'],
      status: 'active' as const,
      isFeatured: i === 0,
      ratingAvg: 4.8,
      ratingCount: 12 + i * 7,
      salesCount: 18 + i * 9,
      createdAt: '2026-12-01T12:00:00Z',
    } satisfies ProductDTO;
  });
}

function remapDemoProducts(pool: ProductDTO[], store: StoreDTO): ProductDTO[] {
  return pool.map((p, i) => ({
    ...p,
    id: `preview-prod-${store.id.slice(-4)}-${i + 1}`,
    storeId: store.id,
    storeName: store.name,
    storeSlug: store.slug,
    storeCurrency: store.currency,
    brand: store.name,
    slug: `preview-${p.slug}`,
  }));
}

export interface TemplatePreviewOptions {
  /** Overrides the store name shown in the preview (e.g. the name being typed in the wizard). */
  storeName?: string;
}

/**
 * Builds a fully self-contained storefront payload for previewing a blueprint
 * BEFORE it is applied. Reuses the shared demo catalog when a demo store
 * matches the template's category (so product cards look plausible), and falls
 * back to synthesized products built from the template's own imagery and copy.
 */
export function buildTemplatePreviewPayload(
  template: AgencyTemplate,
  opts: TemplatePreviewOptions = {},
): StorefrontPayload {
  const storeName = opts.storeName?.trim() || template.name;
  const store: StoreDTO = {
    id: `preview-store-${template.id}`,
    ownerId: PREVIEW_OWNER_ID,
    slug: `preview-${template.id}`,
    name: storeName,
    tagline: template.heroSubheadline,
    description: template.description,
    categoryId: template.categoryId,
    subcategoryId: template.subcategoryIds[0] ?? 'general-store',
    logoUrl: template.storyImageUrl,
    coverUrl: template.previewImageUrl,
    currency: 'USD',
    status: 'active',
    isFeatured: false,
    ratingAvg: 4.8,
    ratingCount: PREVIEW_RATINGS.length,
    followerCount: 120,
    salesCount: 96,
    productCount: 0,
    seoTitle: `${storeName} — ${template.badge}`,
    seoDescription: template.heroSubheadline,
    ogImageUrl: template.previewImageUrl,
    createdAt: '2026-12-01T12:00:00Z',
  };

  const matched = DEMO_PRODUCTS.filter((p) => p.categoryId === template.categoryId);
  const products =
    matched.length >= 2
      ? remapDemoProducts(matched.slice(0, 4), store)
      : synthesizePreviewProducts(template, store);

  const ast: PageBuilderAST = instantiateTemplateAst(template, {
    storeName,
    tagline: template.heroSubheadline,
  });

  const collections: CollectionDTO[] = [
    {
      id: `preview-col-${template.id}-1`,
      storeId: store.id,
      slug: 'signature-edit',
      title: 'Signature Edit',
      description: template.heroSubheadline,
      imageUrl: template.previewImageUrl,
      isPublished: true,
      productIds: products.map((p) => p.id),
    },
    {
      id: `preview-col-${template.id}-2`,
      storeId: store.id,
      slug: 'new-season',
      title: 'Seasonal Release',
      description: template.storyTitle,
      imageUrl: template.storyImageUrl,
      isPublished: true,
      productIds: products.slice(0, 2).map((p) => p.id),
    },
  ];

  return {
    store,
    website: {
      id: `preview-web-${template.id}`,
      storeId: store.id,
      templateId: template.id,
      ast,
      draftAst: ast,
      publishedAst: ast,
      publishedAt: '2026-12-01T12:00:00Z',
      version: 1,
    },
    collections,
    products,
    reviews: PREVIEW_RATINGS.map((r, i) => ({ id: `preview-rev-${i + 1}`, ...r })),
    ai: {
      enabled: true,
      personaName: `${storeName} Concierge`,
    },
  };
}
