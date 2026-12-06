import {
  PageBuilderASTSchema,
  type PageBuilderAST,
  type PageDefinition,
  type PageSection,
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
  let targetIdx = currentIdx;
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
