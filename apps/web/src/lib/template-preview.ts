import type { PageBuilderAST, ProductDTO, StoreDTO } from '@easyshop/shared';
import type { CollectionDTO, StoreReviewDTO } from './studio-api';
import { instantiateTemplateAst, type AgencyTemplate } from './templates';
import { DEMO_PRODUCTS } from './demo-studio-data';

/**
 * Theme gallery preview engine.
 *
 * Builds the exact storefront payload a shopper would see for a candidate
 * template — same AST factory, same renderer contract — so the seller judges
 * the real design instead of a stock photo. All data is synthesized locally;
 * no API calls, no mutations.
 */

export interface TemplatePreviewViewport {
  id: 'desktop' | 'tablet' | 'mobile';
  label: string;
  width: number;
}

export const TEMPLATE_PREVIEW_VIEWPORTS: TemplatePreviewViewport[] = [
  { id: 'desktop', label: 'Desktop', width: 1280 },
  { id: 'tablet', label: 'Tablet', width: 780 },
  { id: 'mobile', label: 'Mobile', width: 390 },
];

export function getTemplatePreviewViewport(id: TemplatePreviewViewport['id']): TemplatePreviewViewport {
  return TEMPLATE_PREVIEW_VIEWPORTS.find((v) => v.id === id) ?? TEMPLATE_PREVIEW_VIEWPORTS[0]!;
}

export interface TemplatePreviewContext {
  /** Seller-entered store name; falls back to the template's own name. */
  storeName?: string;
  /** Seller-entered tagline; falls back to the template hero subheadline. */
  tagline?: string;
  /** Real catalog products when the store already has them. */
  products?: ProductDTO[];
  /** Real store collections when they exist. */
  collections?: CollectionDTO[];
  /** Real store reviews when they exist. */
  reviews?: StoreReviewDTO[];
}

export interface TemplatePreviewPayload {
  store: StoreDTO;
  ast: PageBuilderAST;
  products: ProductDTO[];
  collections: CollectionDTO[];
  reviews: StoreReviewDTO[];
}

const MIN_PREVIEW_PRODUCTS = 3;

function slugifyPreview(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Synthetic store that satisfies the StorefrontRenderer contract for a candidate theme. */
export function buildTemplatePreviewStore(
  template: AgencyTemplate,
  ctx: TemplatePreviewContext = {}
): StoreDTO {
  const name = ctx.storeName?.trim() || template.name;
  const tagline = ctx.tagline?.trim() || template.heroSubheadline;
  const slug = slugifyPreview(`preview-${template.id}`);
  return {
    id: `preview-${template.id}`,
    ownerId: 'preview-owner',
    slug,
    name,
    tagline,
    description: template.description,
    categoryId: template.categoryId,
    subcategoryId: template.subcategoryIds[0] ?? 'general-store',
    logoUrl: template.previewImageUrl,
    coverUrl: template.previewImageUrl,
    currency: 'USD',
    status: 'active',
    isFeatured: false,
    ratingAvg: 0,
    ratingCount: 0,
    followerCount: 0,
    salesCount: 0,
    productCount: 0,
    seoTitle: name,
    seoDescription: tagline,
    ogImageUrl: template.previewImageUrl,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

/** Same AST the seller gets on apply — preview and reality must not diverge. */
export function buildTemplatePreviewAst(
  template: AgencyTemplate,
  ctx: TemplatePreviewContext = {}
): PageBuilderAST {
  return instantiateTemplateAst(template, {
    storeName: ctx.storeName?.trim() || template.name,
    tagline: ctx.tagline?.trim() || template.heroSubheadline,
  });
}

/**
 * Preview catalog: the seller's real products when they already have enough to
 * fill a grid, otherwise category-matched demo products so the theme always
 * renders as a lived-in store instead of empty shells.
 */
export function resolveTemplatePreviewProducts(
  template: AgencyTemplate,
  store: StoreDTO,
  ctx: TemplatePreviewContext = {}
): ProductDTO[] {
  const real = (ctx.products ?? []).filter((p) => p.status === 'active');
  if (real.length >= MIN_PREVIEW_PRODUCTS) return real;

  const demoForCategory = DEMO_PRODUCTS.filter(
    (p) => p.categoryId === template.categoryId && p.status === 'active'
  );
  const demoAny = DEMO_PRODUCTS.filter((p) => p.status === 'active');
  const merged = [...demoForCategory, ...demoAny.filter((p) => !demoForCategory.includes(p))];
  return merged.slice(0, Math.max(MIN_PREVIEW_PRODUCTS, real.length)).map((p) => ({
    ...p,
    storeId: store.id,
  }));
}

function buildTemplatePreviewCollections(
  template: AgencyTemplate,
  store: StoreDTO,
  products: ProductDTO[],
  ctx: TemplatePreviewContext
): CollectionDTO[] {
  if ((ctx.collections ?? []).length >= 2) return ctx.collections!;
  return [
    {
      id: `col-preview-${template.id}-1`,
      storeId: store.id,
      slug: 'signature-edit',
      title: 'Signature Edit',
      description: 'Core studio favorites ready for immediate fulfillment.',
      imageUrl: template.previewImageUrl,
      isPublished: true,
      productIds: products.map((p) => p.id),
    },
    {
      id: `col-preview-${template.id}-2`,
      storeId: store.id,
      slug: 'new-season',
      title: 'Seasonal Release',
      description: 'Latest studio arrivals crafted for lasting performance.',
      imageUrl: template.storyImageUrl,
      isPublished: true,
      productIds: products.slice(0, Math.min(2, products.length)).map((p) => p.id),
    },
  ];
}

/** One call = everything the StorefrontRenderer needs to show the candidate theme. */
export function buildTemplatePreviewPayload(
  template: AgencyTemplate,
  ctx: TemplatePreviewContext = {}
): TemplatePreviewPayload {
  const store = buildTemplatePreviewStore(template, ctx);
  const ast = buildTemplatePreviewAst(template, ctx);
  const products = resolveTemplatePreviewProducts(template, store, ctx);
  const collections = buildTemplatePreviewCollections(template, store, products, ctx);
  const reviews = ctx.reviews ?? [];
  return { store, ast, products, collections, reviews };
}

/** Number of page sections the template ships (shown as concrete card metadata). */
export function countTemplateSections(template: AgencyTemplate): number {
  const ast = buildTemplatePreviewAst(template);
  return ast.pages[0]?.sections.length ?? 0;
}
