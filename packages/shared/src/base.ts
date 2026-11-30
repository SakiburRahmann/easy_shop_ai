/**
 * Base contracts shared by the rest of `@easyshop/shared`.
 *
 * These primitives live in their own module so the studio site document
 * (`site.ts`) can use them without importing `index.ts` — that would create a
 * module cycle. `index.ts` re-exports everything here, so the package's public
 * API is unchanged.
 */
import { z } from 'zod';

export const isoDateTimeSchema = z.iso.datetime();

export const templateIdSchema = z.enum(['classic', 'modern', 'boutique']);
export type TemplateId = z.infer<typeof templateIdSchema>;

export const businessTypeSchema = z.enum([
  'fashion',
  'electronics',
  'beauty',
  'groceries',
  'home',
  'kids',
  'other',
]);
export type BusinessType = z.infer<typeof businessTypeSchema>;

/**
 * Store-builder presets: every business type gets a starter category tree and
 * a sensible default template. The API seeds these categories when a shop is
 * created, so the AI has a real catalog structure from minute one.
 */
export const BUSINESS_TYPE_PRESETS = {
  fashion: {
    label: 'Fashion & apparel',
    blurb: 'Clothing, sarees, panjabis and accessories',
    categories: ['T-Shirts', 'Shirts', 'Sarees', 'Panjabi', 'Kids', 'Accessories'],
    suggestedTemplate: 'modern',
  },
  electronics: {
    label: 'Electronics',
    blurb: 'Phones, audio, chargers and gadgets',
    categories: ['Phones', 'Audio', 'Chargers', 'Accessories'],
    suggestedTemplate: 'classic',
  },
  beauty: {
    label: 'Beauty & care',
    blurb: 'Skincare, makeup, haircare and fragrance',
    categories: ['Skincare', 'Makeup', 'Haircare', 'Fragrance'],
    suggestedTemplate: 'boutique',
  },
  groceries: {
    label: 'Groceries',
    blurb: 'Staples, snacks, beverages and household',
    categories: ['Rice & staples', 'Snacks', 'Beverages', 'Household'],
    suggestedTemplate: 'classic',
  },
  home: {
    label: 'Home & living',
    blurb: 'Kitchen, decor, bedding and storage',
    categories: ['Kitchen', 'Decor', 'Bedding', 'Storage'],
    suggestedTemplate: 'boutique',
  },
  kids: {
    label: 'Kids & toys',
    blurb: 'Clothing, toys and school supplies',
    categories: ['Clothing', 'Toys', 'School'],
    suggestedTemplate: 'modern',
  },
  other: {
    label: 'Something else',
    blurb: 'Start with a general store and shape it yourself',
    categories: ['New arrivals', 'Best sellers', 'Accessories'],
    suggestedTemplate: 'classic',
  },
} as const satisfies Record<
  BusinessType,
  {
    label: string;
    blurb: string;
    categories: readonly string[];
    suggestedTemplate: TemplateId;
  }
>;

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const themeRadiusSchema = z.enum(['sharp', 'soft', 'round']);
export type ThemeRadius = z.infer<typeof themeRadiusSchema>;

/** Palette and typography. Colours are validated; contrast is repaired server-side. */
export const themeTokensSchema = z.object({
  primary: hexColorSchema,
  accent: hexColorSchema,
  surface: hexColorSchema,
  ink: hexColorSchema,
  muted: hexColorSchema,
  font: z.enum(['sans', 'serif']),
  radius: themeRadiusSchema,
});
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

/**
 * House presets: the curated starting points every shop can use, and the
 * deterministic fallback when a library preset cannot be applied.
 */
export const THEME_PRESETS = {
  classic: {
    header: 'compact',
    hero: 'browse',
    catalog: 'dense',
    display: 'neutral',
    density: 'balanced',
    nav: 'categories',
    sections: ['announcement', 'intro', 'catalog', 'trust', 'policies'],
    surface: '#ffffff',
    ink: '#111214',
    muted: '#6d7076',
    accent: '#f59e0b',
    radius: 'sharp',
    font: 'sans',
  },
  modern: {
    header: 'overlay',
    hero: 'collage',
    catalog: 'gallery',
    display: 'grotesque',
    density: 'airy',
    nav: 'categories',
    sections: ['hero', 'categoryCollage', 'rail', 'catalog', 'story', 'trust'],
    surface: '#f4f4f3',
    ink: '#0d0e10',
    muted: '#5c6066',
    accent: '#f59e0b',
    radius: 'soft',
    font: 'sans',
  },
  boutique: {
    header: 'masthead',
    hero: 'editorial',
    catalog: 'atelier',
    display: 'serif',
    density: 'airy',
    nav: 'collections',
    sections: ['hero', 'categoryIndex', 'catalog', 'story', 'policies'],
    surface: '#ffffff',
    ink: '#171512',
    muted: '#7b746b',
    accent: '#c9a227',
    radius: 'sharp',
    font: 'serif',
  },
} as const satisfies Record<TemplateId, Record<string, unknown>>;
