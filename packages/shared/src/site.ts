/**
 * Studio site document — the seller-authored storefront.
 *
 * Merged from the Mercato Studio builder onto EasyShopAI's contracts: a shop
 * owns ONE editable document (pages → ordered sections → optional elements),
 * stored in `shops.site`. The seller composes pages; the platform renders them
 * with a shared section kit. Nothing here generates code, and no section carries
 * commerce state: catalog sections always read the live shop catalog.
 *
 * Everything in this file is pure and shared by the API (validation/repair) and
 * the web app (editor operations, starter templates), so both agree on what a
 * valid document is (AGENTS.md rule #1).
 */
import { z } from 'zod';
import {
  BUSINESS_TYPE_PRESETS,
  THEME_PRESETS,
  hexColorSchema,
  isoDateTimeSchema,
  templateIdSchema,
  themeRadiusSchema,
  themeTokensSchema,
  type BusinessType,
  type TemplateId,
  type ThemeTokens,
} from './base';

/**
 * Image source: an absolute http(s) URL (uploads, CDN) or a site-relative path
 * such as `/templates/coza/hero.jpg`. Never `javascript:` or data URLs.
 */
export const imageSourceSchema = z
  .string()
  .max(700)
  .refine(
    (value) => /^https?:\/\/[^\s]+$/i.test(value) || /^\/[^\s]*$/.test(value),
    'absolute URL or site-relative path',
  );

/* ══════════════════════════════════════════════════════════════ pages ═════ */

/** Built-in pages every shop has. Custom pages are additional slugs. */
export const SITE_PAGE_KEYS = ['home', 'shop', 'about', 'contact', 'blog', 'special'] as const;
export type BuiltinSitePage = (typeof SITE_PAGE_KEYS)[number];
export const SITE_PAGE_LABELS: Record<BuiltinSitePage, string> = {
  home: 'Home',
  shop: 'Shop',
  about: 'About',
  contact: 'Contact',
  blog: 'Journal',
  special: 'Collection',
};

const pageKeySchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'lowercase letters, digits and hyphens');

/* ═══════════════════════════════════════════════════════════ sections ═════ */

/**
 * Section library. Every type renders from either live shop data or copy the
 * seller wrote — there is no commerce state inside a section, and no section
 * can invent a product, price or policy.
 */
export const SITE_SECTION_TYPES = [
  'hero',
  'featured-catalog',
  'shop-catalog',
  'editorial-banner',
  'collage-gallery',
  'feature-highlights',
  'testimonials',
  'faq-accordion',
  'rich-text',
  'stats-bar',
  'pricing-table',
  'video-showcase',
  'element-canvas',
  'blog-feed',
  'about-story',
  'contact-panel',
] as const;
export type SiteSectionType = (typeof SITE_SECTION_TYPES)[number];
export const siteSectionTypeSchema = z.enum(SITE_SECTION_TYPES);

/** A short, seller-written list of items (testimonial, FAQ, highlight, post…). */
export const siteItemSchema = z.object({
  id: z.string().min(1).max(60),
  title: z.string().max(120),
  subtitle: z.string().max(120).optional(),
  body: z.string().max(1200).optional(),
  imageUrl: imageSourceSchema.optional(),
  badge: z.string().max(32).optional(),
  ctaLabel: z.string().max(32).optional(),
});
export type SiteItem = z.infer<typeof siteItemSchema>;

/* ═══════════════════════════════════════════════════════════ elements ═════ */

export const SITE_ELEMENT_TYPES = [
  'heading',
  'text',
  'button',
  'image',
  'badge',
  'divider',
  'spacer',
  'feature-card',
  'pricing-tier',
  'video-embed',
] as const;
export type SiteElementType = (typeof SITE_ELEMENT_TYPES)[number];
export const siteElementTypeSchema = z.enum(SITE_ELEMENT_TYPES);

export const SITE_ELEMENT_LABELS: Record<SiteElementType, string> = {
  heading: 'Heading',
  text: 'Text',
  button: 'Button',
  image: 'Image',
  badge: 'Badge',
  divider: 'Divider',
  spacer: 'Spacer',
  'feature-card': 'Feature card',
  'pricing-tier': 'Pricing card',
  'video-embed': 'Video',
};

const px = (max: number) => z.number().int().min(0).max(max);

/** Per-element styling, mirroring the builder's inspector. All optional. */
export const siteElementStyleSchema = z.object({
  textColor: hexColorSchema.optional(),
  backgroundColor: hexColorSchema.optional(),
  fontFamily: z.enum(['sans', 'serif', 'mono']).optional(),
  fontSizePx: px(96).optional(),
  fontWeight: z.enum(['400', '500', '600', '700']).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
  lineHeight: z.number().min(0.8).max(2.4).optional(),
  letterSpacingEm: z.number().min(-0.1).max(0.4).optional(),
  textTransform: z.enum(['none', 'uppercase']).optional(),
  paddingTopPx: px(160).optional(),
  paddingBottomPx: px(160).optional(),
  paddingXPx: px(120).optional(),
  marginBottomPx: px(160).optional(),
  borderRadiusPx: px(48).optional(),
  hideOnDesktop: z.boolean().optional(),
  hideOnMobile: z.boolean().optional(),
});
export type SiteElementStyle = z.infer<typeof siteElementStyleSchema>;

export const siteElementSchema = z.object({
  id: z.string().min(1).max(60),
  type: siteElementTypeSchema,
  content: z.string().max(600).optional(),
  subContent: z.string().max(600).optional(),
  imageUrl: imageSourceSchema.optional(),
  ctaPage: pageKeySchema.optional(),
  externalUrl: z.url().max(700).optional(),
  badge: z.string().max(32).optional(),
  buttonVariant: z.enum(['solid', 'outline', 'ghost']).optional(),
  spacerHeightPx: px(240).optional(),
  style: siteElementStyleSchema.optional(),
});
export type SiteElement = z.infer<typeof siteElementSchema>;

/* ════════════════════════════════════════════════════════════ section ═════ */

export const siteSectionSchema = z.object({
  id: z.string().min(1).max(60),
  type: siteSectionTypeSchema,
  label: z.string().min(1).max(60),
  visible: z.boolean(),
  /** Palette band the section paints on. */
  background: z.enum(['canvas', 'surface', 'accent', 'ink']),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  eyebrow: z.string().max(120).optional(),
  heading: z.string().max(120).optional(),
  subheading: z.string().max(240).optional(),
  body: z.string().max(1200).optional(),
  imageUrl: imageSourceSchema.optional(),
  videoUrl: z.url().max(700).optional(),
  ctaLabel: z.string().max(32).optional(),
  ctaPage: pageKeySchema.optional(),
  secondaryCtaLabel: z.string().max(32).optional(),
  secondaryCtaPage: pageKeySchema.optional(),
  items: z.array(siteItemSchema).max(12).optional(),
  elements: z.array(siteElementSchema).max(24).optional(),
});
export type SiteSection = z.infer<typeof siteSectionSchema>;

/* ══════════════════════════════════════════════════════════════ header ════ */

export const siteHeaderSchema = z.object({
  layout: z.enum(['compact', 'centered', 'minimal']),
  sticky: z.boolean(),
  showCart: z.boolean(),
  showAi: z.boolean(),
  nav: z.array(z.object({ label: z.string().min(1).max(24), page: pageKeySchema })).max(8),
});
export type SiteHeader = z.infer<typeof siteHeaderSchema>;

export const siteFooterSchema = z.object({
  layout: z.enum(['columns', 'minimal']),
  note: z.string().max(300).optional(),
  copyright: z.string().max(160).optional(),
});
export type SiteFooter = z.infer<typeof siteFooterSchema>;

export const siteAnnouncementSchema = z.object({
  enabled: z.boolean(),
  text: z.string().max(120),
});

/* ═══════════════════════════════════════════════════════════ document ═════ */

export const siteDocumentSchema = z.object({
  version: z.literal(1),
  /** Starter this document was seeded from (provenance + "start over"). */
  templateId: templateIdSchema,
  tokens: themeTokensSchema,
  announcement: siteAnnouncementSchema.optional(),
  header: siteHeaderSchema,
  footer: siteFooterSchema,
  /** Ordered sections per page. `home` and `shop` are always present. */
  pages: z.record(pageKeySchema, z.array(siteSectionSchema).min(1).max(20)),
  customPages: z.array(z.object({ slug: pageKeySchema, label: z.string().min(1).max(40) })).max(6),
  updatedAt: isoDateTimeSchema,
});
export type SiteDocument = z.infer<typeof siteDocumentSchema>;
export type SitePages = SiteDocument['pages'];

/* ═══════════════════════════════════════════════════════ id generation ════ */

let counter = 0;
/** Short, collision-resistant id. Works in Workers and browsers. */
export function siteId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`.slice(0, 56);
}

/* ═══════════════════════════════════════════════ starter documents ════════ */

export interface StarterShopInput {
  name: string;
  description?: string | null;
  businessType: BusinessType;
  templateId: TemplateId;
  contact?: { phone?: string; email?: string; facebook?: string };
  policies?: { returnPolicy?: string; notes?: string };
  deliveryZones?: Array<{ name: string; charge: number; etaDays: number }>;
  categories?: string[];
}

function starterTokens(templateId: TemplateId): ThemeTokens {
  const preset = THEME_PRESETS[templateId];
  return {
    primary: preset.accent.toLowerCase(),
    accent: preset.accent.toLowerCase(),
    surface: preset.surface.toLowerCase(),
    ink: preset.ink.toLowerCase(),
    muted: preset.muted.toLowerCase(),
    font: preset.font,
    radius: preset.radius,
  };
}

function sectionLabel(type: SiteSectionType): string {
  const labels: Record<SiteSectionType, string> = {
    hero: 'Hero',
    'featured-catalog': 'Featured products',
    'shop-catalog': 'Catalog',
    'editorial-banner': 'Story banner',
    'collage-gallery': 'Photo collage',
    'feature-highlights': 'Highlights',
    testimonials: 'Testimonials',
    'faq-accordion': 'FAQ',
    'rich-text': 'Statement',
    'stats-bar': 'Numbers',
    'pricing-table': 'Pricing',
    'video-showcase': 'Video',
    'element-canvas': 'Custom block',
    'blog-feed': 'Journal',
    'about-story': 'About',
    'contact-panel': 'Contact',
  };
  return labels[type];
}

export function newSection(
  type: SiteSectionType,
  overrides: Partial<SiteSection> = {},
): SiteSection {
  return {
    id: siteId(type.replace('-', '_')),
    type,
    label: sectionLabel(type),
    visible: true,
    background: type === 'hero' || type === 'contact-panel' ? 'accent' : 'canvas',
    ...overrides,
  };
}

/**
 * A deterministic first draft for a shop. Uses only real shop data (name,
 * description, contact, delivery, policies) plus neutral prompts the seller
 * edits — never invented prices, stock, ratings or opening years.
 */
export function buildStarterSite(
  shop: StarterShopInput,
  templateId: TemplateId = shop.templateId,
  now: string = new Date().toISOString(),
): SiteDocument {
  const business = BUSINESS_TYPE_PRESETS[shop.businessType];
  const zones = shop.deliveryZones ?? [];
  const phone = shop.contact?.phone;
  const email = shop.contact?.email;
  const returnPolicy = shop.policies?.returnPolicy;
  const about = shop.description?.trim() || shop.policies?.notes?.trim();

  const home: SiteSection[] = [
    newSection('hero', {
      background: 'accent',
      eyebrow: business.label,
      heading: shop.name,
      subheading: shop.description?.trim() || `Shop ${business.blurb.toLowerCase()}.`,
      ctaLabel: 'Shop the catalog',
      ctaPage: 'shop',
      secondaryCtaLabel: about ? 'Our story' : undefined,
      secondaryCtaPage: about ? 'about' : undefined,
      items: [],
    }),
    newSection('featured-catalog', {
      heading: 'Featured products',
      subheading: 'Picked from the live catalog — prices and stock are always current.',
      columns: 3,
      ctaLabel: 'View all',
      ctaPage: 'shop',
    }),
    newSection('rich-text', {
      background: 'surface',
      eyebrow: 'Why shop here',
      heading: about ? 'A little about us' : 'Built around the catalog',
      body:
        about ||
        `Every product listed by ${shop.name} is available for cash on delivery. Ask the shop assistant about stock, sizes and delivery.`,
      ctaLabel: 'See the catalog',
      ctaPage: 'shop',
    }),
    newSection('feature-highlights', {
      eyebrow: 'Ordering',
      heading: 'How it works',
      items: [
        {
          id: siteId('item'),
          title: 'Cash on delivery',
          subtitle: 'Pay when the order arrives — no online payment needed.',
        },
        {
          id: siteId('item'),
          title: zones.length
            ? `${zones.length} delivery zone${zones.length === 1 ? '' : 's'}`
            : 'Delivery charges',
          subtitle: zones.length
            ? zones.map((zone) => `${zone.name} ৳${zone.charge}`).join(' · ')
            : 'Confirmed by the shop before dispatch.',
        },
        {
          id: siteId('item'),
          title: 'Ask the assistant',
          subtitle: 'Stock, sizes, bargains and delivery — answered from this catalog.',
        },
      ],
    }),
  ];

  const shopPage: SiteSection[] = [
    newSection('shop-catalog', {
      eyebrow: `${shop.name} · Catalog`,
      heading: 'All products',
      subheading: 'Filter by category, check live stock and add to your cart.',
    }),
    newSection('faq-accordion', {
      background: 'surface',
      eyebrow: 'Good to know',
      heading: 'Orders, delivery and returns',
      items: [
        {
          id: siteId('item'),
          title: 'How do I place an order?',
          body: 'Add products to the cart and check out with your name, phone and address. The shop confirms the delivery charge from its zones; payment is cash on delivery.',
        },
        {
          id: siteId('item'),
          title: 'What does delivery cost?',
          body: zones.length
            ? zones
                .map((zone) => `${zone.name}: ৳${zone.charge}, about ${zone.etaDays} day(s)`)
                .join('\n')
            : 'The shop confirms delivery charges with you before dispatch.',
        },
        {
          id: siteId('item'),
          title: 'Can I return an item?',
          body: returnPolicy || 'Ask the shop about returns before ordering.',
        },
      ],
    }),
  ];

  const aboutPage: SiteSection[] = [
    newSection('about-story', {
      eyebrow: business.label,
      heading: about ? `About ${shop.name}` : shop.name,
      body:
        about ||
        `${shop.name} sells ${business.blurb.toLowerCase()} with cash-on-delivery ordering.\n\nUse the assistant to ask about stock, sizes, prices and delivery.`,
      items: [
        ...(phone ? [{ id: siteId('item'), title: 'Phone', subtitle: phone }] : []),
        ...(email ? [{ id: siteId('item'), title: 'Email', subtitle: email }] : []),
        ...(shop.contact?.facebook
          ? [{ id: siteId('item'), title: 'Facebook', subtitle: shop.contact.facebook }]
          : []),
      ],
    }),
  ];

  const contactPage: SiteSection[] = [
    newSection('contact-panel', {
      background: 'surface',
      eyebrow: 'Contact',
      heading: `Reach ${shop.name}`,
      subheading: phone || email ? undefined : 'The shop replies through its pages.',
    }),
  ];

  const blogPage: SiteSection[] = [
    newSection('blog-feed', {
      eyebrow: 'Journal',
      heading: 'Notes from the shop',
      subheading: 'Add a post below to publish an update for customers.',
      items: [],
    }),
  ];

  const specialPage: SiteSection[] = [
    newSection('collage-gallery', {
      background: 'surface',
      eyebrow: 'Lookbook',
      heading: 'From the shop',
      items: [],
    }),
  ];

  return siteDocumentSchema.parse({
    version: 1,
    templateId,
    tokens: starterTokens(templateId),
    announcement: { enabled: false, text: '' },
    header: {
      layout: 'compact',
      sticky: true,
      showCart: true,
      showAi: true,
      nav: [
        { label: 'Home', page: 'home' },
        { label: 'Shop', page: 'shop' },
        { label: 'About', page: 'about' },
        { label: 'Contact', page: 'contact' },
      ],
    },
    footer: { layout: 'columns' },
    pages: {
      home,
      shop: shopPage,
      about: aboutPage,
      contact: contactPage,
      blog: blogPage,
      special: specialPage,
    },
    customPages: [],
    updatedAt: now,
  });
}

/* ══════════════════════════════════════════════════ pure page/section ops ═ */

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function withPage(doc: SiteDocument, page: string, sections: SiteSection[]): SiteDocument {
  return {
    ...doc,
    pages: { ...doc.pages, [page]: sections },
    updatedAt: new Date().toISOString(),
  };
}

export function pageSections(doc: SiteDocument, page: string): SiteSection[] {
  return doc.pages[page] ?? [];
}

export function addSection(doc: SiteDocument, page: string, section: SiteSection): SiteDocument {
  return withPage(doc, page, [...pageSections(doc, page), section]);
}

export function updateSection(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  patch: Partial<SiteSection>,
): SiteDocument {
  return withPage(
    doc,
    page,
    pageSections(doc, page).map((section) =>
      section.id === sectionId ? { ...section, ...patch } : section,
    ),
  );
}

export function moveSection(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  direction: 'up' | 'down',
): SiteDocument {
  const sections = [...pageSections(doc, page)];
  const index = sections.findIndex((section) => section.id === sectionId);
  if (index < 0) return doc;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= sections.length) return doc;
  const moved = sections[index];
  if (!moved) return doc;
  sections.splice(index, 1);
  sections.splice(target, 0, moved);
  return withPage(doc, page, sections);
}

export function duplicateSection(doc: SiteDocument, page: string, sectionId: string): SiteDocument {
  const sections = [...pageSections(doc, page)];
  const index = sections.findIndex((section) => section.id === sectionId);
  if (index < 0) return doc;
  const copy = clone(sections[index]) as SiteSection;
  copy.id = siteId(copy.type.replace('-', '_'));
  copy.label = `${copy.label} (copy)`;
  copy.items = copy.items?.map((item) => ({ ...item, id: siteId('item') }));
  copy.elements = copy.elements?.map((element) => ({ ...element, id: siteId('el') }));
  sections.splice(index + 1, 0, copy);
  return withPage(doc, page, sections);
}

export function deleteSection(doc: SiteDocument, page: string, sectionId: string): SiteDocument {
  const sections = pageSections(doc, page);
  // A page never becomes empty: the editor always keeps one section to edit.
  if (sections.length <= 1) return doc;
  return withPage(
    doc,
    page,
    sections.filter((section) => section.id !== sectionId),
  );
}

/* ═════════════════════════════════════════════════════════ element ops ═══ */

export function addElement(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  element: SiteElement,
): SiteDocument {
  const section = pageSections(doc, page).find((entry) => entry.id === sectionId);
  if (!section) return doc;
  return updateSection(doc, page, sectionId, {
    elements: [...(section.elements ?? []), element],
  });
}

export function updateElement(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  elementId: string,
  patch: Partial<SiteElement>,
): SiteDocument {
  const section = pageSections(doc, page).find((entry) => entry.id === sectionId);
  if (!section?.elements) return doc;
  return updateSection(doc, page, sectionId, {
    elements: section.elements.map((element) =>
      element.id === elementId ? { ...element, ...patch } : element,
    ),
  });
}

export function moveElement(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  elementId: string,
  direction: 'up' | 'down',
): SiteDocument {
  const section = pageSections(doc, page).find((entry) => entry.id === sectionId);
  const elements = [...(section?.elements ?? [])];
  const index = elements.findIndex((element) => element.id === elementId);
  if (index < 0) return doc;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= elements.length) return doc;
  const moved = elements[index];
  if (!moved) return doc;
  elements.splice(index, 1);
  elements.splice(target, 0, moved);
  return updateSection(doc, page, sectionId, { elements });
}

export function duplicateElement(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  elementId: string,
): SiteDocument {
  const section = pageSections(doc, page).find((entry) => entry.id === sectionId);
  const elements = [...(section?.elements ?? [])];
  const index = elements.findIndex((element) => element.id === elementId);
  if (index < 0) return doc;
  const copy = { ...clone(elements[index]), id: siteId('el') } as SiteElement;
  elements.splice(index + 1, 0, copy);
  return updateSection(doc, page, sectionId, { elements });
}

export function deleteElement(
  doc: SiteDocument,
  page: string,
  sectionId: string,
  elementId: string,
): SiteDocument {
  const section = pageSections(doc, page).find((entry) => entry.id === sectionId);
  if (!section?.elements) return doc;
  return updateSection(doc, page, sectionId, {
    elements: section.elements.filter((element) => element.id !== elementId),
  });
}

/** A sensible blank element for the element library. */
export function newElement(type: SiteElementType): SiteElement {
  const base = { id: siteId('el'), type } as SiteElement;
  switch (type) {
    case 'heading':
      return { ...base, content: 'Section heading', style: { fontSizePx: 32, fontWeight: '600' } };
    case 'text':
      return { ...base, content: 'Write your copy here. Keep it short and useful.' };
    case 'button':
      return { ...base, content: 'Shop now', ctaPage: 'shop', buttonVariant: 'solid' };
    case 'image':
      return { ...base, content: 'Image description' };
    case 'badge':
      return { ...base, content: 'New' };
    case 'divider':
      return base;
    case 'spacer':
      return { ...base, spacerHeightPx: 48 };
    case 'feature-card':
      return { ...base, content: 'Feature title', subContent: 'One line about it.' };
    case 'pricing-tier':
      return { ...base, content: 'Bundle', subContent: 'Ask the shop', badge: 'Popular' };
    case 'video-embed':
    default:
      return base;
  }
}

/* ═════════════════════════════════════════════════════ repair / defaults ═ */

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0;
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Repairs a document so an impossible value can never reach the page: readable
 * palette, unique ids, a non-empty home/shop page, nav links that exist, and
 * bounded custom pages. Idempotent — safe to run on every write and every read.
 */
export function repairSiteDocument(doc: SiteDocument): SiteDocument {
  const tokens = { ...doc.tokens };
  const light = relativeLuminance(tokens.surface) > 0.4;
  if (contrastRatio(tokens.ink, tokens.surface) < 4.5) tokens.ink = light ? '#111214' : '#f7f7f6';
  if (contrastRatio(tokens.muted, tokens.surface) < 3) tokens.muted = light ? '#5c6066' : '#c9cbcf';
  if (contrastRatio(tokens.primary, '#ffffff') < 2.5) tokens.primary = '#2f52e8';
  tokens.font = tokens.font === 'serif' ? 'serif' : 'sans';
  tokens.radius = themeRadiusSchema.safeParse(tokens.radius).success ? tokens.radius : 'soft';

  const seen = new Set<string>();
  const pages: SitePages = {};
  for (const [page, sections] of Object.entries(doc.pages)) {
    const key = pageKeySchema.safeParse(page);
    if (!key.success || !Array.isArray(sections) || sections.length === 0) continue;
    const kept: SiteSection[] = [];
    for (const section of sections) {
      const parsed = siteSectionSchema.safeParse(section);
      if (!parsed.success) continue;
      const value = parsed.data;
      if (seen.has(value.id)) value.id = siteId(value.type.replace('-', '_'));
      seen.add(value.id);
      value.items = value.items?.map((item) =>
        seen.has(item.id) ? { ...item, id: siteId('item') } : item,
      );
      for (const item of value.items ?? []) seen.add(item.id);
      if (value.elements) {
        value.elements = value.elements.map((element) =>
          seen.has(element.id) ? { ...element, id: siteId('el') } : element,
        );
        for (const element of value.elements) seen.add(element.id);
      }
      kept.push(value);
    }
    if (kept.length) pages[key.data] = kept.slice(0, 20);
  }

  const fallback = () =>
    newSection('rich-text', {
      background: 'surface',
      heading: doc.tokens ? 'Add your first section' : 'Welcome',
      body: 'Use the section library to build this page.',
    });
  const home = pages.home?.length ? pages.home : [fallback()];
  const shopPage = pages.shop?.length
    ? pages.shop
    : [newSection('shop-catalog', { heading: 'All products' })];

  const customPages = doc.customPages
    .filter((page) => pageKeySchema.safeParse(page.slug).success && !pages[page.slug])
    .slice(0, 6);

  const availablePages = new Set([
    ...SITE_PAGE_KEYS,
    ...Object.keys(pages),
    ...customPages.map((page) => page.slug),
  ]);
  const nav = doc.header.nav.filter((link) => availablePages.has(link.page)).slice(0, 8);

  return {
    ...doc,
    tokens,
    pages: { ...pages, home, shop: shopPage },
    customPages,
    header: {
      ...doc.header,
      nav: nav.length
        ? nav
        : [
            { label: 'Home', page: 'home' },
            { label: 'Shop', page: 'shop' },
          ],
    },
    footer: { ...doc.footer, note: doc.footer.note?.slice(0, 300) },
    updatedAt: new Date().toISOString(),
  };
}

/** Parses an unknown row value; returns null instead of throwing. */
export function parseSiteDocument(raw: unknown): SiteDocument | null {
  if (!raw) return null;
  const parsed = siteDocumentSchema.safeParse(raw);
  if (!parsed.success) return null;
  try {
    return repairSiteDocument(parsed.data);
  } catch {
    return null;
  }
}

/** Section library for the editor's "add section" list. */
export const SITE_SECTION_LIBRARY: Array<{
  type: SiteSectionType;
  title: string;
  description: string;
}> = [
  {
    type: 'hero',
    title: 'Hero banner',
    description: 'Headline, short intro and up to two buttons.',
  },
  {
    type: 'featured-catalog',
    title: 'Featured products',
    description: 'Live products from your catalog, 2–4 per row.',
  },
  {
    type: 'shop-catalog',
    title: 'Full catalog',
    description: 'Searchable, filterable product grid with live stock.',
  },
  {
    type: 'editorial-banner',
    title: 'Image + story',
    description: 'Photograph beside copy, with a call to action.',
  },
  {
    type: 'collage-gallery',
    title: 'Photo collage',
    description: 'Two to four images in a mixed grid.',
  },
  {
    type: 'feature-highlights',
    title: 'Highlights',
    description: 'Short titled rows — delivery, payment, guarantees.',
  },
  {
    type: 'testimonials',
    title: 'Testimonials',
    description: 'Customer quotes you write yourself.',
  },
  { type: 'faq-accordion', title: 'FAQ', description: 'Expandable questions and answers.' },
  {
    type: 'rich-text',
    title: 'Statement',
    description: 'A centred or left-aligned block of copy.',
  },
  { type: 'stats-bar', title: 'Numbers', description: 'Bold figures with labels.' },
  { type: 'pricing-table', title: 'Pricing', description: 'Bundles or service tiers.' },
  { type: 'video-showcase', title: 'Video', description: 'Embed a YouTube or Vimeo link.' },
  {
    type: 'element-canvas',
    title: 'Custom block',
    description: 'Mix headings, text, images, buttons and cards.',
  },
  {
    type: 'blog-feed',
    title: 'Journal feed',
    description: 'Post cards you write in the inspector.',
  },
  { type: 'about-story', title: 'About', description: 'Story copy plus contact facts.' },
  { type: 'contact-panel', title: 'Contact', description: 'Your phone, email and delivery zones.' },
];

/** Element library for the element-canvas inspector. */
export const SITE_ELEMENT_LIBRARY: Array<{ type: SiteElementType; title: string }> =
  SITE_ELEMENT_TYPES.map((type) => ({ type, title: SITE_ELEMENT_LABELS[type] }));
