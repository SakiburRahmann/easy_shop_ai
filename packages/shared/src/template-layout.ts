/**
 * Storefront layout DNA for mobile template publishing (owner directives
 * (c)+(d), 2026-12-20 — mirrors web PRs #459/#461 at mobile fidelity).
 *
 * Before this module, `buildMobileTemplateAst` published the IDENTICAL
 * `createDefaultAst` skeleton for every template — only palette colors and
 * the hero subheadline differed. The owner's complaint ("themes are
 * basically the same with just different pictures") was structurally exact
 * on the mobile publishing path, and a mobile republish would overwrite a
 * rich web-composed storefront with the flat skeleton.
 *
 * This module composes per-family layout DNA onto the base AST:
 *   - `catalog` — the #459 commerce-essential anatomy (control group):
 *     announcement → hero → trust bar → featured grid → collections →
 *     story → newsletter → lead form.
 *   - `editorial_boutique` — journal-first: overlay hero, editorial-row
 *     featured ("The Lookbook"), image-left story, no collections/stats.
 *   - `service_led` — booking-first: booking CTA after the trust bar,
 *     quick-add OFF, quote-language lead form.
 *
 * HONEST-COMPOSITION RULES (same class the web gates enforce — violations
 * are the AI-slop traits the owner banned):
 *   - Trust-bar facts are PLATFORM-TRUE only (the Policies page's own
 *     claims: 14-day returns, encrypted checkout, store chat, tracking).
 *     No fabricated numbers, no fake urgency, no invented discount codes.
 *   - No fabricated Q&A: the FAQ teaser the web families compose is built
 *     from each template's OWN FAQs. Mobile templates carry none, so
 *     `faq_accordion` is never composed here. When mobile templates gain
 *     real FAQ/testimonial content, this module is the extension point —
 *     `social_proof_first` and `promo_flash` stay OFF for the same reason
 *     (they need real testimonial/deal content to exist honestly).
 *   - Anchor resolvability by construction: every nav/footer/CTA href
 *     resolves to a home section id the family composes, the
 *     renderer-synthesized `#featured-products` anchor, or an
 *     always-emitted page slug (#home/#about/#faq/#contact/#policies).
 *
 * Pure functions only: no DOM, no storage, no fetches. The composition is
 * deterministic given (base AST, template identity).
 */

import type { PageBuilderAST, PageSection, StoreTheme } from './ast.js';

export type StorefrontLayoutId = 'catalog' | 'editorial_boutique' | 'service_led';

/** Platform-TRUE trust facts (web #459 verbatim) — the only claims allowed
 * in the composed trust bar: they are the platform's own Policies-page
 * copy, not merchant-invented marketing. */
export const TRUST_BAR_ITEMS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '14-Day', label: 'Hassle-Free Returns' },
  { value: 'Encrypted', label: 'Secure Platform Checkout' },
  { value: 'Direct', label: 'Store Chat With the Owner' },
  { value: 'Automated', label: 'Order Tracking Updates' },
];

/**
 * Family header vocabularies (web #461 verbatim). Every href resolves via
 * the storefront nav resolver: `#home`/`#about`/`#faq`/`#contact` are page
 * slugs the base AST always emits; `#featured-products` is the anchor the
 * renderer always paints on featured_products sections.
 */
export const FAMILY_NAV_ITEMS: Record<StorefrontLayoutId, Array<{ id: string; label: string; href: string }>> = {
  catalog: [
    { id: 'nav-home', label: 'Home', href: '#home' },
    { id: 'nav-shop', label: 'Catalog', href: '#featured-products' },
    { id: 'nav-about', label: 'About', href: '#about' },
    { id: 'nav-faq', label: 'FAQ', href: '#faq' },
    { id: 'nav-contact', label: 'Contact', href: '#contact' },
  ],
  editorial_boutique: [
    { id: 'nav-home', label: 'Home', href: '#home' },
    { id: 'nav-shop', label: 'Lookbook', href: '#featured-products' },
    { id: 'nav-about', label: 'Journal', href: '#about' },
    { id: 'nav-faq', label: 'FAQ', href: '#faq' },
    { id: 'nav-contact', label: 'Contact', href: '#contact' },
  ],
  service_led: [
    { id: 'nav-home', label: 'Home', href: '#home' },
    { id: 'nav-shop', label: 'Services', href: '#featured-products' },
    { id: 'nav-about', label: 'About', href: '#about' },
    { id: 'nav-faq', label: 'FAQ', href: '#faq' },
    { id: 'nav-contact', label: 'Contact', href: '#contact' },
  ],
};

const FAMILY_ANIMATION_PRESET: Record<StorefrontLayoutId, StoreTheme['animationPreset']> = {
  catalog: 'editorial',
  editorial_boutique: 'editorial',
  service_led: 'subtle',
};

/** Category-driven family mapping (mobile template categories). */
const CATEGORY_FAMILY: Record<string, StorefrontLayoutId> = {
  'services-consulting': 'service_led',
  'fashion-apparel': 'editorial_boutique',
  'beauty-personal-care': 'editorial_boutique',
  'other-general': 'editorial_boutique',
  'electronics-tech': 'catalog',
  'digital-media': 'catalog',
  'food-beverage': 'catalog',
  'b2b-wholesale': 'catalog',
};

/** Per-template override (template-name DNA wins over its category). */
const TEMPLATE_FAMILY_OVERRIDE: Record<string, StorefrontLayoutId> = {
  'minimal-editorial': 'editorial_boutique',
};

/** Resolve the layout family for a mobile template. Unknown categories
 * fall back to the `catalog` control group (the #459 baseline anatomy). */
export function layoutFamilyForTemplate(
  templateId: string,
  categoryId: string
): StorefrontLayoutId {
  const override = TEMPLATE_FAMILY_OVERRIDE[templateId];
  if (override) return override;
  return CATEGORY_FAMILY[categoryId] ?? 'catalog';
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function pickSection(sections: PageSection[], id: string): PageSection | undefined {
  return sections.find((s) => s.id === id);
}

function trustBarSection(theme: StoreTheme): PageSection {
  return {
    id: 'sec-trust-bar',
    type: 'stats_proof',
    variant: 'grid',
    visible: true,
    props: { items: TRUST_BAR_ITEMS.map((item) => ({ ...item })) },
    style: {
      paddingY: 'sm',
      align: 'center',
      backgroundColor: theme.palette.surface,
      textColor: theme.palette.text,
    },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 350 },
  };
}

function newsletterSection(): PageSection {
  return {
    id: 'sec-newsletter',
    type: 'newsletter_banner',
    variant: 'default',
    visible: true,
    props: {
      title: 'Join the List',
      subtitle: 'New releases, restocks and owner-only offers — straight to your inbox, no noise.',
    },
    style: { paddingY: 'lg', align: 'center' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
  };
}

/**
 * Compose the family DNA onto the base AST (mobile-fidelity mirror of web
 * #461). Returns a NEW AST; the input is never mutated. Reuses the base
 * home sections by id (announcement/hero/featured/story/lead) so store
 * name/tagline content flows through unchanged, re-variants them per
 * family, and inserts the honest commerce trio.
 */
export function composeMobileStorefrontAst(
  base: PageBuilderAST,
  input: { templateId: string; categoryId: string }
): PageBuilderAST {
  const family = layoutFamilyForTemplate(input.templateId, input.categoryId);
  const ast = clone(base);
  const home = ast.pages.find((p) => p.slug === 'home') ?? ast.pages[0]!;

  const announcement = pickSection(home.sections, 'sec-announcement');
  const hero = pickSection(home.sections, 'sec-hero');
  const featured = pickSection(home.sections, 'sec-featured');
  const story = pickSection(home.sections, 'sec-story');
  const lead = pickSection(home.sections, 'sec-lead-form');
  if (!announcement || !hero || !featured || !story || !lead) {
    return ast; // Base shape drifted — publish the base untouched rather than guess.
  }

  const storeName = typeof hero.props.headline === 'string' ? hero.props.headline : '';
  const featuredProps = { ...(featured.props as Record<string, unknown>) };
  const storyProps = { ...(story.props as Record<string, unknown>) };
  const leadProps = { ...(lead.props as Record<string, unknown>) };

  let composed: PageSection[];
  switch (family) {
    case 'editorial_boutique': {
      hero.variant = 'overlay';
      featured.variant = 'editorial_row';
      featuredProps.title = 'The Lookbook';
      featuredProps.subtitle = 'Editorial picks and styling notes from the current edit.';
      story.variant = 'image_left';
      storyProps.eyebrow = 'From the Journal';
      composed = [
        announcement,
        hero,
        trustBarSection(ast.theme),
        { ...featured, props: featuredProps },
        { ...story, props: storyProps },
        newsletterSection(),
        lead,
      ];
      break;
    }
    case 'service_led': {
      featuredProps.title = 'Services & Packages';
      featuredProps.subtitle = 'Bookable services and packages, configured by the owner.';
      featuredProps.showQuickAdd = false;
      composed = [
        announcement,
        hero,
        trustBarSection(ast.theme),
        {
          id: 'sec-booking',
          type: 'service_booking_cta',
          variant: 'banner',
          visible: true,
          props: {
            eyebrow: 'Book Directly',
            title: `Reserve Time With ${storeName}`,
            body: 'Appointments, consultations and bookings — request a slot and the owner confirms in Store Chat.',
            ctaLabel: 'Browse Bookable Services',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
        { ...featured, props: featuredProps },
        story,
        newsletterSection(),
        {
          ...lead,
          props: {
            ...leadProps,
            title: 'Request a Quote',
            subtitle: 'Tell us about your project or engagement — the owner replies with a tailored quote.',
            submitLabel: 'Request Quote',
          },
        },
      ];
      break;
    }
    default: {
      // catalog — the control group: base sequence + the commerce trio
      // (trust bar under hero, collections bento, newsletter before lead).
      const collections: PageSection = {
        id: 'sec-collections',
        type: 'collections_grid',
        variant: 'bento',
        visible: true,
        props: {
          title: 'Curated Collections',
          subtitle: 'Explore seasonal edits and dedicated product lines.',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
      };
      featuredProps.title = 'Featured Catalog';
      featuredProps.subtitle = `Signature releases and best sellers from ${storeName}.`;
      composed = [
        announcement,
        hero,
        trustBarSection(ast.theme),
        { ...featured, props: featuredProps },
        collections,
        story,
        newsletterSection(),
        lead,
      ];
      break;
    }
  }

  home.sections = composed;
  ast.templateId = input.templateId;
  ast.theme.animationPreset = FAMILY_ANIMATION_PRESET[family];
  ast.header.navItems = clone(FAMILY_NAV_ITEMS[family]);
  return ast;
}
