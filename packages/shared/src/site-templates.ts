/**
 * Studio starter templates.
 *
 * Ported from the high-quality HTML template packs vendored in the owner's
 * `Website_Templates` directory (Coza Store, Male Fashion, Pillowmart, Tasty,
 * Baker). Only the ART DIRECTION is carried over — palette, typography, section
 * composition and the packs' own photography (copied to
 * `apps/web/public/templates/<id>/`, resized). No template HTML, CSS, JS, fonts
 * or brand copy is shipped: the section kit renders everything, and product
 * cards always read the seller's live catalog, so a starter can never show a
 * product, price or claim that the shop does not own.
 *
 * A starter is a normal `SiteDocument`: the seller can edit every word, colour
 * and section, and re-apply a template later from the Design tab.
 */
import { THEME_PRESETS, type BusinessType, type ThemeTokens } from './base';
import {
  buildStarterSite,
  newSection,
  siteDocumentSchema,
  siteId,
  type SiteDocument,
  type SiteItem,
  type SiteSection,
  type StarterShopInput,
} from './site';

export interface SiteTemplate {
  id: string;
  name: string;
  tagline: string;
  /** Business types this template is recommended for. */
  businessTypes: BusinessType[];
  /** Short style traits, shown on the gallery card. */
  style: string[];
  tokens: ThemeTokens;
  /** Hero photograph (site-relative). */
  heroImage: string;
  /** Three category/atmosphere photographs. */
  gallery: string[];
  editorialImage: string;
  aboutImage: string;
}

function tokens(
  surface: string,
  ink: string,
  muted: string,
  primary: string,
  accent: string,
  font: 'sans' | 'serif',
  radius: ThemeTokens['radius'],
): ThemeTokens {
  return { surface, ink, muted, primary, accent, font, radius };
}

export const SITE_TEMPLATES: SiteTemplate[] = [
  {
    id: 'coza',
    name: 'Coza Store',
    tagline: 'Clean retail grid, soft periwinkle accents, Poppins-like sans.',
    businessTypes: ['fashion', 'beauty', 'electronics'],
    style: ['retail', 'airy', 'grid'],
    tokens: tokens('#ffffff', '#222222', '#717171', '#717fe0', '#6c7ae0', 'sans', 'sharp'),
    heroImage: '/templates/coza/hero.jpg',
    gallery: [
      '/templates/coza/cat-1.jpg',
      '/templates/coza/cat-2.jpg',
      '/templates/coza/cat-3.jpg',
    ],
    editorialImage: '/templates/coza/editorial.jpg',
    aboutImage: '/templates/coza/about.jpg',
  },
  {
    id: 'atelier-noir',
    name: 'Atelier Noir',
    tagline: 'Dark editorial menswear: white type on near-black, generous imagery.',
    businessTypes: ['fashion', 'kids'],
    style: ['dark', 'editorial', 'high-contrast'],
    tokens: tokens('#141414', '#f5f5f5', '#b7b7b7', '#f5f5f5', '#c9a227', 'sans', 'sharp'),
    heroImage: '/templates/atelier-noir/hero.jpg',
    gallery: [
      '/templates/atelier-noir/cat-1.jpg',
      '/templates/atelier-noir/cat-2.jpg',
      '/templates/atelier-noir/cat-3.jpg',
    ],
    editorialImage: '/templates/atelier-noir/editorial.jpg',
    aboutImage: '/templates/atelier-noir/about.jpg',
  },
  {
    id: 'pillow-home',
    name: 'Pillow & Home',
    tagline: 'Soft mauve homeware, lilac wash panels, rounded cards.',
    businessTypes: ['home', 'beauty', 'kids'],
    style: ['soft', 'pastel', 'rounded'],
    tokens: tokens('#fdfcff', '#2b2331', '#795376', '#b08ead', '#795376', 'sans', 'round'),
    heroImage: '/templates/pillow-home/hero.jpg',
    gallery: [
      '/templates/pillow-home/cat-1.jpg',
      '/templates/pillow-home/cat-2.jpg',
      '/templates/pillow-home/cat-3.jpg',
    ],
    editorialImage: '/templates/pillow-home/editorial.jpg',
    aboutImage: '/templates/pillow-home/about.jpg',
  },
  {
    id: 'tasty-table',
    name: 'Tasty Table',
    tagline: 'Restaurant serif, warm paper, chilli-red calls to action.',
    businessTypes: ['groceries', 'other'],
    style: ['food', 'serif', 'warm'],
    tokens: tokens('#fffdf8', '#1f1b18', '#6b625c', '#ea272d', '#b21f24', 'serif', 'sharp'),
    heroImage: '/templates/tasty-table/hero.jpg',
    gallery: [
      '/templates/tasty-table/cat-1.jpg',
      '/templates/tasty-table/cat-2.jpg',
      '/templates/tasty-table/cat-3.jpg',
    ],
    editorialImage: '/templates/tasty-table/editorial.jpg',
    aboutImage: '/templates/tasty-table/about.jpg',
  },
  {
    id: 'baker-daily',
    name: 'Baker Daily',
    tagline: 'Bakery warmth: amber accents, cream page, friendly sans.',
    businessTypes: ['groceries', 'other'],
    style: ['bakery', 'cream', 'friendly'],
    tokens: tokens('#fdf5eb', '#1e1916', '#545454', '#c1791f', '#eaa636', 'sans', 'soft'),
    heroImage: '/templates/baker-daily/hero.jpg',
    gallery: [
      '/templates/baker-daily/cat-1.jpg',
      '/templates/baker-daily/cat-2.jpg',
      '/templates/baker-daily/cat-3.jpg',
    ],
    editorialImage: '/templates/baker-daily/editorial.jpg',
    aboutImage: '/templates/baker-daily/about.jpg',
  },
];

export const SITE_TEMPLATE_IDS = SITE_TEMPLATES.map((template) => template.id);

export function siteTemplateById(id: string): SiteTemplate | null {
  return SITE_TEMPLATES.find((template) => template.id === id) ?? null;
}

/** Templates recommended for a shop's business type, most specific first. */
export function templatesForBusinessType(type: BusinessType): SiteTemplate[] {
  const matching = SITE_TEMPLATES.filter((template) => template.businessTypes.includes(type));
  return matching.length ? matching : SITE_TEMPLATES;
}

function galleryItems(template: SiteTemplate): SiteItem[] {
  return template.gallery.map((imageUrl, index) => ({
    id: siteId('item'),
    title: ['Collection', 'Atmosphere', 'Details'][index] ?? 'Photo',
    imageUrl,
  }));
}

function factItems(shop: StarterShopInput): SiteItem[] {
  const zones = shop.deliveryZones ?? [];
  const items: SiteItem[] = [
    {
      id: siteId('item'),
      title: 'Cash on delivery',
      subtitle: 'Pay when the order arrives — no card or wallet needed.',
    },
    {
      id: siteId('item'),
      title: 'Ask the assistant',
      subtitle: 'Stock, sizes, bargains and delivery, answered from this catalog.',
    },
  ];
  if (zones.length) {
    items.push({
      id: siteId('item'),
      title: 'Delivery',
      subtitle: zones.map((zone) => `${zone.name} ৳${zone.charge}`).join(' · '),
    });
  }
  return items;
}

function sharedPages(shop: StarterShopInput, template: SiteTemplate) {
  const zones = shop.deliveryZones ?? [];
  const returnPolicy = shop.policies?.returnPolicy;
  const about = shop.description?.trim() || shop.policies?.notes?.trim();

  const shopPage: SiteSection[] = [
    newSection('shop-catalog', {
      eyebrow: `${shop.name} · Catalog`,
      heading: 'All products',
      subheading: 'Filter by category, check live stock and add to cart.',
      columns: 3,
    }),
    newSection('faq-accordion', {
      background: 'surface',
      eyebrow: 'Good to know',
      heading: 'Orders, delivery and returns',
      items: [
        {
          id: siteId('item'),
          title: 'How do I place an order?',
          body: 'Add products to the cart and check out with your name, phone and address. Payment is cash on delivery.',
        },
        {
          id: siteId('item'),
          title: 'What does delivery cost?',
          body: zones.length
            ? zones
                .map((zone) => `${zone.name}: ৳${zone.charge}, about ${zone.etaDays} day(s)`)
                .join('\n')
            : 'The shop confirms delivery charges before dispatch.',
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
      imageUrl: template.aboutImage,
      eyebrow: 'About',
      heading: about ? `About ${shop.name}` : shop.name,
      body:
        about ||
        `${shop.name} sells with cash-on-delivery ordering. Use the assistant to ask about stock, sizes, prices and delivery.`,
      items: [
        ...(shop.contact?.phone
          ? [{ id: siteId('item'), title: 'Phone', subtitle: shop.contact.phone }]
          : []),
        ...(shop.contact?.email
          ? [{ id: siteId('item'), title: 'Email', subtitle: shop.contact.email }]
          : []),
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
      subheading:
        shop.contact?.phone || shop.contact?.email
          ? undefined
          : 'The shop replies through its pages.',
    }),
  ];

  const blogPage: SiteSection[] = [
    newSection('blog-feed', {
      eyebrow: 'Journal',
      heading: 'Notes from the shop',
      subheading: 'Add a post in the inspector to publish an update.',
      items: [],
    }),
  ];

  return { shopPage, aboutPage, contactPage, blogPage };
}

/**
 * Builds a full starter document for a template. Unknown ids fall back to the
 * house starter, so a stale saved template never blocks the editor.
 */
export function buildTemplateSite(
  templateId: string,
  shop: StarterShopInput,
  now: string = new Date().toISOString(),
): SiteDocument {
  const template = siteTemplateById(templateId);
  if (!template) {
    return buildStarterSite(shop, 'classic', now);
  }

  const { shopPage, aboutPage, contactPage, blogPage } = sharedPages(shop, template);
  const tagline =
    shop.description?.trim() ||
    `Shop ${shop.name} with cash on delivery — stock and prices are always current.`;

  const home: SiteSection[] = [
    newSection('hero', {
      background: 'canvas',
      imageUrl: template.heroImage,
      eyebrow: shop.name,
      heading: shop.name,
      subheading: tagline,
      ctaLabel: 'Shop the catalog',
      ctaPage: 'shop',
      secondaryCtaLabel: 'Our story',
      secondaryCtaPage: 'about',
    }),
    newSection('collage-gallery', {
      background: 'surface',
      eyebrow: 'The store',
      heading: 'Inside the collection',
      columns: 3,
      items: galleryItems(template),
    }),
    newSection('featured-catalog', {
      heading: 'Featured products',
      subheading: 'Pulled live from this shop’s catalog.',
      columns: template.id === 'coza' ? 4 : 3,
      ctaLabel: 'View all products',
      ctaPage: 'shop',
    }),
    newSection('editorial-banner', {
      background: 'surface',
      imageUrl: template.editorialImage,
      eyebrow: 'Our approach',
      heading: template.id === 'tasty-table' ? 'Cooked to order' : 'Chosen with care',
      body: tagline,
      ctaLabel: 'Contact the shop',
      ctaPage: 'contact',
    }),
    newSection('feature-highlights', {
      eyebrow: 'Ordering',
      heading: 'How it works',
      columns: 3,
      items: factItems(shop),
    }),
  ];

  const specialPage: SiteSection[] = [
    newSection('collage-gallery', {
      eyebrow: 'Gallery',
      heading: 'More from the shop',
      columns: 3,
      items: galleryItems(template).map((item) => ({ ...item, id: siteId('item') })),
    }),
  ];

  return siteDocumentSchema.parse({
    version: 1,
    templateId:
      template.id === 'atelier-noir' || template.id === 'tasty-table' ? 'boutique' : 'classic',
    tokens: template.tokens,
    announcement: { enabled: false, text: '' },
    header: {
      layout: template.id === 'tasty-table' ? 'centered' : 'compact',
      sticky: true,
      showCart: true,
      showAi: true,
      nav: [
        { label: 'Home', page: 'home' },
        { label: 'Shop', page: 'shop' },
        { label: 'About', page: 'about' },
        { label: 'Gallery', page: 'special' },
        { label: 'Contact', page: 'contact' },
      ],
    },
    footer: {
      layout: 'columns',
      note: `${shop.name} — cash on delivery. Ask the assistant about stock, sizes and delivery.`,
    },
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

/** House theme presets that remain available as studio starters. */
export const HOUSE_TEMPLATE_IDS = Object.keys(THEME_PRESETS) as Array<keyof typeof THEME_PRESETS>;

/**
 * Palette preview for a gallery card: page, ink, primary, accent, muted.
 */
export function templatePalette(template: SiteTemplate): string[] {
  const { surface, ink, primary, accent, muted } = template.tokens;
  return [surface, ink, primary, accent, muted];
}

/** Template ids a shop should see first (its own trade, then the rest). */
export function orderedTemplates(businessType: BusinessType): SiteTemplate[] {
  const recommended = templatesForBusinessType(businessType);
  const rest = SITE_TEMPLATES.filter((template) => !recommended.includes(template));
  return [...recommended, ...rest];
}
