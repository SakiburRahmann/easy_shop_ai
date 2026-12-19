import { z } from 'zod';

export function isSafeHttpOrRelativeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  // eslint-disable-next-line no-control-regex -- intentional: reject control characters in URLs
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 2_500_000;
  }
  return isSafeHttpOrRelativeUrl(trimmed);
}

export const SafeUrlSchema = z
  .string()
  .max(2048)
  .refine(isSafeHttpOrRelativeUrl, { message: 'Only http(s) or relative URLs are allowed' });

export const SafeImageUrlSchema = z
  .string()
  .max(2_500_000)
  .refine(isSafeImageUrl, { message: 'Only http(s), relative URLs, or safe raster image data URLs are allowed' });

export const AnimationEntranceSchema = z.enum([
  'none',
  'fade',
  'slide_up',
  'slide_left',
  'zoom',
  'stagger',
]);

export const AnimationHoverSchema = z.enum(['none', 'lift', 'scale', 'glow', 'underline']);

export const SectionAnimationSchema = z.object({
  entrance: AnimationEntranceSchema.default('fade'),
  hoverEffect: AnimationHoverSchema.default('lift'),
  durationMs: z.number().int().min(100).max(2000).default(450),
});

export const SectionStyleSchema = z.object({
  backgroundColor: z.string().max(64).optional(),
  textColor: z.string().max(64).optional(),
  paddingY: z.enum(['none', 'sm', 'md', 'lg', 'xl']).default('lg'),
  align: z.enum(['left', 'center', 'right']).default('left'),
});

export const ElementStyleSchema = z.object({
  textColor: z.string().max(64).optional(),
  backgroundColor: z.string().max(64).optional(),
  fontFamily: z.string().max(80).optional(),
  fontSizePx: z.number().int().min(10).max(96).optional(),
  fontWeight: z.enum(['400', '500', '600', '700']).optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
  paddingTopPx: z.number().int().min(0).max(160).optional(),
  paddingBottomPx: z.number().int().min(0).max(160).optional(),
  paddingXPx: z.number().int().min(0).max(120).optional(),
  borderWidthPx: z.number().int().min(0).max(8).optional(),
  borderColor: z.string().max(64).optional(),
  borderRadiusPx: z.number().int().min(0).max(48).optional(),
  opacity: z.number().min(0.1).max(1).optional(),
  hideOnDesktop: z.boolean().optional(),
  hideOnMobile: z.boolean().optional(),
});

export const SectionElementTypeSchema = z.enum([
  'heading',
  'text',
  'button',
  'image',
  'badge',
  'feature_card',
  'pricing_tier',
  'video_embed',
  'divider',
  'spacer',
]);

export const SectionElementSchema = z.object({
  id: z.string().min(1).max(80),
  type: SectionElementTypeSchema,
  content: z.string().max(4000).optional(),
  subContent: z.string().max(4000).optional(),
  badgeText: z.string().max(120).optional(),
  imageUrl: SafeImageUrlSchema.optional(),
  href: SafeUrlSchema.optional(),
  buttonVariant: z.enum(['solid', 'outline', 'ghost']).optional(),
  spacerHeightPx: z.number().int().min(8).max(200).optional(),
  style: ElementStyleSchema.optional(),
});

export const SectionTypeSchema = z.enum([
  'hero',
  'featured_products',
  'collections_grid',
  'editorial_story',
  'lead_contact_form',
  'faq_accordion',
  'testimonials',
  'stats_proof',
  'image_gallery',
  'announcement_bar',
  'newsletter_banner',
  'service_booking_cta',
  'countdown_promo',
  'rich_text',
  'element_canvas',
  'video_showcase',
  'size_guide',
  'social_wall',
]);

export const PageSectionSchema = z.object({
  id: z.string().min(1).max(80),
  type: SectionTypeSchema,
  label: z.string().min(1).max(80).optional(),
  variant: z.string().min(1).max(60).default('default'),
  visible: z.boolean().default(true),
  columns: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  props: z.record(z.string(), z.unknown()).default({}),
  elements: z.array(SectionElementSchema).max(40).optional(),
  style: SectionStyleSchema.default({ paddingY: 'lg', align: 'left' }),
  animation: SectionAnimationSchema.default({
    entrance: 'fade',
    hoverEffect: 'lift',
    durationMs: 450,
  }),
});

export const NavItemSchema = z.object({
  id: z.string().min(1).max(60),
  label: z.string().min(1).max(60),
  href: SafeUrlSchema,
});

export const StoreThemeSchema = z.object({
  palette: z.object({
    primary: z.string().min(3).max(32),
    secondary: z.string().min(3).max(32),
    accent: z.string().min(3).max(32),
    background: z.string().min(3).max(32),
    surface: z.string().min(3).max(32),
    text: z.string().min(3).max(32),
    muted: z.string().min(3).max(32),
  }),
  typography: z.object({
    displayFont: z.string().min(1).max(80),
    bodyFont: z.string().min(1).max(80),
  }),
  radius: z.enum(['none', 'sm', 'md', 'lg', 'full']).default('md'),
  spacing: z.enum(['compact', 'comfortable', 'editorial']).default('comfortable'),
  animationPreset: z.enum(['none', 'subtle', 'editorial', 'playful', 'bold']).default('editorial'),
});

export const StoreHeaderSchema = z.object({
  logoText: z.string().min(1).max(80),
  logoUrl: SafeUrlSchema.optional(),
  navItems: z.array(NavItemSchema).max(10).default([]),
  showSearch: z.boolean().default(true),
  showCart: z.boolean().default(true),
  showChat: z.boolean().default(true),
  sticky: z.boolean().default(true),
  variant: z.enum(['minimal', 'centered', 'split', 'editorial']).default('minimal'),
});

export const FooterColumnSchema = z.object({
  id: z.string().min(1).max(60),
  title: z.string().min(1).max(60),
  links: z.array(z.object({ label: z.string().min(1).max(60), href: SafeUrlSchema })).max(10),
});

export const StoreFooterSchema = z.object({
  columns: z.array(FooterColumnSchema).max(5).default([]),
  copyrightText: z.string().max(160).default(''),
  newsletterEnabled: z.boolean().default(true),
});

export const PageSeoSchema = z.object({
  title: z.string().max(120).default(''),
  description: z.string().max(320).default(''),
  ogImage: SafeUrlSchema.optional(),
});

export const PageDefinitionSchema = z.object({
  slug: z.string().min(1).max(60).regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(80),
  seo: PageSeoSchema.default({ title: '', description: '' }),
  sections: z.array(PageSectionSchema).max(30),
});

export const PageBuilderASTSchema = z.object({
  version: z.literal(1).default(1),
  templateId: z.string().min(1).max(80).default('minimal-editorial'),
  theme: StoreThemeSchema,
  header: StoreHeaderSchema,
  footer: StoreFooterSchema,
  pages: z.array(PageDefinitionSchema).min(1).max(20),
});

/**
 * Canonical size-guide table parser (OWNER-TEMPLATE-FEATURES residual, the
 * size-guide slice). One parse implementation for BOTH renderers — the caps
 * and the honesty rules live here, not duplicated per renderer.
 *
 * The `table` prop is seller-authored, pipe-delimited text: the first
 * non-empty line is the header row, every following line is a body row,
 * cells are separated by `|`. The parser is total (accepts any unknown prop
 * value) and returns null for anything that cannot render as an honest
 * table, so callers degrade to title/note-only instead of inventing a grid.
 * Caps keep a hostile or pasted-huge payload from blowing up the storefront:
 * 16 body rows x 8 columns x 60 characters per cell.
 */
export const SIZE_GUIDE_MAX_ROWS = 16;
export const SIZE_GUIDE_MAX_COLS = 8;
export const SIZE_GUIDE_MAX_CELL_CHARS = 60;

export interface SizeGuideTable {
  header: string[];
  rows: string[][];
}

export function parseSizeGuideTable(raw: unknown): SizeGuideTable | null {
  if (typeof raw !== 'string') return null;
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, SIZE_GUIDE_MAX_ROWS + 1);
  if (lines.length === 0) return null;
  const cells = (line: string): string[] =>
    line
      .split('|')
      .map((cell) => cell.trim().slice(0, SIZE_GUIDE_MAX_CELL_CHARS))
      .filter(Boolean)
      .slice(0, SIZE_GUIDE_MAX_COLS);
  const header = cells(lines[0]!);
  // A measurement table with fewer than two labeled columns is not a table.
  if (header.length < 2) return null;
  const rows = lines
    .slice(1)
    .map(cells)
    .filter((row) => row.length > 0)
    .slice(0, SIZE_GUIDE_MAX_ROWS);
  if (rows.length === 0) return null;
  return { header, rows };
}

export type ElementStyle = z.infer<typeof ElementStyleSchema>;
export type SectionElementType = z.infer<typeof SectionElementTypeSchema>;
export type SectionElement = z.infer<typeof SectionElementSchema>;
export type SectionType = z.infer<typeof SectionTypeSchema>;
export type PageSection = z.infer<typeof PageSectionSchema>;
export type StoreTheme = z.infer<typeof StoreThemeSchema>;
export type StoreHeader = z.infer<typeof StoreHeaderSchema>;
export type StoreFooter = z.infer<typeof StoreFooterSchema>;
export type PageDefinition = z.infer<typeof PageDefinitionSchema>;
export type PageBuilderAST = z.infer<typeof PageBuilderASTSchema>;

export function getPageBySlug(ast: PageBuilderAST, slug: string): PageDefinition {
  return ast.pages.find((p) => p.slug === slug) ?? ast.pages[0]!;
}

export function createDefaultAst(opts: {
  storeName: string;
  tagline?: string;
  templateId?: string;
  heroImageUrl?: string;
  primaryColor?: string;
  accentColor?: string;
}): PageBuilderAST {
  const {
    storeName,
    tagline = 'Curated essentials crafted with care.',
    templateId = 'minimal-editorial',
    heroImageUrl = 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1600&q=80',
    primaryColor = '#111827',
    accentColor = '#B45309',
  } = opts;

  return {
    version: 1,
    templateId,
    theme: {
      palette: {
        primary: primaryColor,
        secondary: '#1F2937',
        accent: accentColor,
        background: '#FAF9F6',
        surface: '#FFFFFF',
        text: '#111827',
        muted: '#6B7280',
      },
      typography: {
        displayFont: 'Plus Jakarta Sans',
        bodyFont: 'Inter',
      },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    header: {
      logoText: storeName,
      navItems: [
        { id: 'nav-home', label: 'Home', href: '#home' },
        { id: 'nav-shop', label: 'Shop', href: '#featured-products' },
        { id: 'nav-about', label: 'About', href: '#about' },
        { id: 'nav-faq', label: 'FAQ', href: '#faq' },
        { id: 'nav-contact', label: 'Contact', href: '#contact' },
      ],
      showSearch: true,
      showCart: true,
      showChat: true,
      sticky: true,
      variant: 'minimal',
    },
    footer: {
      columns: [
        {
          id: 'col-explore',
          title: 'Explore',
          links: [
            { label: 'Home', href: '#home' },
            { label: 'About Us', href: '#about' },
            { label: 'FAQ', href: '#faq' },
          ],
        },
        {
          id: 'col-support',
          title: 'Customer Care',
          links: [
            { label: 'Contact', href: '#contact' },
            { label: 'Shipping & Returns', href: '#policies' },
          ],
        },
      ],
      copyrightText: `© ${new Date().getUTCFullYear()} ${storeName}. Powered by EasyShop AI.`,
      newsletterEnabled: true,
    },
    pages: [
      {
        slug: 'home',
        title: 'Home',
        seo: { title: storeName, description: tagline, ogImage: heroImageUrl },
        sections: [
          {
            id: 'sec-announcement',
            type: 'announcement_bar',
            variant: 'slim',
            visible: true,
            props: {
              text: `Welcome to ${storeName} — Free shipping available on qualifying orders`,
              ctaLabel: 'Browse Catalog',
              ctaHref: '#featured-products',
            },
            style: { backgroundColor: primaryColor, textColor: '#FFFFFF', paddingY: 'sm', align: 'center' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
          },
          {
            id: 'sec-hero',
            type: 'hero',
            variant: 'split',
            visible: true,
            props: {
              badge: 'Signature Collection',
              headline: storeName,
              subheadline: tagline,
              ctaPrimaryLabel: 'Shop Collection',
              ctaPrimaryHref: '#featured-products',
              ctaSecondaryLabel: 'Our Story',
              ctaSecondaryHref: '#about',
              imageUrl: heroImageUrl,
            },
            style: { paddingY: 'xl', align: 'left' },
            animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
          },
          {
            id: 'sec-featured',
            type: 'featured_products',
            variant: 'grid',
            visible: true,
            props: {
              title: 'Featured Products',
              subtitle: 'Hand-picked favorites from our catalog.',
              limit: 8,
              showPrice: true,
              showQuickAdd: true,
            },
            style: { paddingY: 'lg', align: 'left' },
            animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
          },
          {
            id: 'sec-story',
            type: 'editorial_story',
            variant: 'image_right',
            visible: true,
            props: {
              eyebrow: 'Why Choose Us',
              title: 'Craftsmanship, Transparency & Direct Support',
              body: `${storeName} combines thoughtfully sourced products with instant Store AI guidance and real human support whenever you need us.`,
              imageUrl:
                'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=80',
            },
            style: { paddingY: 'lg', align: 'left' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
          },
          {
            id: 'sec-lead-form',
            type: 'lead_contact_form',
            variant: 'card',
            visible: true,
            props: {
              title: 'Questions or Custom Orders?',
              subtitle: 'Send a direct message to our team—routed straight to our inbox.',
              submitLabel: 'Send Inquiry',
              fields: ['name', 'email', 'phone', 'subject', 'message'],
              successMessage: 'Thank you! Our team received your inquiry and will reply shortly.',
            },
            style: { paddingY: 'lg', align: 'left' },
            animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
          },
        ],
      },
      {
        slug: 'about',
        title: 'About',
        seo: { title: `About | ${storeName}`, description: tagline },
        sections: [
          {
            id: 'sec-about-story',
            type: 'editorial_story',
            variant: 'centered',
            visible: true,
            props: {
              eyebrow: 'About Our Brand',
              title: `The Story Behind ${storeName}`,
              body: tagline,
              imageUrl: heroImageUrl,
            },
            style: { paddingY: 'xl', align: 'center' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
          },
        ],
      },
      {
        slug: 'faq',
        title: 'FAQ',
        seo: { title: `FAQ | ${storeName}`, description: `Frequently asked questions for ${storeName}` },
        sections: [
          {
            id: 'sec-faq-list',
            type: 'faq_accordion',
            variant: 'default',
            visible: true,
            props: {
              title: 'Frequently Asked Questions',
              items: [
                {
                  question: 'How long does shipping take?',
                  answer: 'Standard orders dispatch within 1-2 business days and arrive in 3-5 business days.',
                },
                {
                  question: 'What is your return policy?',
                  answer: 'Unused items can be returned within 14 days of delivery directly from your Orders page.',
                },
                {
                  question: 'Can I speak to a human representative?',
                  answer: 'Yes! Open Store Chat anytime and click "Talk to Human Owner" for live assistance.',
                },
              ],
            },
            style: { paddingY: 'lg', align: 'left' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
          },
        ],
      },
      {
        slug: 'contact',
        title: 'Contact',
        seo: { title: `Contact | ${storeName}`, description: `Get in touch with ${storeName}` },
        sections: [
          {
            id: 'sec-contact-form',
            type: 'lead_contact_form',
            variant: 'split',
            visible: true,
            props: {
              title: `Contact ${storeName}`,
              subtitle: 'We respond to all customer and B2B wholesale inquiries within one business day.',
              submitLabel: 'Submit Message',
              fields: ['name', 'email', 'phone', 'subject', 'message'],
              successMessage: 'Your message has been delivered to our store dashboard.',
            },
            style: { paddingY: 'xl', align: 'left' },
            animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
          },
        ],
      },
      {
        slug: 'policies',
        title: 'Policies',
        seo: { title: `Policies | ${storeName}`, description: `Shipping, refund, and privacy policies` },
        sections: [
          {
            id: 'sec-policies-text',
            type: 'rich_text',
            variant: 'default',
            visible: true,
            props: {
              title: 'Store Policies',
              paragraphs: [
                'Shipping Policy: Orders are processed promptly with tracking details attached upon dispatch.',
                'Refund & Returns: Request a return directly from your order history within the return window.',
                'Privacy Policy: Customer contact and order data is isolated securely per store.',
              ],
            },
            style: { paddingY: 'lg', align: 'left' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
          },
        ],
      },
    ],
  };
}
