import {
  PageBuilderASTSchema,
  type ElementStyle,
  type PageBuilderAST,
  type PageDefinition,
  type PageSection,
  type ProductDTO,
  type SectionElement,
  type SectionElementType,
  type SectionType,
  type StoreFooter,
  type StoreHeader,
  type StoreTheme,
} from '@easyshop/shared';

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

const MAX_HISTORY = 40;

export function cloneAst<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createHistoryState<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: cloneAst(initial),
    future: [],
  };
}

export function pushHistoryState<T>(state: HistoryState<T>, next: T): HistoryState<T> {
  const past = [...state.past, cloneAst(state.present)].slice(-MAX_HISTORY);
  return {
    past,
    present: cloneAst(next),
    future: [],
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1]!;
  return {
    past: state.past.slice(0, -1),
    present: cloneAst(previous),
    future: [cloneAst(state.present), ...state.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0]!;
  return {
    past: [...state.past, cloneAst(state.present)].slice(-MAX_HISTORY),
    present: cloneAst(next),
    future: state.future.slice(1),
  };
}

export function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export interface SectionLibraryItem {
  type: SectionType;
  label: string;
  description: string;
  defaultVariant: string;
  variants: string[];
}

export const SECTION_LIBRARY_META: SectionLibraryItem[] = [
  {
    type: 'hero',
    label: 'Hero Banner',
    description: 'Full-width editorial opener with headline, CTA buttons, and visual focal point.',
    defaultVariant: 'split',
    variants: ['split', 'centered', 'overlay', 'minimal'],
  },
  {
    type: 'featured_products',
    label: 'Featured Products',
    description: 'Shoppable product grid pulled live from your store catalog with quick-add.',
    defaultVariant: 'grid',
    variants: ['grid', 'editorial_row', 'compact'],
  },
  {
    type: 'collections_grid',
    label: 'Collections Showcase',
    description: 'Curated multi-column collection cards linking into filtered merchandise.',
    defaultVariant: 'bento',
    variants: ['bento', 'cards', 'strip'],
  },
  {
    type: 'editorial_story',
    label: 'Brand Story Split',
    description: 'Two-column brand craftsmanship, sourcing narrative, and campaign imagery.',
    defaultVariant: 'image_right',
    variants: ['image_right', 'image_left', 'centered'],
  },
  {
    type: 'image_gallery',
    label: 'Lookbook Gallery',
    description: 'Multi-tile visual gallery for editorial shoots, spaces, or menus.',
    defaultVariant: 'masonry',
    variants: ['masonry', 'strip', 'grid'],
  },
  {
    type: 'stats_proof',
    label: 'Metrics & Proof',
    description: 'Clean typographic proof strip highlighting delivery speed, ratings, or craft.',
    defaultVariant: 'grid',
    variants: ['grid', 'minimal'],
  },
  {
    type: 'testimonials',
    label: 'Customer Reviews',
    description: 'Verified buyer quotes and star ratings tailored to your storefront palette.',
    defaultVariant: 'cards',
    variants: ['cards', 'quote_spotlight'],
  },
  {
    type: 'faq_accordion',
    label: 'FAQ Accordion',
    description: 'Expandable shipping, sizing, booking, and warranty answers.',
    defaultVariant: 'default',
    variants: ['default', 'split'],
  },
  {
    type: 'lead_contact_form',
    label: 'Lead & Contact Form',
    description: 'Live inquiry capture routed directly into your Seller Dashboard CRM inbox.',
    defaultVariant: 'card',
    variants: ['card', 'split'],
  },
  {
    type: 'service_booking_cta',
    label: 'Service / Booking CTA',
    description: 'Dedicated callout for consultations, salons, classes, or B2B quotes.',
    defaultVariant: 'banner',
    variants: ['banner', 'card'],
  },
  {
    type: 'countdown_promo',
    label: 'Launch & Drop Countdown',
    description: 'Seasonal drop or limited-time discount promo block.',
    defaultVariant: 'banner',
    variants: ['banner', 'card'],
  },
  {
    type: 'newsletter_banner',
    label: 'Newsletter / VIP Club',
    description: 'Clean subscriber capture band paired with exclusive launch perks.',
    defaultVariant: 'inline',
    variants: ['inline', 'boxed'],
  },
  {
    type: 'announcement_bar',
    label: 'Announcement Bar',
    description: 'Slim top ribbon for free shipping thresholds, seasonal drops, or studio hours.',
    defaultVariant: 'slim',
    variants: ['slim', 'contrast'],
  },
  {
    type: 'rich_text',
    label: 'Rich Editorial Text',
    description: 'Structured policy, specification, or long-form brand manifesto block.',
    defaultVariant: 'default',
    variants: ['default', 'narrow'],
  },
  {
    type: 'element_canvas',
    label: 'Free-Form Element Grid',
    description: 'Compose custom layouts with headings, copy, photos, buttons, feature cards, pricing & dividers.',
    defaultVariant: 'grid',
    variants: ['grid', 'split', 'stack'],
  },
  {
    type: 'video_showcase',
    label: 'Film & Video Showcase',
    description: 'Embed brand film, product walkthrough, or atelier tour via YouTube or Vimeo.',
    defaultVariant: 'contained',
    variants: ['contained', 'split'],
  },
  {
    type: 'size_guide',
    label: 'Size Guide',
    description: 'Fit & measurement table for apparel, footwear, and made-to-measure items — editable rows, unit label, and fit note.',
    defaultVariant: 'default',
    variants: ['default', 'compact'],
  },
  {
    type: 'social_wall',
    label: 'Social / UGC Wall',
    description: 'Owner-curated community photo wall with an optional social-profile rail — your imagery, your captions, your real profiles.',
    defaultVariant: 'mosaic',
    variants: ['mosaic', 'strip'],
  },
];

export type CanvasSelection =
  | { kind: 'section'; sectionId: string }
  | { kind: 'element'; sectionId: string; elementId: string }
  | { kind: 'header' }
  | { kind: 'footer' }
  | { kind: 'theme' };

export interface ElementLibraryItem {
  type: SectionElementType;
  title: string;
  description: string;
}

export const ELEMENT_LIBRARY_META: ElementLibraryItem[] = [
  { type: 'heading', title: 'Heading', description: 'Section title or statement line with font & color controls' },
  { type: 'text', title: 'Paragraph Copy', description: 'Editable body text with line-height and alignment controls' },
  { type: 'button', title: 'Action Button', description: 'Solid, outline, or ghost CTA linked to any storefront page or URL' },
  { type: 'image', title: 'Photo / Visual', description: 'Click-to-swap photo frame from store uploads, catalog, or library' },
  { type: 'badge', title: 'Eyebrow Label', description: 'Crisp uppercase category tag or studio callout label' },
  { type: 'feature_card', title: 'Feature Card', description: 'Title + description tile with customizable border and background' },
  { type: 'pricing_tier', title: 'Pricing / Service Tier', description: 'Package title, price display, summary, and booking CTA' },
  { type: 'video_embed', title: 'Video Box', description: 'Embed YouTube or Vimeo walkthrough inside the grid' },
  { type: 'divider', title: 'Hairline Divider', description: 'Clean architectural horizontal separator' },
  { type: 'spacer', title: 'Vertical Spacer', description: 'Precision breathing room (px) between blocks' },
];

export interface ThemePresetSpec {
  id: string;
  name: string;
  note: string;
  palette: StoreTheme['palette'];
  displayFont: string;
  bodyFont: string;
}

export const STUDIO_THEME_PRESETS: ThemePresetSpec[] = [
  {
    id: 'architectural-ivory',
    name: 'Architectural Ivory',
    note: 'Warm bone canvas, obsidian charcoal ink, ochre accent',
    palette: {
      primary: '#141413',
      secondary: '#2C2C2A',
      accent: '#B45309',
      background: '#FAF9F6',
      surface: '#FFFFFF',
      text: '#141413',
      muted: '#5C5B57',
    },
    displayFont: 'Fraunces',
    bodyFont: 'Plus Jakarta Sans',
  },
  {
    id: 'obsidian-atelier',
    name: 'Obsidian Atelier',
    note: 'Gallery stone surface with sharp noir contrast',
    palette: {
      primary: '#111827',
      secondary: '#1F2937',
      accent: '#9A3412',
      background: '#F4F3EF',
      surface: '#FFFFFF',
      text: '#111827',
      muted: '#57534E',
    },
    displayFont: 'Cormorant Garamond',
    bodyFont: 'DM Sans',
  },
  {
    id: 'nordic-pine',
    name: 'Nordic Botanical',
    note: 'Deep forest primary on crisp mineral parchment',
    palette: {
      primary: '#1B4332',
      secondary: '#2D6A4F',
      accent: '#906741',
      background: '#F7F8F5',
      surface: '#FFFFFF',
      text: '#16241D',
      muted: '#52635A',
    },
    displayFont: 'Instrument Serif',
    bodyFont: 'Plus Jakarta Sans',
  },
  {
    id: 'espresso-roastery',
    name: 'Warm Terracotta',
    note: 'Roasted espresso tone paired with raw linen',
    palette: {
      primary: '#3E2723',
      secondary: '#5D4037',
      accent: '#C2410C',
      background: '#FAF6F1',
      surface: '#FFFDF9',
      text: '#231715',
      muted: '#6D5C54',
    },
    displayFont: 'Playfair Display',
    bodyFont: 'DM Sans',
  },
  {
    id: 'cobalt-studio',
    name: 'Precision Cobalt',
    note: 'Clinical studio contrast for hardware & consumer tech',
    palette: {
      primary: '#0F172A',
      secondary: '#1E293B',
      accent: '#1D4ED8',
      background: '#F8FAFC',
      surface: '#FFFFFF',
      text: '#0F172A',
      muted: '#475569',
    },
    displayFont: 'Space Grotesk',
    bodyFont: 'Inter',
  },
];

export interface CuratedStudioPhoto {
  id: string;
  label: string;
  category: string;
  url: string;
}

export const CURATED_STUDIO_PHOTOS: CuratedStudioPhoto[] = [
  {
    id: 'apparel-rack',
    label: 'Minimalist Flagship Apparel Rack',
    category: 'Apparel & Studio',
    url: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'apparel-editorial',
    label: 'Tailored Boutiquescape',
    category: 'Apparel & Studio',
    url: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'audio-studio',
    label: 'Matte Studio Headphones',
    category: 'Tech & Hardware',
    url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'workspace-desk',
    label: 'Clean Architectural Desk Setup',
    category: 'Tech & Hardware',
    url: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'nordic-interior',
    label: 'Warm Architectural Living Space',
    category: 'Home & Objects',
    url: 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'ceramic-vessels',
    label: 'Handcrafted Ceramic Vessels',
    category: 'Home & Objects',
    url: 'https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'botanical-serum',
    label: 'Amber Glass Skincare Bottles',
    category: 'Beauty & Care',
    url: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'bakery-artisan',
    label: 'Artisan Sourdough & Pastry Counter',
    category: 'Dining & Roastery',
    url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'coffee-bar',
    label: 'Specialty Pour-Over Bar',
    category: 'Dining & Roastery',
    url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=80',
  },
  {
    id: 'leather-atelier',
    label: 'Crafted Leather & Canvas Bag',
    category: 'Apparel & Studio',
    url: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=1400&q=80',
  },
];

export function createDefaultSectionForType(type: SectionType): PageSection {
  const id = `sec-${type}-${Math.random().toString(36).slice(2, 7)}`;
  const meta = SECTION_LIBRARY_META.find((m) => m.type === type);
  const variant = meta?.defaultVariant ?? 'default';

  switch (type) {
    case 'announcement_bar':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          text: 'Complimentary express shipping on orders over $100 — Ask Store AI for sizing help',
          ctaLabel: 'Explore Catalog',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'sm', align: 'center' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
      };
    case 'hero':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          badge: 'New Release',
          headline: 'Designed for lasting daily use',
          subheadline: 'Explore our curated collection with instant Store AI guidance and verified buyer protection.',
          ctaPrimaryLabel: 'Shop Collection',
          ctaPrimaryHref: '#featured-products',
          ctaSecondaryLabel: 'Our Story',
          ctaSecondaryHref: '#about',
          imageUrl: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1600&q=80',
        },
        style: { paddingY: 'xl', align: 'left' },
        animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
      };
    case 'featured_products':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Featured Catalog',
          subtitle: 'Hand-selected pieces ready for immediate dispatch.',
          limit: 8,
          showPrice: true,
          showQuickAdd: true,
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
      };
    case 'collections_grid':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Shop by Collection',
          subtitle: 'Focused edits curated by material, season, and craft.',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
      };
    case 'editorial_story':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          eyebrow: 'Studio Perspective',
          title: 'Crafted in small batches without shortcuts',
          body: 'Every item we ship passes tactile inspection, transparent provenance checks, and direct-to-customer pricing.',
          imageUrl: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=80',
          ctaLabel: 'Read More',
          ctaHref: '#about',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
      };
    case 'image_gallery':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Visual Lookbook',
          subtitle: 'Behind the craft and studio details.',
          images: [
            'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=900&q=80',
            'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=900&q=80',
            'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=900&q=80',
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'scale', durationMs: 450 },
      };
    case 'stats_proof':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          items: [
            { value: '4.9/5', label: 'Verified Customer Rating' },
            { value: '24 hrs', label: 'Average Dispatch Time' },
            { value: '14 Days', label: 'Hassle-Free Returns' },
            { value: '24/7', label: 'Store AI + Owner Handoff' },
          ],
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
      };
    case 'testimonials':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Trusted by Returning Buyers',
          items: [
            {
              quote: 'Material quality exceeded expectations and Store AI helped me confirm sizing in seconds.',
              author: 'Hannah L.',
              role: 'Verified Buyer',
            },
            {
              quote: 'Fast shipping, thoughtful packaging, and a human owner replied to my custom quote within an hour.',
              author: 'Daniel R.',
              role: 'Repeat Customer',
            },
            {
              quote: 'Cleanest storefront experience — checkout took less than thirty seconds.',
              author: 'Maya S.',
              role: 'Studio Client',
            },
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
      };
    case 'faq_accordion':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Frequently Asked Questions',
          items: [
            {
              question: 'How fast do orders ship?',
              answer: 'In-stock items dispatch within 1–2 business days with full live tracking.',
            },
            {
              question: 'Can I request wholesale or custom B2B pricing?',
              answer: 'Yes — submit the inquiry form below or open Store Chat to talk directly with our owner.',
            },
            {
              question: 'What is your return & exchange window?',
              answer: 'Eligible unused items can be returned within 14 days right from your Orders screen.',
            },
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
      };
    case 'lead_contact_form':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Direct Inquiries & Custom Quotes',
          subtitle: 'Send a message straight to the store owner dashboard.',
          submitLabel: 'Send Inquiry',
          fields: ['name', 'email', 'phone', 'subject', 'message'],
          successMessage: 'Message delivered! Our store owner will follow up shortly.',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
      };
    case 'service_booking_cta':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          eyebrow: 'Live Consultations & Services',
          title: 'Book a 1-on-1 Session or Custom Fitting',
          body: 'Reserve a scheduled slot directly from our service listings or message us in Store Chat.',
          ctaLabel: 'View Bookable Services',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
      };
    case 'countdown_promo':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          badge: 'Limited Window',
          title: 'Seasonal Release — Save 15% at Checkout',
          subtitle: 'Apply your store promo code during checkout before inventory closes.',
          code: 'WELCOME15',
          endsAtText: '48 Hours Remaining',
          ctaLabel: 'Shop the Drop',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'zoom', hoverEffect: 'none', durationMs: 450 },
      };
    case 'newsletter_banner':
      return {
        id,
        type,
        variant,
        visible: true,
        props: {
          title: 'Join the Private Release List',
          subtitle: 'Early access to small-batch drops, restocks, and private member offers.',
          ctaLabel: 'Subscribe',
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
      };
    case 'element_canvas':
      return {
        id,
        type: 'element_canvas',
        label: 'Free-Form Element Grid',
        variant,
        visible: true,
        columns: 2,
        props: {
          eyebrow: 'Studio Composition',
          title: 'Modular Editorial Grid',
          subtitle: 'Mix headings, editorial notes, photos, pricing cards, and actions directly inside this block.',
        },
        elements: [
          createDefaultElementForType('heading'),
          createDefaultElementForType('image'),
          createDefaultElementForType('text'),
          createDefaultElementForType('button'),
        ],
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 420 },
      };
    case 'video_showcase':
      return {
        id,
        type: 'video_showcase',
        label: 'Film & Video Showcase',
        variant,
        visible: true,
        props: {
          eyebrow: 'Inside the Studio',
          title: 'Craftsmanship in Motion',
          subtitle: 'Share your workshop process, unboxing film, or product walkthrough.',
          videoUrl: '',
          ctaLabel: 'Explore Products',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
      };
    case 'size_guide':
      return {
        id,
        type: 'size_guide',
        label: 'Size Guide',
        variant,
        visible: true,
        props: {
          title: 'Size Guide',
          subtitle: 'Measurements refer to body size — match them to the row for the best fit.',
          unit: 'cm',
          // Editable template copy (same class as the FAQ placeholders), not a
          // rendered claim: sellers replace rows with their real fit data.
          table: [
            'Size|Chest|Waist|Length',
            'XS|84|66|66',
            'S|88|70|68',
            'M|94|76|70',
            'L|100|82|72',
            'XL|106|88|74',
          ].join('\n'),
          note: 'Measurements are approximate. Between sizes? Ask in Store Chat — the owner answers personally.',
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
      };
    case 'social_wall':
      return {
        id,
        type: 'social_wall',
        label: 'Social / UGC Wall',
        variant,
        visible: true,
        props: {
          title: 'From the Community',
          subtitle: 'Moments and favorites from the shop, curated by the owner.',
          // One editable starter tile (same accepted template-copy class as
          // the FAQ placeholders and the size-guide preset table): sellers
          // swap in their own imagery and captions, one post per line —
          // image | caption | credit | link.
          posts:
            'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80|Pinned moment — swap in your own photo',
          // Seller fills their REAL profiles (label | https URL per line);
          // empty renders no rail at all — the platform never invents one.
          links: '',
        },
        style: { paddingY: 'md', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 400 },
      };
    case 'rich_text':
    default:
      return {
        id,
        type: 'rich_text',
        variant,
        visible: true,
        props: {
          title: 'Editorial Notes & Commitments',
          paragraphs: [
            'We operate with transparent pricing, verified inventory, and responsive human support.',
            'Every order includes instant confirmation and clear fulfillment milestones.',
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
      };
  }
}

export function addSectionToPage(
  ast: PageBuilderAST,
  pageSlug: string,
  section: PageSection,
  insertIndex?: number
): PageBuilderAST {
  const next = cloneAst(ast);
  const page = next.pages.find((p) => p.slug === pageSlug);
  if (!page) return next;
  const idx =
    insertIndex !== undefined
      ? Math.max(0, Math.min(insertIndex, page.sections.length))
      : page.sections.length;
  page.sections.splice(idx, 0, cloneAst(section));
  return next;
}

export function removeSectionFromPage(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string
): PageBuilderAST {
  const next = cloneAst(ast);
  const page = next.pages.find((p) => p.slug === pageSlug);
  if (!page) return next;
  page.sections = page.sections.filter((s) => s.id !== sectionId);
  return next;
}

export function duplicateSectionOnPage(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string
): { ast: PageBuilderAST; duplicatedId: string | null } {
  const next = cloneAst(ast);
  const page = next.pages.find((p) => p.slug === pageSlug);
  if (!page) return { ast: next, duplicatedId: null };
  const idx = page.sections.findIndex((s) => s.id === sectionId);
  if (idx === -1) return { ast: next, duplicatedId: null };
  const copy = cloneAst(page.sections[idx]!);
  copy.id = `${copy.id}-copy-${Math.random().toString(36).slice(2, 6)}`;
  page.sections.splice(idx + 1, 0, copy);
  return { ast: next, duplicatedId: copy.id };
}

export function moveSectionOnPage(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  directionOrIndex: 'up' | 'down' | number
): PageBuilderAST {
  const next = cloneAst(ast);
  const page = next.pages.find((p) => p.slug === pageSlug);
  if (!page) return next;
  const currentIdx = page.sections.findIndex((s) => s.id === sectionId);
  if (currentIdx === -1) return next;
  let targetIdx: number;
  if (directionOrIndex === 'up') targetIdx = Math.max(0, currentIdx - 1);
  else if (directionOrIndex === 'down') targetIdx = Math.min(page.sections.length - 1, currentIdx + 1);
  else targetIdx = Math.max(0, Math.min(page.sections.length - 1, directionOrIndex));
  if (targetIdx === currentIdx) return next;
  const [moved] = page.sections.splice(currentIdx, 1);
  if (moved) {
    page.sections.splice(targetIdx, 0, moved);
  }
  return next;
}

export function updateSectionOnPage(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  updater: (prev: PageSection) => PageSection
): PageBuilderAST {
  const next = cloneAst(ast);
  const page = next.pages.find((p) => p.slug === pageSlug);
  if (!page) return next;
  page.sections = page.sections.map((sec) => (sec.id === sectionId ? updater(cloneAst(sec)) : sec));
  return next;
}

export function addPageToAst(
  ast: PageBuilderAST,
  page: { slug: string; title: string }
): PageBuilderAST {
  const next = cloneAst(ast);
  const cleanSlug = slugifyText(page.slug || page.title) || `page-${next.pages.length + 1}`;
  if (next.pages.some((p) => p.slug === cleanSlug)) return next;
  const newPage: PageDefinition = {
    slug: cleanSlug,
    title: page.title.trim() || cleanSlug,
    seo: { title: `${page.title.trim() || cleanSlug} | ${next.header.logoText}`, description: '' },
    sections: [
      createDefaultSectionForType('rich_text'),
      createDefaultSectionForType('lead_contact_form'),
    ],
  };
  next.pages.push(newPage);
  if (!next.header.navItems.some((n) => n.href === `#${cleanSlug}`)) {
    next.header.navItems.push({
      id: `nav-${cleanSlug}`,
      label: newPage.title,
      href: `#${cleanSlug}`,
    });
  }
  return next;
}

export function removePageFromAst(ast: PageBuilderAST, pageSlug: string): PageBuilderAST {
  if (pageSlug === 'home' || ast.pages.length <= 1) return ast;
  const next = cloneAst(ast);
  next.pages = next.pages.filter((p) => p.slug !== pageSlug);
  next.header.navItems = next.header.navItems.filter((n) => n.href !== `#${pageSlug}`);
  return next;
}

export function updateThemeOnAst(
  ast: PageBuilderAST,
  patch: Omit<Partial<StoreTheme>, 'palette' | 'typography'> & {
    palette?: Partial<StoreTheme['palette']>;
    typography?: Partial<StoreTheme['typography']>;
  }
): PageBuilderAST {
  const next = cloneAst(ast);
  next.theme = {
    ...next.theme,
    ...patch,
    palette: {
      ...next.theme.palette,
      ...(patch.palette ?? {}),
    },
    typography: {
      ...next.theme.typography,
      ...(patch.typography ?? {}),
    },
  };
  return next;
}

export function updateHeaderOnAst(
  ast: PageBuilderAST,
  patch: Partial<StoreHeader>
): PageBuilderAST {
  const next = cloneAst(ast);
  next.header = { ...next.header, ...patch };
  return next;
}

export function updateFooterOnAst(
  ast: PageBuilderAST,
  patch: Partial<StoreFooter>
): PageBuilderAST {
  const next = cloneAst(ast);
  next.footer = { ...next.footer, ...patch };
  return next;
}

export function updatePageSeoOnAst(
  ast: PageBuilderAST,
  pageSlug: string,
  patch: Partial<PageDefinition['seo']>
): PageBuilderAST {
  const next = cloneAst(ast);
  next.pages = next.pages.map((p) =>
    p.slug === pageSlug
      ? {
          ...p,
          seo: {
            ...p.seo,
            ...patch,
          },
        }
      : p
  );
  return next;
}

export function validateAst(ast: unknown): { ok: true; data: PageBuilderAST } | { ok: false; error: string } {
  const parsed = PageBuilderASTSchema.safeParse(ast);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  return {
    ok: false,
    error: parsed.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; '),
  };
}

export function createDefaultElementForType(type: SectionElementType): SectionElement {
  const id = `el-${type}-${Math.random().toString(36).slice(2, 7)}`;
  switch (type) {
    case 'heading':
      return {
        id,
        type,
        content: 'Architectural craftsmanship built to endure.',
        style: { fontSizePx: 28, fontWeight: '600', textAlign: 'left' },
      };
    case 'text':
      return {
        id,
        type,
        content: 'Write a crisp product story, material breakdown, sizing note, or studio commitment.',
        style: { fontSizePx: 15, fontWeight: '400', textAlign: 'left' },
      };
    case 'button':
      return {
        id,
        type,
        content: 'Browse Collection',
        href: '#featured-products',
        buttonVariant: 'solid',
      };
    case 'image':
      return {
        id,
        type,
        content: 'Studio editorial photograph',
        imageUrl: CURATED_STUDIO_PHOTOS[0]!.url,
        style: { borderRadiusPx: 8 },
      };
    case 'badge':
      return {
        id,
        type,
        content: 'New Capsule · Limited Batch',
        style: { fontSizePx: 11, fontWeight: '600' },
      };
    case 'feature_card':
      return {
        id,
        type,
        badgeText: '01 · Craftsmanship',
        content: 'Small-batch materials',
        subContent: 'Sourced directly from audited mills and finished in our studio with transparent quality checks.',
        style: { paddingTopPx: 20, paddingBottomPx: 20, paddingXPx: 20, borderWidthPx: 1, borderRadiusPx: 10 },
      };
    case 'pricing_tier':
      return {
        id,
        type,
        badgeText: '$149 / session',
        content: 'Private Consultation & Fitting',
        subContent: 'One-on-one session with custom sizing, fabric swatches, and priority turnaround.',
        href: '#contact',
        buttonVariant: 'solid',
        style: { paddingTopPx: 24, paddingBottomPx: 24, paddingXPx: 24, borderWidthPx: 1, borderRadiusPx: 12 },
      };
    case 'video_embed':
      return {
        id,
        type,
        content: 'Studio Walkthrough Film',
        href: '',
      };
    case 'divider':
      return {
        id,
        type,
        style: { paddingTopPx: 8, paddingBottomPx: 8 },
      };
    case 'spacer':
      return {
        id,
        type,
        spacerHeightPx: 36,
      };
  }
}

export function addElementToSection(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  element: SectionElement,
  insertIndex?: number
): PageBuilderAST {
  return updateSectionOnPage(ast, pageSlug, sectionId, (sec) => {
    const list = Array.isArray(sec.elements) ? [...sec.elements] : [];
    const idx =
      insertIndex !== undefined ? Math.max(0, Math.min(insertIndex, list.length)) : list.length;
    list.splice(idx, 0, element);
    return { ...sec, elements: list };
  });
}

export function updateElementInSection(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  elementId: string,
  patch: Omit<Partial<SectionElement>, 'style'> & { style?: Partial<ElementStyle> }
): PageBuilderAST {
  return updateSectionOnPage(ast, pageSlug, sectionId, (sec) => {
    const list = Array.isArray(sec.elements) ? sec.elements : [];
    return {
      ...sec,
      elements: list.map((el) =>
        el.id === elementId
          ? {
              ...el,
              ...patch,
              style: patch.style ? { ...(el.style ?? {}), ...patch.style } : el.style,
            }
          : el
      ),
    };
  });
}

export function moveElementInSection(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  elementId: string,
  direction: 'up' | 'down'
): PageBuilderAST {
  return updateSectionOnPage(ast, pageSlug, sectionId, (sec) => {
    const list = Array.isArray(sec.elements) ? [...sec.elements] : [];
    const from = list.findIndex((el) => el.id === elementId);
    if (from < 0) return sec;
    const to = direction === 'up' ? from - 1 : from + 1;
    if (to < 0 || to >= list.length) return sec;
    const [moved] = list.splice(from, 1);
    if (!moved) return sec;
    list.splice(to, 0, moved);
    return { ...sec, elements: list };
  });
}

export function duplicateElementInSection(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  elementId: string
): { ast: PageBuilderAST; duplicatedId: string | null } {
  let duplicatedId: string | null = null;
  const nextAst = updateSectionOnPage(ast, pageSlug, sectionId, (sec) => {
    const list = Array.isArray(sec.elements) ? [...sec.elements] : [];
    const idx = list.findIndex((el) => el.id === elementId);
    if (idx < 0) return sec;
    const copy = cloneAst(list[idx]!);
    copy.id = `el-${copy.type}-${Math.random().toString(36).slice(2, 7)}`;
    duplicatedId = copy.id;
    list.splice(idx + 1, 0, copy);
    return { ...sec, elements: list };
  });
  return { ast: nextAst, duplicatedId };
}

export function removeElementFromSection(
  ast: PageBuilderAST,
  pageSlug: string,
  sectionId: string,
  elementId: string
): PageBuilderAST {
  return updateSectionOnPage(ast, pageSlug, sectionId, (sec) => ({
    ...sec,
    elements: (sec.elements ?? []).filter((el) => el.id !== elementId),
  }));
}

export interface StoreMediaEntry {
  url: string;
  label: string;
  source: 'product' | 'page';
}

export function extractStoreMediaLibrary(
  ast: PageBuilderAST,
  products: ProductDTO[]
): StoreMediaEntry[] {
  const seen = new Set<string>();
  const entries: StoreMediaEntry[] = [];

  const push = (url: unknown, label: string, source: 'product' | 'page') => {
    if (typeof url !== 'string') return;
    const clean = url.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    entries.push({ url: clean, label, source });
  };

  if (ast.header.logoUrl) {
    push(ast.header.logoUrl, 'Store Logo', 'page');
  }

  for (const page of ast.pages) {
    if (page.seo.ogImage) push(page.seo.ogImage, `${page.title} · SEO Cover`, 'page');
    for (const sec of page.sections) {
      const p = sec.props as Record<string, unknown>;
      if (typeof p.imageUrl === 'string') {
        push(p.imageUrl, `${page.title} · ${sec.label ?? sec.type}`, 'page');
      }
      if (Array.isArray(p.images)) {
        p.images.forEach((img, idx) =>
          push(img, `${page.title} · Gallery ${idx + 1}`, 'page')
        );
      }
      if (Array.isArray(sec.elements)) {
        sec.elements.forEach((el) => {
          if (el.imageUrl) push(el.imageUrl, el.content || `${page.title} · Element Photo`, 'page');
        });
      }
    }
  }

  for (const prod of products) {
    prod.images.forEach((img, idx) =>
      push(img, idx === 0 ? prod.title : `${prod.title} (${idx + 1})`, 'product')
    );
  }

  return entries;
}
