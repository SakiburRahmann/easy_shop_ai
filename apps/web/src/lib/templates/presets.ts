import {
  BUSINESS_TAXONOMY,
  type PageBuilderAST,
  type PageSection,
  type StoreTheme,
} from '@easyshop/shared';

/**
 * Storefront layout DNA (2026-12-19 02:50-02:57 +08:
 * "themes are basically the same with just different pictures. we need
 * different varieties of themes for our website creation and templates.
 * just like platforms like Shopify and odoo."
 *
 * Before this module, `instantiateTemplateAst` gave ALL 39 templates the
 * identical home sequence — the only structural variance in the whole
 * catalog was one optional `extraSection` plus hero/header variants, i.e.
 * exactly the palette-swap sameness the design review flagged.
 *
 * OWNER DIRECTIVE 2026-12-27 02:58 (+08): "make new website templates with
 * different Designs, different styles, animations" — the catalog grew from
 * 39 templates / 5 families to 48 templates / 8 families. Three new DNA
 * families joined the original five:
 *   - `minimal_mono`   — gallery-led minimalism: hero → shortlist grid →
 *     story → showcase, no collections/stats/testimonials rails.
 *   - `luxury_night`   — dark vault: stats rail early, collections BEFORE
 *     the product grid, concierge lead language, champagne-on-charcoal
 *     palettes with light-on-dark text.
 *   - `playful_bazaar` — bright market energy: countdown banner above the
 *     hero, collections grid re-framed as market stalls, shoutout
 *     testimonials, rounded palettes with pop accents.
 * Every family is composed ONLY from section types StorefrontRenderer
 * already ships (hero/featured/editorial_story/collections/image_gallery/
 * stats_proof/testimonials/faq_accordion/lead_contact_form/newsletter_banner/
 * announcement_bar/countdown_promo/service_booking_cta/social_wall) — zero
 * schema or renderer changes, same honest-composition rules as the
 * original five (no fabricated codes, claims, credits or imagery).
 *
 * A layout blueprint owns the things that make a storefront feel like a
 * DIFFERENT website, not a reskin:
 *   1. the home-page section SEQUENCE (which blocks, in which order, which
 *      are absent),
 *   2. the section variants (grid vs editorial_row vs compact),
 *   3. the vocabulary (nav labels + section titles),
 *   4. the motion character (theme.animationPreset, consumed by
 *      storefront-motion.ts).
 *
 * The #459 commerce-essential composition (trust bar / FAQ teaser /
 * newsletter capture / category showcase slot) is a MEMBER of every family:
 * the trust bar always sits immediately below the hero and the newsletter
 * capture always closes the page, so the #459 anatomy gates hold on every
 * template while the DNA around them diverges. Templates are assigned
 * DISTINCT families per category via LAYOUT_MATRIX so a seller browsing
 * their niche sees genuinely different websites (the Shopify/Odoo bar), and
 * templates.test.ts pins the guarantee: eight distinct home-sequence
 * signatures, per-category distinct layoutIds, Zod-valid ASTs, resolvable
 * anchors, family census >= 3.
 *
 * Zero schema or renderer changes: every blueprint section type/variant is
 * already implemented by StorefrontRenderer; hrefs use only shapes
 * resolveStorefrontNavAction resolves (#page-slug / #section-id, and the
 * #featured-products anchor the renderer always emits for featured_products).
 */
export const STOREFRONT_LAYOUT_IDS = [
  'catalog',
  'editorial_boutique',
  'promo_flash',
  'service_led',
  'social_proof_first',
  'minimal_mono',
  'luxury_night',
  'playful_bazaar',
  'kinetic_mosaic',
  'lookbook_atelier',
  'prologue_first',
] as const;

export type StorefrontLayoutId = (typeof STOREFRONT_LAYOUT_IDS)[number];

/**
 * Per-category layout rotation. Rows 0-2 map the ORIGINAL 39-template
 * catalog (slots 0-2); the 02:58-directive wave appends a 4th family to the
 * nine categories that received a 4th template, so slot 3 lands on the new
 * DNA; the kinetic_mosaic film-led family takes slot 4 in electronics-tech
 * (after the wave's minimal_mono) and slot 3 in health-fitness +
 * automotive-transport; the lookbook_atelier gallery-led family takes slot 5
 * in fashion-apparel and home-living and slot 4 in art-crafts-media; the
 * prologue_first story-led family takes slot 5 in food-drink and
 * beauty-personal-care and slot 4 in services-bookings-events.
 * Per-category family distinctness holds throughout.
 */
const LAYOUT_MATRIX: Record<string, readonly StorefrontLayoutId[]> = {
  'fashion-apparel': ['editorial_boutique', 'catalog', 'social_proof_first', 'luxury_night', 'lookbook_atelier'],
  'beauty-personal-care': ['editorial_boutique', 'social_proof_first', 'catalog', 'luxury_night', 'prologue_first'],
  'home-living': ['catalog', 'editorial_boutique', 'social_proof_first', 'minimal_mono', 'lookbook_atelier'],
  'food-drink': ['promo_flash', 'social_proof_first', 'catalog', 'luxury_night', 'prologue_first'],
  'electronics-tech': ['catalog', 'promo_flash', 'social_proof_first', 'minimal_mono', 'kinetic_mosaic'],
  'health-fitness': ['service_led', 'social_proof_first', 'catalog', 'kinetic_mosaic'],
  'baby-kids-toys': ['catalog', 'editorial_boutique', 'social_proof_first', 'playful_bazaar'],
  pets: ['social_proof_first', 'editorial_boutique', 'catalog', 'playful_bazaar'],
  'art-crafts-media': ['editorial_boutique', 'social_proof_first', 'catalog', 'minimal_mono', 'lookbook_atelier'],
  'automotive-transport': ['catalog', 'service_led', 'promo_flash', 'kinetic_mosaic'],
  'services-bookings-events': ['service_led', 'social_proof_first', 'catalog', 'prologue_first'],
  'digital-products-b2b': ['service_led', 'catalog', 'social_proof_first'],
  'other-general': ['catalog', 'promo_flash', 'editorial_boutique', 'playful_bazaar'],
};

export interface AgencyTemplate {
  layoutId: StorefrontLayoutId;
  id: string;
  name: string;
  categoryId: string;
  subcategoryIds: string[];
  badge: string;
  description: string;
  previewImageUrl: string;
  theme: StoreTheme;
  defaultHeaderVariant: 'minimal' | 'centered' | 'split' | 'editorial';
  heroVariant: 'split' | 'centered' | 'overlay' | 'minimal';
  heroBadge: string;
  heroHeadline: string;
  heroSubheadline: string;
  storyEyebrow: string;
  storyTitle: string;
  storyBody: string;
  storyImageUrl: string;
  announcementText: string;
  stats: Array<{ value: string; label: string }>;
  faqs: Array<{ question: string; answer: string }>;
  testimonials: Array<{ quote: string; author: string; role: string }>;
  extraSection?: PageSection;
}

function buildTemplateSpec(
  id: string,
  name: string,
  categoryId: string,
  badge: string,
  description: string,
  previewImageUrl: string,
  storyImageUrl: string,
  theme: StoreTheme,
  copy: {
    headerVariant?: 'minimal' | 'centered' | 'split' | 'editorial';
    heroVariant?: 'split' | 'centered' | 'overlay' | 'minimal';
    heroBadge: string;
    heroHeadline: string;
    heroSubheadline: string;
    storyEyebrow: string;
    storyTitle: string;
    storyBody: string;
    announcementText: string;
    stats: Array<{ value: string; label: string }>;
    faqs: Array<{ question: string; answer: string }>;
    testimonials: Array<{ quote: string; author: string; role: string }>;
    extraSection?: PageSection;
    layoutId?: StorefrontLayoutId;
  }
): AgencyTemplate {
  const cat = BUSINESS_TAXONOMY.find((c) => c.id === categoryId);
  const subcategoryIds = cat ? cat.subcategories.map((s) => s.id) : ['general-store'];
  return {
    id,
    name,
    categoryId,
    subcategoryIds,
    badge,
    description,
    previewImageUrl,
    storyImageUrl,
    theme,
    defaultHeaderVariant: copy.headerVariant ?? 'minimal',
    heroVariant: copy.heroVariant ?? 'split',
    heroBadge: copy.heroBadge,
    heroHeadline: copy.heroHeadline,
    heroSubheadline: copy.heroSubheadline,
    storyEyebrow: copy.storyEyebrow,
    storyTitle: copy.storyTitle,
    storyBody: copy.storyBody,
    announcementText: copy.announcementText,
    stats: copy.stats,
    faqs: copy.faqs,
    testimonials: copy.testimonials,
    extraSection: copy.extraSection,
    layoutId: copy.layoutId ?? 'catalog',
  };
}

export const AGENCY_TEMPLATES: AgencyTemplate[] = [
  // 1. FASHION & APPAREL
  buildTemplateSpec(
    'fashion-obsidian-editorial',
    'Obsidian Atelier',
    'fashion-apparel',
    'Editorial Lookbook',
    'High-contrast architectural menswear & tailoring showcase with razor-sharp grids and Playfair Display headlines.',
    'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#111113',
        secondary: '#27272A',
        accent: '#C2410C',
        background: '#FAF9F6',
        surface: '#FFFFFF',
        text: '#111113',
        muted: '#6B7280',
      },
      typography: { displayFont: 'Playfair Display', bodyFont: 'DM Sans' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'split',
      heroBadge: 'Autumn / Winter Capsule',
      heroHeadline: 'Tailored silhouettes engineered for movement',
      heroSubheadline: 'Small-batch merino outerwear, structured bags, and everyday architectural wardrobe pieces.',
      storyEyebrow: 'Textile Provenance',
      storyTitle: 'Woven in Kyoto, tailored for everyday longevity',
      storyBody: 'We pattern each garment with zero-waste seam allowances, natural horn hardware, and lifetime repair care.',
      announcementText: 'Complimentary express shipping over $120 — Use code ATELIER15 for 15% off',
      stats: [
        { value: '680 gsm', label: 'Merino Wool Weight' },
        { value: '48 hrs', label: 'Studio Dispatch' },
        { value: '4.9 / 5', label: 'Verified Fit Score' },
        { value: '14 Days', label: 'Free Size Exchanges' },
      ],
      faqs: [
        { question: 'How do your tailored garments fit?', answer: 'Our cuts follow a relaxed architectural fit. Ask our Store AI stylist for exact chest and shoulder measurements.' },
        { question: 'Do you ship internationally?', answer: 'Yes, express duties-calculated courier delivery reaches 40+ countries within 3–5 business days.' },
        { question: 'Can boutiques request wholesale pricing?', answer: 'Volume price breaks apply automatically at 5+ and 15+ units, or submit a B2B quote below.' },
      ],
      testimonials: [
        { quote: 'The drape and weight on the merino coat rival houses charging three times the price.', author: 'Claire H.', role: 'Architect, Zurich' },
        { quote: 'Store AI gave me exact sleeve measurements before checkout. Fit is spot on.', author: 'Marcus T.', role: 'Verified Buyer' },
        { quote: 'Impeccable stitching and plastic-free garment packaging.', author: 'Sora K.', role: 'Stylist, Tokyo' },
      ],
    }
  ),
  buildTemplateSpec(
    'fashion-street-drop',
    'Streetwear Drop Lab',
    'fashion-apparel',
    'High-Velocity Drop',
    'Bold Space Grotesk lookbook built for limited footwear drops, streetwear capsules, and live countdown releases.',
    'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#09090B',
        secondary: '#18181B',
        accent: '#BE123C',
        background: '#F4F4F5',
        surface: '#FFFFFF',
        text: '#09090B',
        muted: '#52525B',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'Plus Jakarta Sans' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'split',
      heroVariant: 'overlay',
      heroBadge: 'Capsule 04 Live Now',
      heroHeadline: 'Limited-run sneakers & heavy fleece drops',
      heroSubheadline: 'Numbered seasonal runs — once a colorway sells out, it never restocks.',
      storyEyebrow: 'Drop Architecture',
      storyTitle: '420gsm loopback cotton & Vibram sole tooling',
      storyBody: 'Designed in small numbered editions with transparent stock counters and instant express dispatch.',
      announcementText: 'DROP 04 LIVE — Limited sizes left in Obsidian & Chalk',
      stats: [
        { value: '500 Pairs', label: 'Numbered Edition' },
        { value: '24 hrs', label: 'Same-Week Dispatch' },
        { value: '100%', label: 'Authenticity Serial' },
        { value: '24/7', label: 'Size Guidance AI' },
      ],
      faqs: [
        { question: 'How fast do limited drops sell out?', answer: 'Most core sizes move within 48 hours. Use live stock checks in Store Chat to reserve yours.' },
        { question: 'Are sneakers true to size?', answer: 'Yes — select your regular US/EU size, or half size up for wider feet.' },
      ],
      testimonials: [
        { quote: 'Zero friction checkout and arrived double-boxed in 2 days.', author: 'Devon M.', role: 'Sneaker Collector' },
        { quote: 'The 420gsm hoodie feels indestructible.', author: 'Nadia P.', role: 'Verified Buyer' },
      ],
      extraSection: {
        id: 'sec-drop-countdown',
        type: 'countdown_promo',
        variant: 'banner',
        visible: true,
        props: {
          badge: 'Drop Window',
          title: 'Use code DROP15 before archive lock',
          subtitle: 'Save 15% on qualifying apparel & footwear orders.',
          code: 'DROP15',
          endsAtText: 'Archive closes Sunday midnight',
          ctaLabel: 'Shop the Drop',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'zoom', hoverEffect: 'none', durationMs: 450 },
      },
    }
  ),

  // 2. BEAUTY & PERSONAL CARE
  buildTemplateSpec(
    'beauty-botanical-atelier',
    'Botanical Apothecary',
    'beauty-personal-care',
    'Clean Skincare',
    'Soft serif typography paired with warm clay neutrals for organic serums, fragrances, and clean bath lines.',
    'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#3F2E26',
        secondary: '#7C5D4E',
        accent: '#B45309',
        background: '#FBF8F4',
        surface: '#FFFFFF',
        text: '#29201B',
        muted: '#786B63',
      },
      typography: { displayFont: 'Cormorant Garamond', bodyFont: 'DM Sans' },
      radius: 'lg',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'split',
      heroBadge: 'Cold-Pressed Botanicals',
      heroHeadline: 'Barrier-first rituals backed by clinical actives',
      heroSubheadline: 'Small-batch botanical serums, mineral SPFs, and calming evening balms.',
      storyEyebrow: 'Formulation Ethos',
      storyTitle: 'Zero synthetic fillers. Full batch transparency.',
      storyBody: 'Every formula publishes full INCI concentrations and pairs with our Store AI routine builder.',
      announcementText: 'Free travel cleanser on skincare sets over $75',
      stats: [
        { value: '100%', label: 'Vegan & Cruelty-Free' },
        { value: '0%', label: 'Silicones & Parabens' },
        { value: '94%', label: 'Saw Brighter Skin in 14d' },
        { value: '30 Days', label: 'Empty-Bottle Guarantee' },
      ],
      faqs: [
        { question: 'Is your range safe for sensitive skin?', answer: 'Yes — dermatologist tested, fragrance-free core formulas. Ask Store AI for a personalized routine.' },
        { question: 'What is the shelf life once opened?', answer: '12 months PAO with cold-filled violet glass bottles to preserve antioxidant potency.' },
      ],
      testimonials: [
        { quote: 'Finally a Vitamin C serum that calmed redness instead of irritating my barrier.', author: 'Elena V.', role: 'Esthetician' },
        { quote: 'Store AI matched my dry/combination skin type in three questions.', author: 'Priya N.', role: 'Verified Buyer' },
      ],
    }
  ),
  buildTemplateSpec(
    'beauty-salon-sanctuary',
    'Lumière Spa & Salon',
    'beauty-personal-care',
    'Bookable Spa + Retail',
    'Tailored for salons, spas, and hair studios selling treatment bookings alongside home-care kits.',
    'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E293B',
        secondary: '#334155',
        accent: '#0F766E',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#64748B',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Bookable Treatments & Care',
      heroHeadline: 'Restorative facials, scalp therapy & take-home care',
      heroSubheadline: 'Reserve your chair slot directly online or shop salon-grade hair & skin treatments.',
      storyEyebrow: 'Inside The Sanctuary',
      storyTitle: 'Master stylists and holistic therapists under one roof',
      storyBody: 'Book recurring appointments in seconds with transparent treatment times and bundled retail care.',
      announcementText: 'New weekday facial slots open — Book online with instant confirmation',
      stats: [
        { value: '12+', label: 'Senior Therapists' },
        { value: '4.95 / 5', label: 'Client Satisfaction' },
        { value: '60 min', label: 'Signature Facial' },
        { value: 'Instant', label: 'Slot Confirmation' },
      ],
      faqs: [
        { question: 'How do I book an appointment?', answer: 'Select any service item below, pick your preferred time slot, and confirm at checkout.' },
        { question: 'Can I reschedule?', answer: 'Message us in Store Chat at least 12 hours prior for free rescheduling.' },
      ],
      testimonials: [
        { quote: 'Booking a scalp ritual and picking up the take-home oil in one order was effortless.', author: 'Camille G.', role: 'Monthly Member' },
        { quote: 'Calmest studio ambiance in the city.', author: 'Hannah W.', role: 'Verified Client' },
      ],
      extraSection: {
        id: 'sec-spa-booking',
        type: 'service_booking_cta',
        variant: 'banner',
        visible: true,
        props: {
          eyebrow: 'Studio Calendar',
          title: 'Reserve Your Private Treatment Session',
          body: 'Choose morning or evening treatment slots directly on our service cards.',
          ctaLabel: 'Browse Services',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
      },
    }
  ),

  // 3. HOME & LIVING
  buildTemplateSpec(
    'home-nordic-architect',
    'Nordic Hearth Living',
    'home-living',
    'Scandinavian Craft',
    'Warm architectural minimalism with stoneware, sculptural lighting, and generous white space.',
    'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#292524',
        secondary: '#57534E',
        accent: '#B45309',
        background: '#FAF8F5',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#78716C',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'DM Sans' },
      radius: 'md',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Architectural Objects',
      heroHeadline: 'Warm sculptural lighting & wheel-thrown stoneware',
      heroSubheadline: 'Solid brushed brass lamps, matte ceramic tableware, and linen textiles made to anchor calm rooms.',
      storyEyebrow: 'Nordic Craftsmanship',
      storyTitle: 'Honest natural materials shaped to patina gracefully',
      storyBody: 'Each fixture and ceramic batch is fired, wired, and drop-tested before leaving our workshop.',
      announcementText: 'Save 20% on home lighting orders over $50 with code HEARTH20',
      stats: [
        { value: 'Solid Brass', label: 'Fixture Hardware' },
        { value: '1260°C', label: 'Stoneware Kiln Fired' },
        { value: '5-Year', label: 'Lighting Warranty' },
        { value: 'Zero-Plastic', label: 'Cradle Packaging' },
      ],
      faqs: [
        { question: 'Are lamps compatible with US and EU voltage?', answer: 'Yes — LED fixtures support 110V–240V universally and ship with matching plug kits.' },
        { question: 'Can interior designers request trade pricing?', answer: 'Yes! Wholesale pricing applies on multi-unit orders or submit a trade inquiry below.' },
      ],
      testimonials: [
        { quote: 'The spun brass lamp completely transformed our reading nook. Heavy, tactile, zero glare.', author: 'Henrik B.', role: 'Interior Designer' },
        { quote: 'Every mug has subtle glaze variation that feels genuinely handmade.', author: 'Rachel O.', role: 'Verified Buyer' },
      ],
    }
  ),
  buildTemplateSpec(
    'home-garden-hardware',
    'Timber & Workshop Co.',
    'home-living',
    'Home & Garden',
    'Grounded utilitarian design for kitchenware, garden planters, hardware, and durable indoor-outdoor pieces.',
    'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#14532D',
        secondary: '#1E293B',
        accent: '#B45309',
        background: '#F7F7F3',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#57534E',
      },
      typography: { displayFont: 'Syne', bodyFont: 'DM Sans' },
      radius: 'sm',
      spacing: 'comfortable',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'Kitchen, Patio & Tools',
      heroHeadline: 'Built for heavy culinary & outdoor utility',
      heroSubheadline: 'Seasoned cast iron, frost-proof terracotta planters, and heirloom workshop essentials.',
      storyEyebrow: 'Workshop Standard',
      storyTitle: 'Tested for decades of daily weather and heat',
      storyBody: 'We back every cast-iron vessel and outdoor fixture with spare parts and lifetime care guides.',
      announcementText: 'Free freight delivery on kitchen & patio sets over $150',
      stats: [
        { value: 'Lifetime', label: 'Cast-Iron Guarantee' },
        { value: '-20°C', label: 'Frost-Proof Glaze' },
        { value: '24 hrs', label: 'Support Response' },
        { value: '4.8 / 5', label: 'Trade Rating' },
      ],
      faqs: [
        { question: 'How do you pack heavy stoneware and iron?', answer: 'Custom molded pulp cradles prevent transit breakage; instant replacements ship free if damaged.' },
      ],
      testimonials: [
        { quote: 'These planters survived two brutal winters outdoors without a hairline crack.', author: 'Greg L.', role: 'Landscape Architect' },
      ],
    }
  ),

  // 4. FOOD & DRINK
  buildTemplateSpec(
    'food-artisan-bakery',
    'Levain & Hearth',
    'food-drink',
    'Bakery & Cafe',
    'Mouthwatering warm cream & espresso editorial layout for bakeries, specialty coffee roasters, and pastry bars.',
    'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#451A03',
        secondary: '#78350F',
        accent: '#B45309',
        background: '#FFFBEB',
        surface: '#FFFFFF',
        text: '#27170A',
        muted: '#78716C',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'DM Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'split',
      heroBadge: 'Baked Fresh Dawn Daily',
      heroHeadline: 'Single-origin espresso & 36-hour laminated pastry',
      heroSubheadline: 'Order morning bread boxes, whole-bean coffee subscriptions, or private brunch catering.',
      storyEyebrow: 'Heritage Grain',
      storyTitle: 'Stone-milled regional flour & small-lot micro-roasting',
      storyBody: 'Local pickup ready from 7:00 AM daily, plus refrigerated weekend courier boxes.',
      announcementText: 'Order before 8 PM for next-morning warm pastry pickup',
      stats: [
        { value: '36 hrs', label: 'Sourdough Ferment' },
        { value: '7:00 AM', label: 'Daily Oven Pull' },
        { value: '100%', label: 'Cultured Butter' },
        { value: 'Local + Ship', label: 'Same-Day Pickup' },
      ],
      faqs: [
        { question: 'Do you handle office or event catering?', answer: 'Yes! Use our catering inquiry form below for groups of 10 to 300 guests.' },
        { question: 'Are allergen lists available?', answer: 'Ask Store AI about gluten, nut, or dairy ingredients for any bake on the menu.' },
      ],
      testimonials: [
        { quote: 'The cardamom knot and single-origin Ethiopia pour-over are unbeatable.', author: 'Tessa K.', role: 'Daily Regular' },
        { quote: 'Delivered catering for 45 guests piping warm and right on the dot.', author: 'Omar F.', role: 'Studio Coordinator' },
      ],
    }
  ),
  buildTemplateSpec(
    'food-bistro-pantry',
    'Osteria Pantry & Catering',
    'food-drink',
    'Restaurant & Pantry',
    'Rich olive-and-terracotta culinary storefront for restaurants, meal prep, and gourmet pantry jars.',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E3A2F',
        secondary: '#365314',
        accent: '#C2410C',
        background: '#FAF9F5',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#57534E',
      },
      typography: { displayFont: 'Playfair Display', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'overlay',
      heroBadge: 'Chef Pantry & Weekly Kits',
      heroHeadline: 'Restaurant-grade sauces, olive oils & chef meal kits',
      heroSubheadline: 'Bring our dining room pantry home with small-batch condiments and bookable chef tasting boxes.',
      storyEyebrow: 'From Kitchen to Table',
      storyTitle: 'Pressed, simmered & jarred in our main commissary',
      storyBody: 'Zero preservatives—crafted for effortless 15-minute weeknight dinners.',
      announcementText: 'Weekly dinner boxes ship every Wednesday — Reserve yours early',
      stats: [
        { value: 'Early Harvest', label: 'Cold-Pressed Oils' },
        { value: '15 Min', label: 'Prep at Home' },
        { value: '4.9 / 5', label: 'Chef Rating' },
        { value: 'Direct', label: 'Local Pickup Ready' },
      ],
      faqs: [
        { question: 'How long do chilled meal kits stay fresh?', answer: 'Up to 5 days refrigerated upon arrival with insulated ice liners.' },
      ],
      testimonials: [
        { quote: 'The fermented chili crisp and slow-cooked ragù turned Tuesday night into an event.', author: 'Jonas A.', role: 'Home Cook' },
      ],
    }
  ),

  // 5. ELECTRONICS & TECH
  buildTemplateSpec(
    'tech-soniclabs-precision',
    'SonicLabs Hardware',
    'electronics-tech',
    'Flagship Hardware',
    'Precision dark-slate & electric-cobalt storefront engineered for headphones, laptops, cameras, and specs tables.',
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0F172A',
        secondary: '#1E293B',
        accent: '#2563EB',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Reference Series Gen 3',
      heroHeadline: 'Acoustic clarity measured to reference tolerances',
      heroSubheadline: 'Planar magnetic headphones, balanced desktop DACs, and modular creator gear backed by full spec transparency.',
      storyEyebrow: 'Acoustic Lab',
      storyTitle: 'Zero-coloration tuning inside anechoic chambers',
      storyBody: 'Every unit ships with its serialized frequency-response curve and replaceable battery architecture.',
      announcementText: 'Use code SOUND10 for $10 off hardware orders over $40',
      stats: [
        { value: '50 mm', label: 'Beryllium Drivers' },
        { value: '42 hrs', label: 'Lossless Battery' },
        { value: '2-Year', label: 'Hardware Warranty' },
        { value: '24-Bit', label: 'USB-C DAC Audio' },
      ],
      faqs: [
        { question: 'Does it work wired over USB-C and 3.5mm?', answer: 'Yes — passive analog 3.5mm and lossless 24-bit/96kHz USB-C audio cables are both included.' },
        { question: 'Can Store AI help compare models?', answer: 'Yes! Ask Sonic Specialist in Store Chat to compare impedance, weight, and ANC specs side-by-side.' },
      ],
      testimonials: [
        { quote: 'Studio-neutral mids with sub-bass control that makes mixing on the road reliable.', author: 'Kenji N.', role: 'Mastering Engineer' },
        { quote: 'Replaceable earpads and battery mean these will last a decade.', author: 'Liam D.', role: 'Verified Buyer' },
      ],
    }
  ),
  buildTemplateSpec(
    'tech-repair-smart-home',
    'CircuitCare & Appliances',
    'electronics-tech',
    'Gadgets & Repair',
    'Crisp technical storefront tailored for smart home appliances, computer builds, and bookable tech diagnostics.',
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#111827',
        secondary: '#1F2937',
        accent: '#0369A1',
        background: '#F1F5F9',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'DM Sans' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'Certified Devices & Bench Repair',
      heroHeadline: 'Refurbished workstations, smart gear & same-day diagnostics',
      heroSubheadline: 'Shop warranty-backed hardware or reserve a 45-minute repair bench slot.',
      storyEyebrow: 'Technician Bench',
      storyTitle: '24-point stress testing on every machine we ship',
      storyBody: 'Includes serialized diagnostic scorecards and live technician chat support.',
      announcementText: 'Book express device repair slots online with upfront fixed pricing',
      stats: [
        { value: '24-Point', label: 'Bench Diagnostic' },
        { value: '90-Day', label: 'Repair Guarantee' },
        { value: 'Same Day', label: 'Express Turnaround' },
        { value: '4.9 / 5', label: 'Verified Repairs' },
      ],
      faqs: [
        { question: 'Do you cover water damage or logic board repair?', answer: 'Select our diagnostic bench service slot below for full board-level testing.' },
      ],
      testimonials: [
        { quote: 'Saved my workstation logic board in under 4 hours.', author: 'Alex P.', role: 'Video Editor' },
      ],
    }
  ),

  // 6. HEALTH & FITNESS
  buildTemplateSpec(
    'health-kinetic-performance',
    'Kinetic Labs & Gear',
    'health-fitness',
    'Supplements & Gear',
    'High-energy emerald & charcoal visual system for clean supplements, recovery tools, and athletic equipment.',
    'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#064E3B',
        secondary: '#0F172A',
        accent: '#047857',
        background: '#F8FAF9',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Third-Party Lab Tested',
      heroHeadline: 'Clean endurance fuel & strength hardware built to perform',
      heroSubheadline: 'Informed-Sport verified electrolytes, creatine, and studio-grade recovery equipment.',
      storyEyebrow: 'Performance Standard',
      storyTitle: 'Every batch lab-assayed for purity and dosage accuracy',
      storyBody: 'Zero proprietary blends—every milligram printed upfront with instant QR batch certificates.',
      announcementText: 'Free shaker bottle & express delivery on orders over $70',
      stats: [
        { value: 'NSF / Lab', label: 'Heavy Metal Tested' },
        { value: '0 g', label: 'Added Sugar' },
        { value: '100%', label: 'Transparent Labels' },
        { value: '4.9 / 5', label: 'Athlete Reviews' },
      ],
      faqs: [
        { question: 'Are supplements batch-tested for banned substances?', answer: 'Yes — every lot undergoes independent third-party testing before dispatch.' },
      ],
      testimonials: [
        { quote: 'Zero stomach bloat on long marathon blocks and dissolves cleanly in cold water.', author: 'Sienna R.', role: 'Triathlete' },
      ],
    }
  ),
  buildTemplateSpec(
    'health-pilates-studio',
    'Form & Breath Studio',
    'health-fitness',
    'Gym & Studio Classes',
    'Warm sage & linen studio template for fitness clubs, yoga/pilates class packs, and personal coaching.',
    'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E293B',
        secondary: '#334155',
        accent: '#0F766E',
        background: '#F5F7F5',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'DM Sans' },
      radius: 'lg',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'split',
      heroBadge: 'Small-Group Coaching',
      heroHeadline: 'Strength, mobility & reformer sessions built around you',
      heroSubheadline: 'Reserve drop-in sessions, monthly memberships, or shop studio mats & grip socks.',
      storyEyebrow: 'Coaching Philosophy',
      storyTitle: 'Max 8 athletes per session for form-first guidance',
      storyBody: 'Book upcoming studio slots directly from product cards or ask Store AI to match your level.',
      announcementText: 'First intro mobility assessment 30% off this week',
      stats: [
        { value: '8 Max', label: 'Class Capacity' },
        { value: '35+', label: 'Weekly Sessions' },
        { value: '50 min', label: 'Guided Sessions' },
        { value: 'Instant', label: 'Slot Reservation' },
      ],
      faqs: [
        { question: 'Do I need to bring my own mat?', answer: 'Studio mats, blocks, and towels are all complimentary on site.' },
      ],
      testimonials: [
        { quote: 'My lower-back pain disappeared within six weeks of reformer sessions here.', author: 'Maya K.', role: 'Member' },
      ],
    }
  ),

  // 7. BABY, KIDS & TOYS
  buildTemplateSpec(
    'kids-montessori-wonder',
    'Little Oak Montessori',
    'baby-kids-toys',
    'Montessori & Baby',
    'Gentle sage, buttercream & beechwood aesthetics for organic baby clothing, wooden toys, and nursery gear.',
    'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1596461404969-9ae70f2830c1?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E3A5F',
        secondary: '#334155',
        accent: '#B45309',
        background: '#FEFCE8',
        surface: '#FFFFFF',
        text: '#1E293B',
        muted: '#64748B',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'Plus Jakarta Sans' },
      radius: 'lg',
      spacing: 'comfortable',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'split',
      heroBadge: 'Non-Toxic Certified Play',
      heroHeadline: 'FSC beechwood toys & GOTS organic cotton essentials',
      heroSubheadline: 'Thoughtfully sized play kits and nursery basics finished with water-based child-safe dyes.',
      storyEyebrow: 'Safety Promise',
      storyTitle: 'Zero splinters, zero phthalates, built for hand-me-downs',
      storyBody: 'Tested to ASTM & EN71 toy safety standards across every age milestone from 0 to 8 years.',
      announcementText: 'Gift wrapping & handwritten milestone notes complimentary at checkout',
      stats: [
        { value: '100% FSC', label: 'Sustainably Harvested Wood' },
        { value: 'GOTS', label: 'Organic Nursery Cotton' },
        { value: 'EN71 / ASTM', label: 'Safety Certified' },
        { value: '0–8 Yrs', label: 'Milestone Editions' },
      ],
      faqs: [
        { question: 'How do I choose the right age kit?', answer: 'Tell our Store AI assistant your child’s age in months and we’ll recommend ideal skill-building sets.' },
      ],
      testimonials: [
        { quote: 'My toddler plays with the wooden balance arch every single morning.', author: 'Lauren C.', role: 'Parent of Two' },
      ],
    }
  ),
  buildTemplateSpec(
    'kids-arcade-stationery',
    'BrightBox Toys & School',
    'baby-kids-toys',
    'Creative Kits & School',
    'Playful coral-and-cobalt template designed for STEM puzzles, school backpacks, and family board games.',
    'https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1D4ED8',
        secondary: '#1E293B',
        accent: '#C2410C',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'DM Sans' },
      radius: 'lg',
      spacing: 'comfortable',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'STEM & School Ready',
      heroHeadline: 'Screen-free STEM kits, ergonomic packs & family games',
      heroSubheadline: 'Engaging robotics, art boxes, and classroom-ready gear shipped fast.',
      storyEyebrow: 'Built For Curiosity',
      storyTitle: 'Designed with educators to spark hands-on discovery',
      storyBody: 'Includes illustrated parent activity guides and spare parts support.',
      announcementText: 'Back-to-School bundle discount: Save 15% on orders over $60',
      stats: [
        { value: '50+ Projects', label: 'Hands-On STEM' },
        { value: 'School Bulk', label: 'Classroom Discounts' },
        { value: '24 hrs', label: 'Fast Dispatch' },
        { value: '4.9 / 5', label: 'Teacher Approved' },
      ],
      faqs: [
        { question: 'Do you offer bulk discounts for classrooms?', answer: 'Yes — wholesale tiers trigger automatically for 10+ kits, or message us for school PO quotes.' },
      ],
      testimonials: [
        { quote: 'Our 3rd-grade STEM lab ordered 24 sets and every part held up effortlessly.', author: 'Mr. Evans', role: 'STEM Coordinator' },
      ],
    }
  ),

  // 8. PETS
  buildTemplateSpec(
    'pets-tailored-pantry',
    'WildPaws Nutrition',
    'pets',
    'Pet Food & Gear',
    'Warm forest & terracotta storefront for vet-formulated treats, collars, harnesses, and pet accessories.',
    'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#14532D',
        secondary: '#292524',
        accent: '#C2410C',
        background: '#FAF8F5',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#57534E',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'Plus Jakarta Sans' },
      radius: 'lg',
      spacing: 'comfortable',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Human-Grade Pantry',
      heroHeadline: 'Single-ingredient nutrition & weatherproof adventure gear',
      heroSubheadline: 'Freeze-dried salmon treats, waterproof biothane leashes, and orthopedic beds.',
      storyEyebrow: 'Vet Approved',
      storyTitle: 'Zero fillers, corn, or artificial flavors—ever',
      storyBody: 'Formulated alongside veterinary nutritionists for dogs and cats of every breed size.',
      announcementText: 'Free shipping on treat & harness bundles over $55',
      stats: [
        { value: '100%', label: 'Human-Grade Meat' },
        { value: 'Biothane', label: 'Waterproof Gear' },
        { value: '30-Day', label: 'Clean-Bowl Guarantee' },
        { value: '4.95 / 5', label: 'Pet Parent Rating' },
      ],
      faqs: [
        { question: 'How do I size a harness correctly?', answer: 'Measure chest girth behind front legs and confirm with our Store AI breed sizer.' },
      ],
      testimonials: [
        { quote: 'One walk in the rain and the biothane leash wipes clean in five seconds.', author: 'Chloe B.', role: 'Golden Retriever Owner' },
      ],
    }
  ),
  buildTemplateSpec(
    'pets-grooming-spa',
    'PawHouse Grooming Lounge',
    'pets',
    'Grooming + Care',
    'Friendly coastal blue studio design for bookable dog grooming, mobile wash appointments, and oat shampoos.',
    'https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1587300003388-59208cc962cb?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0F4C81',
        secondary: '#1E293B',
        accent: '#0F766E',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#64748B',
      },
      typography: { displayFont: 'Plus Jakarta Sans', bodyFont: 'DM Sans' },
      radius: 'lg',
      spacing: 'comfortable',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'split',
      heroBadge: 'Cage-Free Grooming + Shop',
      heroHeadline: 'Calm one-on-one grooming slots & gentle coat care',
      heroSubheadline: 'Reserve stress-free bath & trim appointments online or order soothing oatmeal sprays.',
      storyEyebrow: 'Stress-Free Care',
      storyTitle: 'Quiet hydro-baths and fear-free certified groomers',
      storyBody: 'Every appointment runs cage-free with text alerts the moment your pet is ready.',
      announcementText: 'Book weekday grooming appointments online with zero waiting room lines',
      stats: [
        { value: 'Cage-Free', label: 'Fear-Free Certified' },
        { value: 'Oat + Aloe', label: 'pH-Balanced Baths' },
        { value: 'Instant', label: 'Online Slot Booking' },
        { value: '5.0 / 5', label: 'Local Reviews' },
      ],
      faqs: [
        { question: 'How long does a full groom take?', answer: 'Typically 75–90 minutes depending on coat length and breed size.' },
      ],
      testimonials: [
        { quote: 'My anxious rescue actually trots inside wagging his tail now.', author: 'Ben R.', role: 'Regular Client' },
      ],
    }
  ),

  // 9. ART, CRAFTS & MEDIA
  buildTemplateSpec(
    'art-gallery-press',
    'Press & Paper Atelier',
    'art-crafts-media',
    'Prints & Stationery',
    'Museum-grade typography & gallery white framing for fine-art giclée prints, ceramics, and fountain-pen paper.',
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1452860606245-08befc0ff44b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#18181B',
        secondary: '#3F3F46',
        accent: '#9F1239',
        background: '#FAFAF9',
        surface: '#FFFFFF',
        text: '#18181B',
        muted: '#71717A',
      },
      typography: { displayFont: 'Cormorant Garamond', bodyFont: 'DM Sans' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'split',
      heroBadge: 'Archival Editions',
      heroHeadline: 'Museum-grade fine art prints & handmade paper editions',
      heroSubheadline: 'Signed limited editions on 310gsm cotton rag, Japanese notebooks, and brass stationery tools.',
      storyEyebrow: 'Printmaking Studio',
      storyTitle: 'Pigment inks rated for 100+ years without fading',
      storyBody: 'Custom-framed in solid white oak or shipped flat in reinforced archival tubes.',
      announcementText: 'Signed edition prints include numbered provenance certificates',
      stats: [
        { value: '310 gsm', label: 'Hahnemühle Rag' },
        { value: '12-Color', label: 'Archival Pigment' },
        { value: 'Solid Oak', label: 'Optional Framing' },
        { value: '100+ Yrs', label: 'Lightfastness' },
      ],
      faqs: [
        { question: 'Do framed prints ship with glass or museum acrylic?', answer: 'We use UV-filtering anti-reflective gallery acrylic so frames arrive lightweight and shatter-free.' },
      ],
      testimonials: [
        { quote: 'The tonal depth on the cotton rag paper blew me away in person.', author: 'Clara M.', role: 'Art Collector' },
      ],
    }
  ),
  buildTemplateSpec(
    'art-photo-studio',
    'Aperture Creative Studio',
    'art-crafts-media',
    'Photo & Books',
    'Editorial black & warm alabaster showcase for photography studios, bookshops, and custom craft commissions.',
    'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#111827',
        secondary: '#374151',
        accent: '#B45309',
        background: '#F9FAFB',
        surface: '#FFFFFF',
        text: '#111827',
        muted: '#6B7280',
      },
      typography: { displayFont: 'Playfair Display', bodyFont: 'Plus Jakarta Sans' },
      radius: 'sm',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'overlay',
      heroBadge: 'Studio Commissions & Prints',
      heroHeadline: 'Commercial photography shoots, zines & hardcover monographs',
      heroSubheadline: 'Reserve studio portrait days online or order clothbound photo books shipped worldwide.',
      storyEyebrow: 'Darkroom & Daylight',
      storyTitle: 'Medium-format film meets calibrated color delivery',
      storyBody: 'Ideal for creative studios combining physical monographs, digital presets, and session bookings.',
      announcementText: 'Spring lookbook shoot slots now open for booking',
      stats: [
        { value: '2,400 sq ft', label: 'Daylight Cyclorama' },
        { value: '72 hrs', label: 'Proof Delivery' },
        { value: 'Clothbound', label: 'Hardcover Books' },
        { value: '4.9 / 5', label: 'Creative Clients' },
      ],
      faqs: [
        { question: 'Can brands book half-day or full-day studio packages?', answer: 'Yes — choose half-day or full-day slots directly on our service card or send a creative brief below.' },
      ],
      testimonials: [
        { quote: 'Shot our entire winter lookbook here; lighting setup and turnaround were spotless.', author: 'Kuro Team', role: 'Apparel Client' },
      ],
    }
  ),

  // 10. AUTOMOTIVE & TRANSPORT
  buildTemplateSpec(
    'auto-apex-garage',
    'Apex Performance Parts',
    'automotive-transport',
    'Parts & Upgrades',
    'Matte graphite & racing-amber design built for aftermarket parts, forged wheels, lighting kits, and fitment specs.',
    'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#09090B',
        secondary: '#27272A',
        accent: '#C2410C',
        background: '#F4F4F5',
        surface: '#FFFFFF',
        text: '#09090B',
        muted: '#52525B',
      },
      typography: { displayFont: 'Syne', bodyFont: 'Plus Jakarta Sans' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'OEM+ & Track Fitment',
      heroHeadline: 'Forged hardware, aero & chassis upgrades engineered to fit',
      heroSubheadline: 'Verified year/make/model specs with wholesale garage pricing and live fitment AI.',
      storyEyebrow: 'Motorsport Engineering',
      storyTitle: 'CNC-machined billet aluminum & TUV-tested components',
      storyBody: 'Ask Store AI to verify bolt patterns, offsets, and torque specs before ordering.',
      announcementText: 'Same-day warehouse dispatch on orders placed before 3 PM',
      stats: [
        { value: '6061-T6', label: 'Billet Aluminum' },
        { value: 'Same-Day', label: 'Pallet & Parcel Ship' },
        { value: 'Fleet B2B', label: 'Garage Wholesale' },
        { value: '4.9 / 5', label: 'Fitment Accuracy' },
      ],
      faqs: [
        { question: 'How do I confirm wheel or brake clearance?', answer: 'Message our Store AI specialist with your chassis code and brake caliper size for instant verification.' },
      ],
      testimonials: [
        { quote: 'Bolt-on perfection—zero rubbing and arrived with full torque spec sheet.', author: 'Victor K.', role: 'Track Enthusiast' },
      ],
    }
  ),
  buildTemplateSpec(
    'auto-detailing-bay',
    'GlossWorks Detailing & Fleet',
    'automotive-transport',
    'Detailing & Rentals',
    'Crisp obsidian & steel layout for ceramic coating bookings, mobile detailing, and car care chemicals.',
    'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E293B',
        secondary: '#0F172A',
        accent: '#0369A1',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'DM Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Ceramic + Mobile Bays',
      heroHeadline: 'Multi-stage paint correction, ceramic coating & detailing kits',
      heroSubheadline: 'Reserve bay appointments online or stock up on pH-neutral foam & microfiber care.',
      storyEyebrow: 'Paint Lab',
      storyTitle: 'Certified SiO2 protection backed by 5-year gloss logs',
      storyBody: 'Includes digital inspection checklists and transparent slot scheduling.',
      announcementText: 'Book interior + ceramic wash slots directly online',
      stats: [
        { value: '9H SiO2', label: 'Ceramic Protection' },
        { value: 'Mobile + Bay', label: 'Service Options' },
        { value: '2–3 hrs', label: 'Express Detail' },
        { value: '4.98 / 5', label: 'Vehicle Owners' },
      ],
      faqs: [
        { question: 'Do you service SUVs and fleet vans?', answer: 'Yes — select vehicle size variant on any service package.' },
      ],
      testimonials: [
        { quote: 'My 4-year-old paint looks deeper than showroom delivery day.', author: 'Ryan H.', role: 'Client' },
      ],
    }
  ),

  // 11. SERVICES, BOOKINGS & EVENTS
  buildTemplateSpec(
    'services-atelier-consultancy',
    'Northstar Advisory Studio',
    'services-bookings-events',
    'Agency & Consulting',
    'Executive editorial theme for creative agencies, consultants, and coaching firms selling productized sprints.',
    'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0F172A',
        secondary: '#1E293B',
        accent: '#4F46E5',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Instrument Serif', bodyFont: 'DM Sans' },
      radius: 'md',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Fixed-Scope Sprints',
      heroHeadline: 'Book senior product, brand & growth sprints without retainers',
      heroSubheadline: 'Reserve scheduled discovery calls, architecture audits, or full design systems with transparent pricing.',
      storyEyebrow: 'How We Work',
      storyTitle: 'Senior partners only — shipped in weekly milestones',
      storyBody: 'No multi-month discovery bloat. Pick a sprint package, book your kickoff slot, and receive deliverables directly.',
      announcementText: '2 Q2 sprint slots open this month — Instant calendar lock at checkout',
      stats: [
        { value: '120+', label: 'Launches Shipped' },
        { value: '5 Days', label: 'Sprint Turnaround' },
        { value: 'Fixed Price', label: 'Zero Retainer Creep' },
        { value: '4.95 / 5', label: 'Founder NPS' },
      ],
      faqs: [
        { question: 'What happens after booking a sprint?', answer: 'You receive an instant onboarding pack and confirmed kickoff video slot.' },
      ],
      testimonials: [
        { quote: 'Replaced a 3-month agency proposal with a single 5-day sprint that doubled checkout conversion.', author: 'Priya S.', role: 'CEO, FinTech' },
      ],
    }
  ),
  buildTemplateSpec(
    'services-events-craft',
    'Pavilion Events & Trades',
    'services-bookings-events',
    'Venues & Home Trades',
    'Warm architectural layout for event venues, AV rentals, coaching workshops, and home trade specialists.',
    'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#292524',
        secondary: '#44403C',
        accent: '#B45309',
        background: '#FAF9F6',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#78716C',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: 'Venues, Rentals & Services',
      heroHeadline: 'Daylight studio venues, equipment packages & certified pros',
      heroSubheadline: 'Reserve date slots or submit custom event quotes handled straight in our Seller Inbox.',
      storyEyebrow: 'Seamless Logistics',
      storyTitle: 'Clear timelines, itemized quotes & dedicated coordinators',
      storyBody: 'Whether hosting 20 founders or booking a home electrical upgrade, everything stays tracked in one thread.',
      announcementText: 'Custom multi-day quotes answered within 2 business hours',
      stats: [
        { value: '4,500 sq ft', label: 'Main Loft Venue' },
        { value: '2 hrs', label: 'Quote Turnaround' },
        { value: '100%', label: 'Insured Crew' },
        { value: '4.9 / 5', label: 'Event Host Rating' },
      ],
      faqs: [
        { question: 'Can I request a custom quote for multi-day rentals?', answer: 'Yes — submit the lead form below with your dates and headcount.' },
      ],
      testimonials: [
        { quote: 'Easiest venue and lighting package we have ever booked for a launch dinner.', author: 'Sonia W.', role: 'Events Lead' },
      ],
    }
  ),

  // 12. DIGITAL PRODUCTS & B2B
  buildTemplateSpec(
    'digital-pixelcraft-pro',
    'PixelCraft Digital Studio',
    'digital-products-b2b',
    'Digital Downloads + Sprints',
    'Crisp cobalt-and-ink developer/creator storefront for UI kits, courses, SaaS templates, and instant file unlocks.',
    'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0F172A',
        secondary: '#1E293B',
        accent: '#4F46E5',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Instant Download Unlock',
      heroHeadline: 'Production Figma & React UI kits plus 1-on-1 design sprints',
      heroSubheadline: 'Unlock versioned source files, commercial team licenses, and bookable founder consultations.',
      storyEyebrow: 'Built For Shipping',
      storyTitle: 'Zero bloat—token-driven components ready for production',
      storyBody: 'Every purchase unlocks instant encrypted downloads in your Orders library plus free minor version updates.',
      announcementText: 'Use code LAUNCH25 for 25% off digital UI kits & templates',
      stats: [
        { value: '420+', label: 'UI Components' },
        { value: 'Instant', label: 'Post-Order Unlock' },
        { value: 'MIT / Team', label: 'Commercial License' },
        { value: '4.96 / 5', label: 'Creator Rating' },
      ],
      faqs: [
        { question: 'How do I download files after checkout?', answer: 'Digital licenses unlock immediately on your Order Confirmation and Order History pages.' },
        { question: 'Can teams purchase multi-seat licenses?', answer: 'Yes! Volume seat pricing applies automatically or via our wholesale quote form.' },
      ],
      testimonials: [
        { quote: 'Saved our 4-person engineering team six weeks on our enterprise dashboard redesign.', author: 'Daniel L.', role: 'Staff Engineer' },
      ],
    }
  ),
  buildTemplateSpec(
    'digital-b2b-wholesale',
    'Meridian B2B Supply',
    'digital-products-b2b',
    'B2B Wholesale Tiers',
    'Structured industrial B2B storefront highlighting volume price tiers, MOQ tables, and direct quote requests.',
    'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1553413077-190dd305871c?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E293B',
        secondary: '#334155',
        accent: '#0369A1',
        background: '#F1F5F9',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#475569',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'DM Sans' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'Tiered Wholesale & Trade',
      heroHeadline: 'Transparent B2B bulk pricing with automated volume breaks',
      heroSubheadline: 'Order pallet-ready packaging, commercial supplies, or request custom contract quotes online.',
      storyEyebrow: 'Supply Chain Clarity',
      storyTitle: 'Real-time warehouse stock & guaranteed dispatch SLAs',
      storyBody: 'Built for procurement managers needing itemized quotes, net pricing clarity, and live chat support.',
      announcementText: 'Bulk breaks automatically apply at 10+, 50+, and 200+ unit quantities',
      stats: [
        { value: 'Up to 35%', label: 'Volume Tier Savings' },
        { value: '24 hrs', label: 'Commercial Dispatch' },
        { value: 'Direct', label: 'Trade Quote Desk' },
        { value: '99.4%', label: 'In-Full On-Time' },
      ],
      faqs: [
        { question: 'How do custom RFQ quotes work?', answer: 'Click Request Quote on any product or fill out the inquiry form below to negotiate custom unit rates.' },
      ],
      testimonials: [
        { quote: 'Having live tiered pricing plus direct chat with the supplier halved our reorder time.', author: 'Nora T.', role: 'Procurement Lead' },
      ],
    }
  ),

  // 13. OTHER / GENERAL BUSINESS
  buildTemplateSpec(
    'general-flagship-minimal',
    'Flagship Editorial',
    'other-general',
    'All-Purpose Flagship',
    'Clean, adaptable editorial architecture designed to showcase any multi-department catalog with timeless clarity.',
    'https://images.unsplash.com/photo-1472851294608-062f824d29cc?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#18181B',
        secondary: '#3F3F46',
        accent: '#0F766E',
        background: '#FAFAFA',
        surface: '#FFFFFF',
        text: '#09090B',
        muted: '#71717A',
      },
      typography: { displayFont: 'Fraunces', bodyFont: 'Plus Jakarta Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Curated Storefront',
      heroHeadline: 'Thoughtful essentials crafted for modern daily life',
      heroSubheadline: 'Shop physical goods, instant digital downloads, or bookable services with responsive Store AI help.',
      storyEyebrow: 'Brand Ethos',
      storyTitle: 'Direct quality without middleman markups',
      storyBody: 'Transparent inventory, fast shipping, and real human care right inside our storefront chat.',
      announcementText: 'Complimentary shipping available on qualifying orders',
      stats: [
        { value: '4.9 / 5', label: 'Verified Buyer Score' },
        { value: '1–2 Days', label: 'Fast Fulfillment' },
        { value: '14 Days', label: 'Easy Returns' },
        { value: '24/7', label: 'Store AI Concierge' },
      ],
      faqs: [
        { question: 'How do I track my order?', answer: 'Every order includes live fulfillment updates inside your Orders history.' },
      ],
      testimonials: [
        { quote: 'Clean storefront, accurate delivery timeline, and thoughtful packaging.', author: 'Morgan A.', role: 'Verified Customer' },
      ],
    }
  ),
  buildTemplateSpec(
    'general-artisan-bento',
    'Market Collective Bento',
    'other-general',
    'Multi-Department',
    'Modern bento-grid storefront tailored for specialty emporiums, gift shops, and curated department boutiques.',
    'https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1528698827591-e19ccd7bc23d?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1C1917',
        secondary: '#44403C',
        accent: '#B45309',
        background: '#F5F5F4',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#57534E',
      },
      typography: { displayFont: 'Space Grotesk', bodyFont: 'DM Sans' },
      radius: 'lg',
      spacing: 'comfortable',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'centered',
      heroBadge: 'Multi-Department Edit',
      heroHeadline: 'Curated finds across gifts, homeware & studio supplies',
      heroSubheadline: 'Discover small-maker favorites, bundle deals, and custom corporate gifting.',
      storyEyebrow: 'Collective Curation',
      storyTitle: 'Every shelf piece selected for durability and delight',
      storyBody: 'Need gift suggestions? Open Store AI with a budget and recipient profile for instant picks.',
      announcementText: 'Corporate & holiday gift boxes available via inquiry form below',
      stats: [
        { value: '80+', label: 'Independent Makers' },
        { value: 'Same-Week', label: 'Gift Wrapping' },
        { value: '4.9 / 5', label: 'Buyer Satisfaction' },
        { value: 'Direct', label: 'Human Support' },
      ],
      faqs: [
        { question: 'Can I include a gift note at checkout?', answer: 'Yes! Add your note at checkout or request custom gift boxes via Store Chat.' },
      ],
      testimonials: [
        { quote: 'My go-to store for thoughtful last-minute client gifts.', author: 'Elena R.', role: 'Founder' },
      ],
    }
  ),
  // ==========================================================================
  // TEMPLATE VARIETY (2026-12-09 18:57Z: "lack of variety in
  // the theme. The themes are very generic and static"). A third design language
  // per category — deliberately differentiated palette/typography/layout
  // combinations researched against Shopify Theme Store conventions (max two
  // complementary typefaces, image-led editorial heroes, restrained palette).
  // ==========================================================================

  // 1. FASHION & APPAREL — dark-luxe eveningwear
  buildTemplateSpec(
    'fashion-maison-noir',
    'Maison Noir',
    'fashion-apparel',
    'Dark Luxe',
    'After-dark eveningwear house: charcoal-on-ivory type, champagne-gold accents, and a full-bleed cinematic hero.',
    'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#141414',
        secondary: '#2A2A28',
        accent: '#C9A96A',
        background: '#131313',
        surface: '#1D1D1B',
        text: '#F5F1E8',
        muted: '#A39E93',
      },
      typography: { displayFont: 'Cormorant Garamond', bodyFont: 'Jost' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: 'Evening Collection No. 7',
      heroHeadline: 'Dressing for the hour after sunset',
      heroSubheadline: 'Bias-cut silk columns, weighty crepe suiting, and hand-set crystal hardware — made in numbered runs of forty.',
      storyEyebrow: 'Cut & Cloth',
      storyTitle: 'One atelier, forty pieces, no re-runs',
      storyBody: 'Each silhouette is draped on the stand, sewn in our own workroom, and finished with French seams. When a run sells out it enters the archive and is never repeated.',
      announcementText: 'Complimentary courier & garment bag on every order — private fittings bookable in Store Chat',
      stats: [
        { value: '40', label: 'Pieces Per Run' },
        { value: '100%', label: 'In-House Sewn' },
        { value: '72 hrs', label: 'Express Dispatch' },
        { value: '4.9 / 5', label: 'Fit Accuracy Score' },
      ],
      faqs: [
        { question: 'How do numbered runs work?', answer: 'Every style is cut in a single run of forty and serialized on the inner label. Sold-out pieces are archived, not restocked.' },
        { question: 'Can I book a private fitting?', answer: 'Yes — open Store Chat and request a slot. Virtual fittings run Tue-Sat with a stylist who has the exact garment in hand.' },
        { question: 'What is the care protocol for silk column dresses?', answer: 'Dry-clean only with a silk-certified cleaner. Each order ships with a care card and a padded garment bag.' },
      ],
      testimonials: [
        { quote: 'The crepe suiting is cut like a house ten times this size. Serialization is a lovely touch.', author: 'Ines V.', role: 'Stylist, Paris' },
        { quote: 'Booked a virtual fitting at 9pm; had exact measurements against the dress within minutes.', author: 'Amara O.', role: 'Verified Buyer' },
        { quote: 'The champagne hardware against charcoal is unlike anything on the high street.', author: 'Jules R.', role: 'Fashion Editor' },
      ],
      extraSection: {
        id: 'sec-noir-lookbook',
        type: 'image_gallery',
        variant: 'default',
        visible: true,
        props: {
          title: 'Lookbook — Evening No. 7',
          subtitle: 'Shot on film at the atelier after closing hours.',
          images: [
            'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1000&q=80',
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'scale', durationMs: 450 },
      },
    }
  ),

  // 2. BEAUTY & PERSONAL CARE — derm-science clinical
  buildTemplateSpec(
    'beauty-clinical-lab',
    'Clinical Skin Lab',
    'beauty-personal-care',
    'Derm-Science',
    'Evidence-led skincare storefront: cool ice-white surfaces, navy ink, clinical data cards, and formula-first copy.',
    'https://images.unsplash.com/photo-1556228453-efd6c1ff04f6?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0B2239',
        secondary: '#123455',
        accent: '#0E7C86',
        background: '#F7FAFC',
        surface: '#FFFFFF',
        text: '#0B2239',
        muted: '#5C7387',
      },
      typography: { displayFont: 'Archivo', bodyFont: 'Inter' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'split',
      heroBadge: 'Batch 2026-C · Third-Party Tested',
      heroHeadline: 'Formulas published, percentages printed',
      heroSubheadline: 'Every active listed at its true concentration with the assay report attached. No fragrance, no filler actives, no mystery blends.',
      storyEyebrow: 'Formulation Standard',
      storyTitle: 'In-house lab, published assays, pH-locked batches',
      storyBody: 'We manufacture in small batches with pH checks at fill, publish each batch assay as a PDF, and never reformulate a product without a dated changelog.',
      announcementText: 'Free pH-strip verification kit with every first order',
      stats: [
        { value: '100%', label: 'Batches Assayed' },
        { value: '0', label: 'Added Fragrance' },
        { value: '30 Days', label: 'Open-Jar Guarantee' },
        { value: 'pH 4.6-5.4', label: 'Skin-Compatible Range' },
      ],
      faqs: [
        { question: 'Where are the assay reports?', answer: 'Linked on every product page under Documents — the exact batch you receive, third-party tested for identity and purity.' },
        { question: 'Which order should I layer the actives?', answer: 'Thin-to-thick, lowest pH first: cleanser, acid or vitamin C (AM only), hydrating serum, moisturizer, SPF. Ask Store AI to build a routine from your concerns.' },
        { question: 'Is the line pregnancy-safe?', answer: 'All formulas avoid retinoids and high-strength salicylic acid. Check each product page flag, or ask Store AI to screen a routine for you.' },
      ],
      testimonials: [
        { quote: 'The only shop that publishes the actual percentage next to the actives. My dermatologist approved the routine Store AI built.', author: 'Dr. Lena F.', role: 'Board-Certified Dermatologist' },
        { quote: 'Batch documents arrived as PDFs with my batch number. Transparency done properly.', author: 'Priya S.', role: 'Verified Buyer' },
      ],
    }
  ),

  // 3. HOME & LIVING — artisan ceramics / warm craft
  buildTemplateSpec(
    'home-terra-kiln',
    'Terra & Kiln',
    'home-living',
    'Artisan Clay',
    'Warm ceramics studio: kiln-fired terracotta palette, serif display headlines, and maker-first provenance stories.',
    'https://images.unsplash.com/photo-1493106819501-8d3067cd1de3?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#3D2B24',
        secondary: '#5A4034',
        accent: '#A95735',
        background: '#FAF6F0',
        surface: '#FFFFFF',
        text: '#3D2B24',
        muted: '#796C64',
      },
      typography: { displayFont: 'DM Serif Display', bodyFont: 'Karla' },
      radius: 'lg',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'split',
      heroBadge: 'Wood-Fired · Small Batches',
      heroHeadline: 'Table objects with a maker at every step',
      heroSubheadline: 'Wheel-thrown stoneware glazed in twelve seasonal colors, fired over two days, and signed under the foot ring.',
      storyEyebrow: 'From the Kiln',
      storyTitle: 'Twelve glazes, two firings, one pair of hands',
      storyBody: 'Our clay is dug and wedged on site, thrown on a kick wheel, and fired in a wood kiln to cone 10. Slight tonal shifts between firings are the record of each burn.',
      announcementText: 'Seconds sale — first Saturday monthly · kiln-line variations at 30-40% off',
      stats: [
        { value: 'Cone 10', label: 'Wood-Fired Body' },
        { value: '2 Days', label: 'Per Firing Cycle' },
        { value: 'Signed', label: 'Under Foot Ring' },
        { value: 'Lead-Free', label: 'All Food Glazes' },
      ],
      faqs: [
        { question: 'Are the pieces dishwasher and microwave safe?', answer: 'Yes for all standard glazes — they are vitrified to under 2% absorption. Metallic-luster pieces are hand-wash only.' },
        { question: 'Why do glaze tones vary between pieces?', answer: 'Wood firing deposits ash unevenly; that variation is the fingerprint of each burn and the reason seconds sales exist.' },
        { question: 'Do you fire custom commissions?', answer: 'Commissions open each quarter via Store Chat. Expect eight to ten weeks from deposit to kiln.' },
      ],
      testimonials: [
        { quote: 'The dinnerware arrived triple-boxed with kiln notes for my batch. Food tastes better on real craft.', author: 'Hana M.', role: 'Restaurant Owner' },
        { quote: 'Asked Store AI which glaze hides coffee stains — the test tiles answered it instantly.', author: 'Theo B.', role: 'Verified Buyer' },
      ],
      extraSection: {
        id: 'sec-kiln-gallery',
        type: 'image_gallery',
        variant: 'default',
        visible: true,
        props: {
          title: 'Inside the December Firing',
          subtitle: 'Stoking, salt slides, and the unbricking.',
          images: [
            'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1493106819501-8d3067cd1de3?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=1000&q=80',
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
      },
    }
  ),

  // 4. FOOD & DRINK — night-market energy
  buildTemplateSpec(
    'food-night-market',
    'Night Market Provisions',
    'food-drink',
    'After-Dark Pantry',
    'Late-night pantry energy: charcoal-and-amber palette, condensed display type, live drop windows for batch foods.',
    'https://images.unsplash.com/photo-1555126634-323283e090fa?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#101418',
        secondary: '#1F262D',
        accent: '#E8A33D',
        background: '#101418',
        surface: '#1A2026',
        text: '#F2EDE4',
        muted: '#9AA5AE',
      },
      typography: { displayFont: 'Oswald', bodyFont: 'Work Sans' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'split',
      heroVariant: 'overlay',
      heroBadge: 'Friday Batch Window Open',
      heroHeadline: 'Small-batch heat, smoke & shelf-stable crunch',
      heroSubheadline: 'Chili crisps, smoked salts, and Friday-only broths — cooked Thursday night, jarred Friday morning, gone by Sunday.',
      storyEyebrow: 'Batch Ledger',
      storyTitle: 'Every jar dated, every batch counted',
      storyBody: 'We cook to a public ledger: each product page shows the batch date, jar count, and heat rating. When a batch sells through, the next date goes up.',
      announcementText: 'Batch 118 live — 240 chili-crisp jars · smoked-salt restock lands Friday 9am',
      stats: [
        { value: '240 Jars', label: 'Batch 118 Count' },
        { value: 'Thu Night', label: 'Cook Session' },
        { value: 'Heat 3/5', label: 'House Chili Crisp' },
        { value: '48 hrs', label: 'Chilled Dispatch' },
      ],
      faqs: [
        { question: 'How spicy is the house chili crisp?', answer: 'Rated 3/5: crunchy aromatics first, building warmth, no extract burn. Batch ledger lists every pepper and its Scoville band.' },
        { question: 'Do broths ship outside the city?', answer: 'Chilled courier reaches 200km overnight; dry goods (crisps, salts, spice blends) ship nationwide in 48 hours.' },
        { question: 'When do sell-out batches return?', answer: 'Batch dates are posted on the countdown board below — subscribe to the batch ledger and you get the drop window first.' },
      ],
      testimonials: [
        { quote: 'The batch ledger is genius — I set an alarm for Friday 9am and still lost three jars to the queue.', author: 'Marcus D.', role: 'Regular since Batch 40' },
        { quote: 'Best chili crisp texture I have had, and I collect them. Crunch holds for weeks.', author: 'Fen W.', role: 'Food Writer' },
      ],
      extraSection: {
        id: 'sec-batch-countdown',
        type: 'countdown_promo',
        variant: 'banner',
        visible: true,
        props: {
          badge: 'Batch Window',
          title: 'Batch 118 closes Sunday midnight',
          subtitle: 'Chili crisp, smoked shallot salt, and Friday broth — jar counts live on every product page.',
          code: 'BATCH118',
          endsAtText: 'Next window: Friday 09:00',
          ctaLabel: 'Shop Batch 118',
          ctaHref: '#featured-products',
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'zoom', hoverEffect: 'none', durationMs: 450 },
      },
    }
  ),

  // 5. ELECTRONICS & TECH — engineering-grade mono
  buildTemplateSpec(
    'tech-plex-systems',
    'Plex Systems Hardware',
    'electronics-tech',
    'Engineering Mono',
    'Spec-sheet honesty for hardware builders: mono-labeled sections, engineering blue, and tolerances printed where other stores hide them.',
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#16181D',
        secondary: '#262A33',
        accent: '#2952E3',
        background: '#F6F7F9',
        surface: '#FFFFFF',
        text: '#16181D',
        muted: '#667085',
      },
      typography: { displayFont: 'IBM Plex Mono', bodyFont: 'IBM Plex Sans' },
      radius: 'none',
      spacing: 'compact',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'minimal',
      heroBadge: 'Rev C Firmware · In Stock',
      heroHeadline: 'Hardware documented to the last screw',
      heroSubheadline: 'Full schematics, torque specs, and teardown guides ship with every kit. Rev history is public; nothing is obfuscated.',
      storyEyebrow: 'Engineering Standard',
      storyTitle: 'Schematics in the box, not behind a login',
      storyBody: 'Every product page carries its datasheet, PCB revision history, and repair index. Our forum answers carry engineer signatures, not marketing aliases.',
      announcementText: 'Rev C boards now shipping — free calibration jig with orders this week',
      stats: [
        { value: 'Rev C', label: 'Current PCB' },
        { value: '±0.5dB', label: 'Driver Matching' },
        { value: '10 Yr', label: 'Parts Availability Pledge' },
        { value: '48 hrs', label: 'RMA Turnaround' },
      ],
      faqs: [
        { question: 'Where do I find the torque specs for the enclosure screws?', answer: 'Section 4 of the datasheet linked on each product page — M3 standoffs to 0.45 N·m, M4 to 0.8 N·m. Over-torque cracks the boss, not the thread.' },
        { question: 'Can I get schematics for the Rev A board?', answer: 'Yes — every revision since Rev A stays published in the archive with a change list. Nothing is withdrawn when a new rev ships.' },
        { question: 'What does the 10-year parts pledge cover?', answer: 'Any component we sell stays orderable or gets a documented replacement path for ten years from the rev date. Store AI tracks your serial.' },
      ],
      testimonials: [
        { quote: 'First vendor whose teardown guide saved me a support ticket. The RMA took two days, exactly as stated.', author: 'R. Okafor', role: 'Embedded Engineer' },
        { quote: 'Spec tables match the measured units. That alone puts this shop ahead of the marketplace giants.', author: 'Lab Notes', role: 'Acquisition Team Lead' },
      ],
    }
  ),

  // 6. HEALTH & FITNESS — alpine endurance
  buildTemplateSpec(
    'health-alpine-endurance',
    'Alpine Endurance Supply',
    'health-fitness',
    'Trail-Tested',
    'Mountain-training hardware: pine-and-sand palette, condensed headings, and elevation-tested gear talk with real field data.',
    'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1E2A24',
        secondary: '#2E3B33',
        accent: '#2E6B4F',
        background: '#F4F3EE',
        surface: '#FFFFFF',
        text: '#1E2A24',
        muted: '#616B64',
      },
      typography: { displayFont: 'Barlow Condensed', bodyFont: 'Barlow' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'split',
      heroVariant: 'overlay',
      heroBadge: 'Winter Field Tests Posted',
      heroHeadline: 'Gear weighed, soaked and scored on real ridgelines',
      heroSubheadline: 'Every item carries our field score: grams on the scale, hours in the rain, and the pass it failed or cleared.',
      storyEyebrow: 'Testing Protocol',
      storyTitle: '200 hours on the ridge before it lists',
      storyBody: 'Testers log gear against a fixed protocol — rain hours, pack weight, abrasion loops — and the raw logs ship with the product. Failures become field notes, not returns.',
      announcementText: 'Free gaiter clip this week · winter field-test logs now on every product page',
      stats: [
        { value: '200 hrs', label: 'Ridge Testing' },
        { value: '±2 g', label: 'Weighed on Calibration' },
        { value: '6 Passes', label: 'Rain Loop Standard' },
        { value: 'Open', label: 'Raw Test Logs' },
      ],
      faqs: [
        { question: 'What does the field score mean?', answer: 'A 0-10 composite from the test log: wet traction, abrasion, packability, and recovery. The raw log PDF sits under Documents on each product.' },
        { question: 'How do I pick between the trail and alpine line?', answer: 'Trail = sub-3-hour efforts and mixed paths; Alpine = multi-hour exposure and fixed rope sections. Store AI will build a kit from your route and pack weight.' },
        { question: 'Is warranty honored after crashes or falls?', answer: 'Manufacturing defects always; impact damage is repaired at cost with a written failure report so you know exactly what broke.' },
      ],
      testimonials: [
        { quote: 'The rain-log PDF convinced me. Six passes in Scottish weather and the shell held exactly as scored.', author: 'Erin T.', role: 'ULR Backpacker' },
        { quote: 'Store AI built a 7.2kg winter kit from my route. Weighed it at home: 7.4kg. Close enough for me.', author: 'Kaspars L.', role: 'Verified Buyer' },
      ],
      extraSection: {
        id: 'sec-ridge-gallery',
        type: 'image_gallery',
        variant: 'default',
        visible: true,
        props: {
          title: 'Winter Test Log — Cairngorm Plateau',
          subtitle: 'Wind, rime, and the 6-pass rain loop.',
          images: [
            'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1000&q=80',
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
      },
    }
  ),

  // 6b. HEALTH & FITNESS — kinetic_mosaic slot 3 (film-led)
  buildTemplateSpec(
    'health-pulse-filmhouse',
    'Pulse Filmhouse',
    'health-fitness',
    'Training Films First',
    'Film-first training shop — session footage and athlete clips up front, honest load specs and quick-add gear right below.',
    'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1C1420',
        secondary: '#2E2433',
        accent: '#BE123C',
        background: '#FAF7F5',
        surface: '#FFFFFF',
        text: '#1C1420',
        muted: '#6E6470',
      },
      typography: { displayFont: 'Archivo', bodyFont: 'Work Sans' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'centered',
      heroBadge: 'Sessions on Film',
      heroHeadline: 'Watch the session, then wear the kit',
      heroSubheadline: 'Training gear proven in filmed sessions — programming notes, honest load specs and quick-add on everything in the film room.',
      storyEyebrow: 'The Film Room',
      storyTitle: 'Filmed sessions, not staged poses',
      storyBody: 'Every kit we stock appears in a real training film first — loaded, worn and washed through a full block before it earns a product page. The session notes ship with the gear.',
      announcementText: 'New session films drop with each training block — gear links live on every product page',
      stats: [
        { value: '90+', label: 'Session Films Published' },
        { value: '6 Weeks', label: 'Wash-Wear Test Per Kit' },
        { value: '4.8 / 5', label: 'Coach Response Score' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Is the gear in the films the same as what ships?', answer: 'Yes — films are shot in the same production runs we sell. If a colorway or spec changes, the film notes it and the product page carries the current run.' },
        { question: 'Do I need the filmed program to use the gear?', answer: 'No — the films show how we test and use each piece, not a required plan. Product pages list the load and wear specs so you can drop the kit into your own programming.' },
        { question: 'How do I request a film for my sport?', answer: 'Send the sport and the movement in Store Chat. The filming schedule is public on the reel — popular requests get slotted first.' },
      ],
      testimonials: [
        { quote: 'Six weeks of film before I bought the belt — the wear test matched exactly what arrived.', author: 'Maya T.', role: 'Powerlifting Coach' },
        { quote: 'The session notes under each film are better than most paid programs. The kit is honest too.', author: 'Jonas B.', role: 'Verified Buyer' },
        { quote: 'Saw the rope tested at my bodyweight on camera. First shop that shows the failure mode instead of hiding it.', author: 'Alice R.', role: 'CrossFit L2 Trainer' },
      ],
      layoutId: 'kinetic_mosaic',
    }
  ),
  // 7. BABY & KIDS — soft pastel editorial
  buildTemplateSpec(
    'kids-paper-play',
    'Paper Play Society',
    'baby-kids-toys',
    'Soft Pastel',
    'Gentle pastel stationery-and-play shop: coral-on-cream palette, rounded surfaces, and age-stage guidance on every product.',
    'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#4A3B32',
        secondary: '#6B584B',
        accent: '#C33820',
        background: '#FFF8F1',
        surface: '#FFFFFF',
        text: '#4A3B32',
        muted: '#7E6C60',
      },
      typography: { displayFont: 'Quicksand', bodyFont: 'Nunito' },
      radius: 'full',
      spacing: 'comfortable',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'centered',
      heroBadge: 'Stage-Matched · Parent Tested',
      heroHeadline: 'Play that matches the stage, not just the age',
      heroSubheadline: 'Every toy carries a stage guide from our play testers — what it builds, when it clicks, and what comes next.',
      storyEyebrow: 'Play Testing',
      storyTitle: 'Forty families test every item for a month',
      storyBody: 'Nothing lists before forty families have run it through a month of real evenings. Their notes become the stage guide you read before buying.',
      announcementText: 'Free stage-guide booklet with every order · gift wrapping on request',
      stats: [
        { value: '40', label: 'Play-Test Families' },
        { value: '4 Weeks', label: 'Per Test Cycle' },
        { value: 'FSC', label: 'Certified Wood Only' },
        { value: '0-6 yrs', label: 'Stage-Matched Range' },
      ],
      faqs: [
        { question: 'What does a stage guide tell me?', answer: 'Three lines: what the toy builds (grip, balance, language), when most children click with it, and the natural next step. Written by the test families, not the brand.' },
        { question: 'Are all materials safe for mouthing toddlers?', answer: 'Stage 1 items are mouth-safe: water-based paints, FSC beech, no small detachables. Each listing shows the EN71 test class.' },
        { question: 'Can I ask for a gift suggestion?', answer: 'Store AI takes age, interests, and budget, then returns three stage-matched picks with the tester notes attached.' },
      ],
      testimonials: [
        { quote: 'The stage guide said "clicks around 22 months" — it clicked at 21. These people know play.', author: 'Marta J.', role: 'Parent of Two' },
        { quote: 'Gift wrapping was beautiful and the booklet made the present feel chosen, not fetched.', author: 'Sofia N.', role: 'Gift Buyer' },
      ],
    }
  ),

  // 8. PETS — outdoorsy adventure gear
  buildTemplateSpec(
    'pets-field-fetch',
    'Field & Fetch Co.',
    'pets',
    'Adventure Gear',
    'Trail-grade pet equipment: navy-and-ember palette, field-tested load ratings, and pack-fit guidance built for long days out.',
    'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1587300003388-59208cc962cb?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#22303F',
        secondary: '#35475A',
        accent: '#AB5328',
        background: '#F7F5F1',
        surface: '#FFFFFF',
        text: '#22303F',
        muted: '#66717B',
      },
      typography: { displayFont: 'Outfit', bodyFont: 'Source Sans 3' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'Load-Rated · Trail Tested',
      heroHeadline: 'Kit for dogs that go the distance',
      heroSubheadline: 'Harnesses rated by working load, leads with certified tensile limits, and pack fits measured on real trail days.',
      storyEyebrow: 'Field Data',
      storyTitle: 'Load ratings you can check with your own scale',
      storyBody: 'We publish tensile tests per lead batch and harness break-load margins from an independent lab. Fit templates print at home from the product page.',
      announcementText: 'Free harness fit check via Store Chat — send two photos, get sizing in minutes',
      stats: [
        { value: '450 kg', label: 'Certified Lead Tensile' },
        { value: '3:1', label: 'Harness Break Margin' },
        { value: '10 min', label: 'Average Fit Check' },
        { value: 'Independent', label: 'Lab-Verified Loads' },
      ],
      faqs: [
        { question: 'How do I measure for the trail harness?', answer: 'Print the at-home template from the product page (100% scale, check the calibration square), measure chest and girth, then confirm via Store Chat with two photos.' },
        { question: 'What does the tensile rating actually cover?', answer: 'Straight-pull failure of the batch sample at an independent lab. Working loads stay well under it — the 3:1 margin explains the math.' },
        { question: 'Do pack saddles fit deep-chested breeds?', answer: 'The V2 pack lists chest-depth ranges and comes with two spacer sets. Send measurements to Store AI before ordering if you are between sizes.' },
      ],
      testimonials: [
        { quote: 'Measured, printed, fitted — first harness that never rubbed on a 20km day. The margin chart sold me.', author: 'Alex K.', role: 'Trail Runner + Husky' },
        { quote: 'Sent two photos at 8am, had sizing and a lead recommendation before my coffee went cold.', author: 'Dana P.', role: 'Verified Buyer' },
      ],
    }
  ),

  // 9. ART, CRAFTS & MEDIA — gallery white cube
  buildTemplateSpec(
    'art-gesso-studio',
    'Gesso & Frame',
    'art-crafts-media',
    'White Cube',
    'Gallery-grade print and original works shop: generous white space, oxide-red accents, and edition sheets published like catalogues.',
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#101010',
        secondary: '#2B2B2B',
        accent: '#9A3B26',
        background: '#FDFDFB',
        surface: '#FFFFFF',
        text: '#101010',
        muted: '#73726D',
      },
      typography: { displayFont: 'Libre Baskerville', bodyFont: 'Jost' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'minimal',
      heroBadge: 'Edition Sheet Published',
      heroHeadline: 'Prints documented like the gallery hangs them',
      heroSubheadline: 'Paper stock, ink set, edition size, and signing details listed per piece. Certificates travel with every framed order.',
      storyEyebrow: 'Catalogue Standard',
      storyTitle: 'An edition sheet for every plate',
      storyBody: 'Each work lists its plate count, printer, paper mill, and ink batch. Framing uses conservation glass and acid-free mounts as standard, quoted openly.',
      announcementText: 'Winter catalogue live · conservation framing included on all framed orders',
      stats: [
        { value: 'Archival', label: 'Every Paper Stock' },
        { value: 'Conservation', label: 'Glass on Frames' },
        { value: 'Signed', label: 'Numbered Editions' },
        { value: '2 Weeks', label: 'Framing Turnaround' },
      ],
      faqs: [
        { question: 'What is included in the edition sheet?', answer: 'Edition size, plate count, printer, paper mill and weight, ink set, and signing format — the same fields a gallery catalogue carries.' },
        { question: 'Can I order unframed?', answer: 'Yes — unframed prints ship flat in archival interleaving. Choose framed at checkout for conservation glass and acid-free mounts.' },
        { question: 'Do originals differ from editions?', answer: 'Originals carry a one-page provenance note and photograph of the work on the easel. Editions carry the standard sheet.' },
      ],
      testimonials: [
        { quote: 'The edition sheet answered questions I usually have to email three times about. Framing arrived museum-clean.', author: 'Rita C.', role: 'Collector' },
        { quote: 'Paper weight and mill listed per print — I matched it to my own framing stock exactly.', author: 'Owen D.', role: 'Framer' },
      ],
      extraSection: {
        id: 'sec-gesso-gallery',
        type: 'image_gallery',
        variant: 'default',
        visible: true,
        props: {
          title: 'Winter Catalogue — Selected Plates',
          subtitle: 'Edition sheets linked under each work.',
          images: [
            'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1000&q=80',
            'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1000&q=80',
          ],
        },
        style: { paddingY: 'lg', align: 'left' },
        animation: { entrance: 'stagger', hoverEffect: 'none', durationMs: 450 },
      },
    }
  ),

  // 10. AUTOMOTIVE & TRANSPORT — motorsport heritage
  buildTemplateSpec(
    'auto-heritage-motorworks',
    'Heritage Motorworks',
    'automotive-transport',
    'Motorsport Heritage',
    'Heritage motorsport supply: racing-green-and-brass palette, condensed type, and dyno sheets attached to every performance part.',
    'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#101511',
        secondary: '#1C2620',
        accent: '#B7A15C',
        background: '#101511',
        surface: '#18211B',
        text: '#EFE9DA',
        muted: '#9AA69D',
      },
      typography: { displayFont: 'Saira Condensed', bodyFont: 'Inter' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'overlay',
      heroBadge: 'Dyno-Verified · Batch Stamped',
      heroHeadline: 'Parts with dyno sheets, not marketing claims',
      heroSubheadline: 'Intake, exhaust, and suspension components dyno-verified per production batch, with the sheet stamped into the listing.',
      storyEyebrow: 'Workshop Standard',
      storyTitle: 'Batch dynos, torque wrenches, honest curves',
      storyBody: 'Every batch runs on our in-house dyno before it lists. The sheet — not a highlight reel — ships with the part: peak figures, ambient conditions, and the dips.',
      announcementText: 'Winter build window open · free torque-spec card with every order',
      stats: [
        { value: '100%', label: 'Batches Dyno-Run' },
        { value: 'Sheet', label: 'Ships In-Box' },
        { value: '24 hrs', label: 'Fitment Answer Time' },
        { value: 'Torque', label: 'Spec Card Included' },
      ],
      faqs: [
        { question: 'Is the dyno sheet for my exact batch?', answer: 'Yes — each listing links its production batch sheet with ambient temps and correction factor. The stamped batch number on your part matches.' },
        { question: 'Will the exhaust clear my vehicle year and trim?', answer: 'The fitment table covers year, trim, and axle-back vs full systems. Store AI answers edge cases from the table within minutes.' },
        { question: 'Do you supply torque specs for installation?', answer: 'Every order includes the spec card for its hardware — sequence, torque values, and thread-lock notes where the workshop manual omits them.' },
      ],
      testimonials: [
        { quote: 'The dyno sheet included the dips, not just the peak. That is how you earn trust with gearheads.', author: 'V. Castellanos', role: 'Build Garage Owner' },
        { quote: 'Fitment AI got my oddball trim right first try. Hardware torqued to the card, zero leaks.', author: 'P. Nakata', role: 'Verified Buyer' },
      ],
      extraSection: {
        id: 'sec-dyno-countdown',
        type: 'countdown_promo',
        variant: 'banner',
        visible: true,
        props: {
          badge: 'Build Window',
          title: 'Winter dyno-slot bookings close Sunday',
          subtitle: 'Custom batches book dyno time in two-week windows — the current slot closes at midnight.',
          code: 'DYNO15',
          endsAtText: 'Next window opens Monday 08:00',
          ctaLabel: 'Reserve a Slot',
          ctaHref: '#contact',
        },
        style: { paddingY: 'md', align: 'center' },
        animation: { entrance: 'zoom', hoverEffect: 'none', durationMs: 450 },
      },
    }
  ),

  // 10b. AUTOMOTIVE & TRANSPORT — kinetic_mosaic slot 3 (film-led)
  buildTemplateSpec(
    'auto-redline-cinema',
    'Redline Film Garage',
    'automotive-transport',
    'Build Films + Parts',
    'Garage-led parts shop — build films and road-test footage up front, torque-spec numbers and quick-add parts right below.',
    'https://images.unsplash.com/photo-1489824904134-891ab64532f1?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#191410',
        secondary: '#2B241D',
        accent: '#9A3412',
        background: '#FAF9F7',
        surface: '#FFFFFF',
        text: '#191410',
        muted: '#6B6258',
      },
      typography: { displayFont: 'Anton', bodyFont: 'Inter' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'minimal',
      heroBadge: 'Builds on Film',
      heroHeadline: 'Every part proven on camera',
      heroSubheadline: 'OEM and performance parts installed in filmed builds first — torque specs in the listing, quick-add on the shelf, owner answers in Store Chat.',
      storyEyebrow: 'Inside the Bay',
      storyTitle: 'If it breaks on film, it never lists',
      storyBody: 'Parts go on a project car before they go on the shelf. The build film shows the install, the torque wrench and the road test — the listing ships the same part number that survived it.',
      announcementText: 'New build films post as the projects progress — part numbers stay linked on every product page',
      stats: [
        { value: '60+', label: 'Build Films Documented' },
        { value: '100%', label: 'Fitment Checked On-Car' },
        { value: '4.9 / 5', label: 'Owner Response Score' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Will the film for my chassis be on the product page?', answer: 'Films are tagged by platform — check the reel for your chassis. If the exact fitment is not filmed yet, the listing says so plainly and the fitment table carries the verified applications.' },
        { question: 'Are torque specs in the films the ones to use?', answer: 'Yes — the filmed values come from the service manual for that platform, and the listing repeats them in writing. When a spec is updated in a service bulletin, both film notes and listing change.' },
        { question: 'Can I send my build in for a film?', answer: 'Customer builds are part of the schedule — message the owner in Store Chat with the platform and parts list. Selected builds get a documented install film with credit.' },
      ],
      testimonials: [
        { quote: 'The install film caught the bracket revision the marketplace listings still sell. Saved me a return.', author: 'Sam D.', role: 'RB Swapped 350Z' },
        { quote: 'Torque values in the film matched my manual to the decimal. That never happens with parts stores.', author: 'Elena V.', role: 'Independent Mechanic' },
        { quote: 'My wagon build got its own film with the part list on screen. Owner-run shops like this are rare.', author: 'Theo M.', role: 'Verified Buyer' },
      ],
      layoutId: 'kinetic_mosaic',
    }
  ),
  // 11. SERVICES, BOOKINGS & EVENTS — boutique event studio
  buildTemplateSpec(
    'services-fern-flame',
    'Fern & Flame Events',
    'services-bookings-events',
    'Boutique Studio',
    'Boutique event studio for weddings and private dinners: bronze-on-blush palette, Marcellus display type, and transparent booking calendars.',
    'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#33241F',
        secondary: '#54382C',
        accent: '#7A5C43',
        background: '#FBF7F4',
        surface: '#FFFFFF',
        text: '#33241F',
        muted: '#7B6D64',
      },
      typography: { displayFont: 'Marcellus', bodyFont: 'Mulish' },
      radius: 'full',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: '2027 Season · Six Weekends Remain',
      heroHeadline: 'Events composed like rooms, not packages',
      heroSubheadline: 'We design weddings, private dinners, and brand evenings with a published calendar, fixed hold periods, and no surprise line items.',
      storyEyebrow: 'Studio Practice',
      storyTitle: 'One coordinator, six weekends, open calendar',
      storyBody: 'The studio caps itself at one event per weekend so the coordinator who takes your call is the coordinator on your day. The calendar below is live — holds expire automatically.',
      announcementText: '2027 season holds open · site visits every Thursday · quotes itemized to the napkin',
      stats: [
        { value: '1', label: 'Event Per Weekend' },
        { value: 'Live', label: 'Booking Calendar' },
        { value: 'Itemized', label: 'Every Quote Line' },
        { value: '72 hrs', label: 'Hold Expiry Window' },
      ],
      faqs: [
        { question: 'How do holds and the calendar work?', answer: 'Pick a weekend, we place a 72-hour hold visible on the calendar. Confirm with the deposit before it expires; nothing is double-booked, ever.' },
        { question: 'What does an itemized quote look like?', answer: 'Labor, florals, rentals, and travel each as their own line with quantities. The napkin count is real — we show it so you can cut scope without renegotiating.' },
        { question: 'Can we tour the florals before booking?', answer: 'Thursday site visits include the mood-board build for your venue. Store Chat books the slot with the coordinator who would run your date.' },
      ],
      testimonials: [
        { quote: 'The live calendar removed the worst part of wedding planning. Every quote line matched the invoice to the cent.', author: 'Nadia & Tom', role: 'Married June 2026' },
        { quote: 'Our dinner for twelve ran like clockwork because the same person planned it and ran it.', author: 'E. Laurent', role: 'Private Client' },
      ],
    }
  ),

  // 12. DIGITAL PRODUCTS & B2B — enterprise systems studio
  buildTemplateSpec(
    'digital-forge-systems',
    'Forge Systems Studio',
    'digital-products-b2b',
    'Enterprise Systems',
    'B2B digital products studio: deep green-on-slate palette, Sora headings, licensing and changelogs written for procurement teams.',
    'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#131720',
        secondary: '#253040',
        accent: '#1F6F5C',
        background: '#F5F6F8',
        surface: '#FFFFFF',
        text: '#131720',
        muted: '#5D6875',
      },
      typography: { displayFont: 'Sora', bodyFont: 'IBM Plex Sans' },
      radius: 'md',
      spacing: 'compact',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'split',
      heroVariant: 'split',
      heroBadge: 'SOC2-Ready · Versioned Releases',
      heroHeadline: 'Design systems your procurement team can sign',
      heroSubheadline: 'Versioned token packs, per-seat licensing terms, and dated changelogs. DPA and security docs live one click from every product.',
      storyEyebrow: 'Release Discipline',
      storyTitle: 'Semantic versioning from the first commit',
      storyBody: 'Token packs and UI kits ship under semver with migration notes per release. License keys are generated at checkout, and procurement paperwork is attached, not emailed on request.',
      announcementText: 'v2.4 token pack released — breaking-change notes under Changelog · DPA templates attached per product',
      stats: [
        { value: 'Semver', label: 'All Releases' },
        { value: 'DPA', label: 'Attached Per Product' },
        { value: '5 Seats', label: 'Base License Tier' },
        { value: 'Dated', label: 'Public Changelog' },
      ],
      faqs: [
        { question: 'How does seat licensing work?', answer: 'Base tier covers five seats at one company. Additional seats or subsidiaries use the extended tier on the same terms — the table is on the product page, not in a sales call.' },
        { question: 'Do token packs include migration notes?', answer: 'Every minor release carries a migration doc; breaking majors ship a codemod where feasible. Changelog entries are dated and permanent.' },
        { question: 'Can procurement get the DPA before purchase?', answer: 'Yes — DPA, security overview, and subprocessor list are attached on each product page for review before checkout.' },
      ],
      testimonials: [
        { quote: 'Our legal team signed off in one loop because the DPA was already attached. First vendor that did not need a chasing email.', author: 'H. Björk', role: 'Head of Design Ops' },
        { quote: 'Semver with real migration notes — we updated two products across three repos in an afternoon.', author: 'D. Mwangi', role: 'Staff Engineer' },
      ],
    }
  ),

  // 13. OTHER / GENERAL — timeless general goods
  buildTemplateSpec(
    'general-emporium-standard',
    'The Standard Emporium',
    'other-general',
    'Timeless Goods',
    'A modern general store: kraft-paper palette, Zilla Slab headings, and shelf-clearing bundles with printed restock dates.',
    'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#232323',
        secondary: '#3B3B3B',
        accent: '#815B31',
        background: '#FAF8F3',
        surface: '#FFFFFF',
        text: '#232323',
        muted: '#6F6B66',
      },
      typography: { displayFont: 'Zilla Slab', bodyFont: 'Public Sans' },
      radius: 'sm',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'split',
      heroBadge: 'Shelf Notes · Restocks Posted',
      heroHeadline: 'The neighborhood shelf, restocked on schedule',
      heroSubheadline: 'Housewares, paper goods, and everyday carry with printed restock dates and shelf-clear bundle pricing.',
      storyEyebrow: 'Shelf Practice',
      storyTitle: 'Restock dates printed, not promised',
      storyBody: 'Each shelf card shows the last restock date and the next scheduled one. Bundles price below the sum of parts because the shelf turns, not because margins hide.',
      announcementText: 'Bundle week — stationery + carry sets at shelf price minus 15% until Sunday',
      stats: [
        { value: 'Printed', label: 'Next Restock Date' },
        { value: '15%', label: 'Bundle Week Savings' },
        { value: '48 hrs', label: 'Parcel Dispatch' },
        { value: 'Local', label: 'Same-Day Couriers' },
      ],
      faqs: [
        { question: 'Where do I find the restock date for a sold-out item?', answer: 'The shelf card on each product shows the last and next scheduled restock. Subscribe on the page and you get one email when it lands — no marketing.' },
        { question: 'How are bundles priced?', answer: 'Bundle price is the shelf sum minus 15% during bundle week, and the component prices stay printed so the discount is verifiable.' },
        { question: 'Do you do same-day in the city?', answer: 'Local couriers collect at 2pm daily for orders before noon. Store Chat confirms the cut-off for your postcode.' },
      ],
      testimonials: [
        { quote: 'The printed restock dates actually hold. I planned a studio setup around two of them and both landed on time.', author: 'Gemma L.', role: 'Studio Manager' },
        { quote: 'Bundle pricing shows its math — rare and refreshing for a general store.', author: 'O. Adeyemi', role: 'Verified Buyer' },
      ],
    }
  ),

  /* ========================================================================
   * OWNER DIRECTIVE 2026-12-27 02:58 (+08) — TEMPLATE EXPANSION WAVE.
   * Nine new templates (slots 3 in their categories) across the three new
   * layout families. Every design signature (accent|displayFont|heroVariant)
   * is distinct within its category, every image URL reuses one already
   * shipping in this file, and all copy is replaceable template content of
   * the same honest classes the original 39 use.
   * ======================================================================== */

  // 40. HOME & LIVING — minimal_mono slot 3
  buildTemplateSpec(
    'home-linea-still',
    'Still & Line',
    'home-living',
    'Gallery Minimal',
    'Whitespace-led monochrome studio for ceramics, oak storage and linen — one shortlist grid, one story, no noise.',
    'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#18181B',
        secondary: '#3F3F46',
        accent: '#27272A',
        background: '#FFFFFF',
        surface: '#FAFAFA',
        text: '#18181B',
        muted: '#71717A',
      },
      typography: { displayFont: 'Manrope', bodyFont: 'Work Sans' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'centered',
      heroBadge: 'Objects With Quiet Purpose',
      heroHeadline: 'Fewer things, chosen slowly',
      heroSubheadline: 'Functional ceramics, solid-oak storage and washed linen — edited down to the pieces a calm home actually needs.',
      storyEyebrow: 'The Studio Shelf',
      storyTitle: 'Drawn on graph paper, finished by hand',
      storyBody: 'Every piece starts as a measured drawing and leaves the studio only after the daily-use test: washed, stacked, carried, refilled. No seasonal churn, no filler objects.',
      announcementText: 'New studio pieces land the first Tuesday of every month — restock notes are printed on each product page',
      stats: [
        { value: '12', label: 'Objects in the Current Line' },
        { value: '48 hrs', label: 'Studio Dispatch' },
        { value: 'Oak & Clay', label: 'Core Materials' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'How do I care for the ceramics?', answer: 'Glazed bodies are dishwasher-safe on gentle cycles; unglazed bases prefer a rinse and air-dry. Care cards ship inside every box.' },
        { question: 'Do the oak pieces arrive finished?', answer: 'Yes — hand-rubbed with food-safe hardwax oil. Re-oil twice a year and the grain keeps deepening.' },
        { question: 'Can I request a custom dimension?', answer: 'Message the studio in Store Chat with your measurements; small dimensional changes are often possible within the current making slot.' },
      ],
      testimonials: [
        { quote: 'The shelf arrived double-cornered and dead flat — you can feel the drawing discipline in the object.', author: 'Ines R.', role: 'Interior Stylist' },
        { quote: 'Asked one question about linen weight and got the owner, not a bot, within an hour.', author: 'Tomas K.', role: 'Verified Buyer' },
      ],
      layoutId: 'minimal_mono',
    }
  ),

  // 40b. HOME & LIVING — lookbook_atelier slot 5 (gallery-led)
  buildTemplateSpec(
    'home-fired-clay',
    'Fired & Formed',
    'home-living',
    'Kiln Plates',
    'Studio-ceramics storefront — each glaze photographed in daylight and in the hand, with the firing log written under the plate.',
    'https://images.unsplash.com/photo-1493106819501-8d3067cd1de3?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#221D19',
        secondary: '#37302A',
        accent: '#8F3D22',
        background: '#FAF6F0',
        surface: '#FFFFFF',
        text: '#221D19',
        muted: '#71675C',
      },
      typography: { displayFont: 'Libre Baskerville', bodyFont: 'Karla' },
      radius: 'md',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'centered',
      heroBadge: 'Kiln Plates — Autumn Firing',
      heroHeadline: 'Every glaze carries its firing log',
      heroSubheadline: 'Plates, bowls and vases photographed as they came out of the kiln — cone, clay body and glaze logged under every plate, seconds shelf included.',
      storyEyebrow: 'Inside the Kiln Room',
      storyTitle: 'The firing log ships with the pot',
      storyBody: 'We photograph each firing batch in daylight before it is listed, and the log — clay body, cone, glaze chemistry, kiln position — stays linked on the product page. What the plate shows is the pot that arrives; the seconds shelf is photographed with its flaws named.',
      announcementText: 'New kiln plates publish after every firing — seconds are photographed and priced honestly, flaws named',
      stats: [
        { value: '6 Weeks', label: 'Average Firing Cycle' },
        { value: '100%', label: 'Pots Photographed In Daylight' },
        { value: '4.9 / 5', label: 'Collector Response Score' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Is the pot in the plate the exact one I receive?', answer: 'For one-off pieces, yes — the plate is the pot. For small batches the page states the batch size and the plate set shows representative pots from that same firing, with the log attached.' },
        { question: 'What does "seconds" mean in this shop?', answer: 'A second is a pot with a named flaw — a glaze crawl, a warp, a foot-ring chip — photographed and priced to match. Nothing unlisted goes to the seconds shelf.' },
        { question: 'Can I commission a glaze?', answer: 'Message the studio with the form palette you have in mind. Commission slots follow the firing calendar, and the log for your piece ships with it like every other pot.' },
      ],
      testimonials: [
        { quote: 'The firing log told me the exact cone and clay body — my dinnerware finally matches because the chemistry is written down.', author: 'Dana P.', role: 'Verified Buyer' },
        { quote: 'Seconds photographed with flaws named. I knew precisely what I was buying and saved a piece I love using daily.', author: 'Yuki M.', role: 'Verified Buyer' },
        { quote: 'Asked about a glaze commission on a Tuesday; the firing-calendar answer arrived the same day, no sales pitch.', author: 'Hana S.', role: 'Interior Stylist' },
      ],
      layoutId: 'lookbook_atelier',
    }
  ),

  // 41. ELECTRONICS & TECH — minimal_mono slot 3
  buildTemplateSpec(
    'tech-slate-minimal',
    'Slate & Signal',
    'electronics-tech',
    'Quiet Desk Gear',
    'A monochrome, centered-hero storefront for docks, keyboards and desk audio — the gear photographed like studio objects.',
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0F172A',
        secondary: '#334155',
        accent: '#334155',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#64748B',
      },
      typography: { displayFont: 'Manrope', bodyFont: 'Work Sans' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'centered',
      heroBadge: 'Desk Objects, Measured',
      heroHeadline: 'Setups without the noise',
      heroSubheadline: 'Docks, low-profile keyboards, monitoring audio and the small cable discipline that keeps a desk honest.',
      storyEyebrow: 'The Bench Log',
      storyTitle: 'Specs first, swagger never',
      storyBody: 'Every listing prints the measured numbers — port counts, travel, latency and the test bench it survived — so the comparison happens on facts, not adjectives.',
      announcementText: 'Restock schedule is printed per product — next bench batch lands the first Friday of the month',
      stats: [
        { value: '40 Gb/s', label: 'Dock Throughput (Tested)' },
        { value: '48 hrs', label: 'Dispatch After Order' },
        { value: '2 Yr', label: 'Bench Warranty' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Are the docks Thunderbolt or USB4?', answer: 'Each product page prints the controller and measured throughput from our bench — no spec-sheet rounding. Ask in Store Chat for pairing advice with your machine.' },
        { question: 'What does the 2-year warranty cover?', answer: 'Any bench-verified defect, including switches and ports. Replacements ship from the same batch stock that just cleared testing.' },
      ],
      testimonials: [
        { quote: 'The measured latency numbers matched my own scope readings. That never happens.', author: 'Priya V.', role: 'Audio Engineer' },
        { quote: 'Cable discipline guide alone reorganized my whole desk.', author: 'Jon M.', role: 'Verified Buyer' },
      ],
      layoutId: 'minimal_mono',
    }
  ),

  // 5b. ELECTRONICS & TECH — kinetic_mosaic slot 3 (film-led)
  buildTemplateSpec(
    'tech-circuit-cinema',
    'Circuit Cinema',
    'electronics-tech',
    'Film-Led Tech',
    'Film-first gadget storefront — product demos and field footage open the show, spec numbers and quick-add close the sale.',
    'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#2A2140',
        secondary: '#3B3054',
        accent: '#A78BFA',
        background: '#14101B',
        surface: '#1D1728',
        text: '#F2EFF9',
        muted: '#A9A3BC',
      },
      typography: { displayFont: 'Chakra Petch', bodyFont: 'IBM Plex Sans' },
      radius: 'sm',
      spacing: 'compact',
      animationPreset: 'bold',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: 'Demo Films · Field Footage',
      heroHeadline: 'See it run before you unbox it',
      heroSubheadline: 'Owner-shot product films, honest spec grids and quick-add on everything — gadgets proven in daily duty before they hit the shelf.',
      storyEyebrow: 'From the Bench',
      storyTitle: 'Every product earns its screen time',
      storyBody: 'We film each gadget doing its actual job — no render-only launches. What plays in the store film is the same unit that ships to your door, and the spec sheet matches the footage.',
      announcementText: 'New demo films land with every restock — each product page links its own film',
      stats: [
        { value: '120+', label: 'Demo Films Shot In-House' },
        { value: '48 hrs', label: 'Bench Test Before Listing' },
        { value: '4.9 / 5', label: 'Owner Response Score' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Where can I watch the demo film for a product?', answer: 'Every product page links its own film, and the home film reel rotates the newest shots. Unboxing, install and daily-use segments are all owner-shot on the shipped hardware.' },
        { question: 'Do the spec grids match the filmed units?', answer: 'Yes — the film is shot on the same revision that ships. If a spec changes between film and listing, the product page notes the revision bump explicitly.' },
        { question: 'Can I request a film for a specific use case?', answer: 'Message the owner in Store Chat with your setup. High-demand requests get added to the shooting schedule, and the film lands on the product page when it is done.' },
      ],
      testimonials: [
        { quote: 'Watching the thermal test on the exact unit I bought settled it — no guesswork, no stock render nonsense.', author: 'Priya N.', role: 'Firmware Developer' },
        { quote: 'The film showed the fan noise under load that the spec sheet never mentions. That honesty is why I keep buying here.', author: 'Dean W.', role: 'Studio Engineer' },
        { quote: 'Asked for a battery-drain film on a Friday; it was on the product page Monday with the numbers printed below.', author: 'Kofi A.', role: 'Verified Buyer' },
      ],
      layoutId: 'kinetic_mosaic',
    }
  ),
  // 42. ART, CRAFTS & MEDIA — minimal_mono slot 3
  buildTemplateSpec(
    'art-gallery-monolith',
    'Monolith Gallery',
    'art-crafts-media',
    'Editioned Prints',
    'A white-cube storefront for editioned prints and studio objects — the wall leads, the story explains, nothing else competes.',
    'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#111113',
        secondary: '#27272A',
        accent: '#18181B',
        background: '#FFFFFF',
        surface: '#FAFAFA',
        text: '#111113',
        muted: '#6B7280',
      },
      typography: { displayFont: 'Instrument Sans', bodyFont: 'Work Sans' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'subtle',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'centered',
      heroBadge: 'Current Hanging',
      heroHeadline: 'The wall, not the frame',
      heroSubheadline: 'Editioned prints and small-batch studio objects, documented like an exhibition — edition sizes printed on every page.',
      storyEyebrow: 'Exhibition Notes',
      storyTitle: 'Editions close when the run ends',
      storyBody: 'Each print carries a printed edition size and the paper stock it lives on. When a run closes, the plate is retired — the notes section records what hung and when.',
      announcementText: 'New hanging opens the first Saturday of the month — edition counts are printed per work',
      stats: [
        { value: '25', label: 'Edition Size (Printed per Work)' },
        { value: '310 gsm', label: 'Cotton Rag Stock' },
        { value: '48 hrs', label: 'Flat-Packed Dispatch' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'How are the prints shipped?', answer: 'Flat between board, corner-capped, in a rigid sleeve — rolled tubes are never used for editions on paper this heavy.' },
        { question: 'What happens when an edition closes?', answer: 'The work moves to the exhibition notes archive with its final count. Closed editions are not restocked.' },
      ],
      testimonials: [
        { quote: 'The edition paperwork is as careful as the print itself — provenance in the box.', author: 'Mara S.', role: 'Collector' },
        { quote: 'Asked which work suits a stairwell wall and got a thoughtful, honest answer from the studio.', author: 'K. Osei', role: 'Verified Buyer' },
      ],
      layoutId: 'minimal_mono',
    }
  ),

  // 42b. ART, CRAFTS & MEDIA — lookbook_atelier slot 4 (gallery-led)
  buildTemplateSpec(
    'art-plate-room',
    'The Plate Room',
    'art-crafts-media',
    'Editioned Plates',
    'Print-shop storefront — every edition hung as a wall plate first, with the edition state and printer notes written under it.',
    'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#15130F',
        secondary: '#2A2620',
        accent: '#3E5F4A',
        background: '#F4F2EB',
        surface: '#FFFFFF',
        text: '#15130F',
        muted: '#696357',
      },
      typography: { displayFont: 'Cormorant Garamond', bodyFont: 'Jost' },
      radius: 'sm',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'minimal',
      heroBadge: 'Current Hang — Editions 04',
      heroHeadline: 'The wall leads, the edition explains',
      heroSubheadline: 'Editioned prints and press works hung as plates before they are priced — paper stock, ink set and edition state written under every one.',
      storyEyebrow: 'From the Press Room',
      storyTitle: 'An edition is only hung when it is true',
      storyBody: 'Every print is pulled, proofed and numbered before it enters the hang, and the plate under each work names the paper, the ink set and the edition state. Sold-out editions stay on the wall marked as such — the record matters more than the push.',
      announcementText: 'The hang updates as editions finish — sold-out plates stay up, marked honestly',
      stats: [
        { value: '18', label: 'Editions In The Current Hang' },
        { value: '100%', label: 'Prints Proofed Before Pricing' },
        { value: '4.8 / 5', label: 'Collector Response Score' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Why do sold-out editions stay on the wall?', answer: 'The hang is a record, not only a shopfront. Sold-out plates stay marked as such with their edition state, so collectors can see the studio history at a glance.' },
        { question: 'What is written under each plate?', answer: 'Paper stock, ink set, edition size and state, plus the printer who pulled it. If a detail is unknown, the plate says so instead of guessing.' },
        { question: 'Do you take commissions for custom pulls?', answer: 'Commission windows follow the press calendar — write to the studio with the work you have in mind. Accepted commissions get the same plate treatment as the house editions.' },
      ],
      testimonials: [
        { quote: 'The plate named the paper stock and the ink set — my framer matched the record exactly. First print shop that documents this well.', author: 'Iris C.', role: 'Collector' },
        { quote: 'Sold-out work stays visible with its edition state instead of vanishing. You can actually follow the studio.', author: 'Milo J.', role: 'Verified Buyer' },
        { quote: 'Commissioned a two-color pull; the press-calendar answer came with proof photos before payment. Trustworthy.', author: 'Sasha R.', role: 'Gallery Assistant' },
      ],
      layoutId: 'lookbook_atelier',
    }
  ),

  // 43. FASHION & APPAREL — luxury_night slot 3
  buildTemplateSpec(
    'fashion-velvet-hour',
    'Velvet Hour',
    'fashion-apparel',
    'After-Dark Atelier',
    'A charcoal-and-champagne eveningwear vault — overlay hero, house numbers up front, concierge language throughout.',
    'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#B08D57',
        secondary: '#1C1917',
        accent: '#D4A857',
        background: '#0E0C0A',
        surface: '#1A1613',
        text: '#F2EDE6',
        muted: '#A89F94',
      },
      typography: { displayFont: 'DM Serif Display', bodyFont: 'Figtree' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: 'The 7pm Wardrobe',
      heroHeadline: 'Dressed for the hour after work ends',
      heroSubheadline: 'Evening tailoring, liquid-satin separates and the house jewelry that carries them from dinner to midnight.',
      storyEyebrow: 'House Practice',
      storyTitle: 'One silhouetting session per garment',
      storyBody: 'Every piece is fitted on three body types before it enters the line, and the house numbers — fabric weights, hem allowances, edition counts — are printed where buyers can check them.',
      announcementText: 'House appointments open weekly — fittings and styling questions are answered personally in Store Chat',
      stats: [
        { value: '3 Fits', label: 'Per Silhouette, Tested' },
        { value: '380 gsm', label: 'Satin & Crepe Weights' },
        { value: '48 hrs', label: 'Atelier Dispatch' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'How does a house fitting work?', answer: 'Send your measurements through Store Chat; the atelier confirms the silhouette that maps to them and pins the alterations before dispatch.' },
        { question: 'Is the jewelry hypoallergenic?', answer: 'House metals are gold-filled over surgical bases — the full materials list is printed on each piece.' },
        { question: 'Do pieces repeat between capsules?', answer: 'Never within a capsule. Core silhouettes return with new fabric lots, always numbered.' },
      ],
      testimonials: [
        { quote: 'The satin separates read couture-level under evening light — and the fabric weight was exactly as printed.', author: 'L. Marchetti', role: 'Event Stylist' },
        { quote: 'Fitting session by chat took ten minutes and the dress arrived needing nothing.', author: 'Amara D.', role: 'Verified Buyer' },
      ],
      layoutId: 'luxury_night',
    }
  ),

  // 43b. FASHION & APPAREL — lookbook_atelier slot 5 (gallery-led)
  buildTemplateSpec(
    'fashion-linen-archive',
    'Linen & Thread Archive',
    'fashion-apparel',
    'Archive Plates',
    'Garment-first storefront — every piece shot flat, on the body and in motion, with fabric provenance written under each plate.',
    'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#1F1B16',
        secondary: '#332C24',
        accent: '#6F5530',
        background: '#F7F4EE',
        surface: '#FFFFFF',
        text: '#1F1B16',
        muted: '#6E6659',
      },
      typography: { displayFont: 'Marcellus', bodyFont: 'Work Sans' },
      radius: 'sm',
      spacing: 'comfortable',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'overlay',
      heroBadge: 'Archive Plates 01–24',
      heroHeadline: 'The garment, the plate, the provenance',
      heroSubheadline: 'Each style enters the archive photographed three ways — flat, worn and in motion — with the mill, weight and weave written under the plate.',
      storyEyebrow: 'From the Cutting Table',
      storyTitle: 'Nothing is listed before it is photographed',
      storyBody: 'A style joins the archive only after the full plate set exists: the flat, the fit and the motion shots, plus the fabric sheet naming the mill and the weave. If a plate is missing, the piece is not for sale yet — the archive says so plainly.',
      announcementText: 'New archive plates publish as styles finish their photo set — every plate links its fabric sheet',
      stats: [
        { value: '24', label: 'Plates In The Current Archive' },
        { value: '3', label: 'Shots Per Style, Minimum' },
        { value: '4.9 / 5', label: 'Collector Response Score' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'What exactly is an archive plate?', answer: 'A plate is the complete photo set for one style — flat, worn and motion shots plus the fabric sheet. Product pages carry every plate, so what you study is what ships.' },
        { question: 'Why do some styles show a plate in progress?', answer: 'A style becomes buyable only when its full plate set is done. Until then the archive lists it as in progress with the mill and weave already named — no deposits, no waiting-list pressure.' },
        { question: 'Can I request the fabric sheet for a style I own?', answer: 'Every product page links its sheet — mill, weight, weave and care. If you bought a style whose sheet has since been revised, the current sheet notes the revision date.' },
      ],
      testimonials: [
        { quote: 'The motion plate showed the drape on a real body, not a mannequin. That is why I stopped guessing my size online.', author: 'Renee K.', role: 'Verified Buyer' },
        { quote: 'Mill, weight and weave on every listing — my tailor confirmed the sheet matched the cloth exactly.', author: 'Owen F.', role: 'Made-to-Measure Client' },
        { quote: 'The in-progress plate note told me the style was not ready instead of pushing a pre-order. Rare honesty.', author: 'Marta L.', role: 'Verified Buyer' },
      ],
      layoutId: 'lookbook_atelier',
    }
  ),

  // 44. BEAUTY & PERSONAL CARE — luxury_night slot 3
  buildTemplateSpec(
    'beauty-noir-serum',
    'Noir Serum',
    'beauty-personal-care',
    'Dark-Glass Actives',
    'A black-glass, gold-foil night lab — actives photographed against charcoal, concentrations printed like a pharmacopoeia.',
    'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#C2A15C',
        secondary: '#26232A',
        accent: '#E3C780',
        background: '#0B0B0C',
        surface: '#17161A',
        text: '#F4F1EC',
        muted: '#9C958B',
      },
      typography: { displayFont: 'Marcellus', bodyFont: 'Figtree' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: 'The Night Lab',
      heroHeadline: 'Actives that earn the dark glass',
      heroSubheadline: 'Retinal, peptides and barrier lipids in UV-blocking black glass — full concentrations printed on every label.',
      storyEyebrow: 'Formulation Record',
      storyTitle: 'Batch numbers, not beauty adjectives',
      storyBody: 'Every serum ships with its batch record: active percentages, fill date, paired routine. The shelf is small on purpose — six formulas, each doing one job completely.',
      announcementText: 'Batch fills run weekly — each carton prints its fill date and active concentrations',
      stats: [
        { value: '0.2%', label: 'Retinal (Printed per Label)' },
        { value: '6', label: 'Formulas in the Line' },
        { value: '48 hrs', label: 'Cold-Chain Dispatch' },
        { value: '30 Days', label: 'Empty-Bottle Guarantee' },
      ],
      faqs: [
        { question: 'Which formula do I start with?', answer: 'Store Chat asks four questions and returns one formula plus the pairing order — built from your barrier history, not a quiz gimmick.' },
        { question: 'Why black glass?', answer: 'Retinal and several peptides photodegrade; the black glass is functional UV blocking, not packaging theatre.' },
      ],
      testimonials: [
        { quote: 'First serum where the label concentration matched the independent lab report I ran.', author: 'Dr. H. Yoon', role: 'Dermatologist' },
        { quote: 'The routine pairing actually sequenced my actives without irritation.', author: 'Fern L.', role: 'Verified Buyer' },
      ],
      layoutId: 'luxury_night',
    }
  ),

  // 45. FOOD & DRINK — luxury_night slot 3
  buildTemplateSpec(
    'food-cellar-reserve',
    'Cellar & Reserve',
    'food-drink',
    'Small-Lot Cellar',
    'A candlelit cellar storefront for small-lot wine, vermouth and barrel goods — vintages, barrels and fill counts printed in brass.',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#7C2D46',
        secondary: '#2A1E20',
        accent: '#C9A15C',
        background: '#0C0A0B',
        surface: '#181314',
        text: '#F3EDE4',
        muted: '#A3968C',
      },
      typography: { displayFont: 'Cormorant Garamond', bodyFont: 'EB Garamond' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'centered',
      heroVariant: 'overlay',
      heroBadge: 'This Season\'s Cellar Book',
      heroHeadline: 'Small lots, poured slow',
      heroSubheadline: 'Single-vineyard bottles, house vermouth and barrel-aged pantry goods — each lot numbered, each vintage noted.',
      storyEyebrow: 'Cellar Notes',
      storyTitle: 'Every lot carries its barrel number',
      storyBody: 'Bottlings are 200–600 bottles, from one vineyard, one barrel run, one fill week. The tasting notes on each page are written from the actual opened bottle, not the style sheet.',
      announcementText: 'Autumn lot pours monthly — barrel numbers and fill weeks are printed on every bottle page',
      stats: [
        { value: '600', label: 'Bottles per Lot (Max)' },
        { value: '22 mo', label: 'Barrel Age (Flagship)' },
        { value: '48 hrs', label: 'Chilled Dispatch' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'Can I ask about a vintage before buying?', answer: 'Store Chat reaches the cellar keeper directly — ask about any lot number and get the tasting note from the open bottle, not the brochure.' },
        { question: 'How is wine shipped in summer?', answer: 'Cold-chain dispatch with temperature logging; deliveries hold at the depot rather than sit on a warm porch.' },
      ],
      testimonials: [
        { quote: 'The barrel number on my bottle matched the tasting note exactly — down to the walnut finish.', author: 'R. Castellanos', role: 'Sommelier' },
        { quote: 'The vermouth changed how I drink martinis at home. Genuinely.', author: 'J. Whitfield', role: 'Verified Buyer' },
      ],
      layoutId: 'luxury_night',
    }
  ),

  // 46. BABY, KIDS & TOYS — playful_bazaar slot 3
  buildTemplateSpec(
    'kids-confetti-market',
    'Confetti Market',
    'baby-kids-toys',
    'Toy Market Stalls',
    'A confetti-bright market of toy stalls — the restock banner leads, stalls replace collections, shoutouts replace stiff testimonials.',
    'https://images.unsplash.com/photo-1596461404969-9ae70f2830c1?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?auto=format&fit=crop&w=1400&q=80',
    {
      palette: {
        primary: '#F472B6',
        secondary: '#FDBA74',
        accent: '#7C3AED',
        background: '#FFF8F0',
        surface: '#FFFFFF',
        text: '#27272A',
        muted: '#7C6F64',
      },
      typography: { displayFont: 'Baloo 2', bodyFont: 'Nunito' },
      radius: 'lg',
      spacing: 'compact',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'split',
      heroVariant: 'centered',
      heroBadge: 'Stall Restock Just In',
      heroHeadline: 'The toy market with real stall keepers',
      heroSubheadline: 'Wooden trains, dress-up trunks and puzzle tables — sourced stall by stall, with age cards printed at every shelf.',
      storyEyebrow: 'How the Market Runs',
      storyTitle: 'Every stall has a keeper, every toy an age card',
      storyBody: 'Toys enter the market through stall keepers who test them with real kids first. The age cards print what the testers did with it, not what the box hoped.',
      announcementText: 'Weekend market restock just landed — stall keepers posted what arrived, stall by stall',
      stats: [
        { value: '18', label: 'Stalls in the Market' },
        { value: 'Kid-Tested', label: 'Before Listing' },
        { value: '48 hrs', label: 'Market Dispatch' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'What does "kid-tested" mean here?', answer: 'Stall keepers watch real kids play before listing — the age card prints what the testers actually did with the toy, in their words.' },
        { question: 'Are the wooden toys finished safely?', answer: 'Every wooden stall item lists its finish (water-based, food-safe) and the maker behind it on the product page.' },
        { question: 'Can I ask which stall suits a 4-year-old?', answer: 'Store Chat goes straight to the stall keepers — tell them the child and the afternoon, and they will point you to two stalls, not twenty.' },
      ],
      testimonials: [
        { quote: 'The stall keeper swapped my puzzle choice after asking two questions about my daughter. Nailed it.', author: 'Rosa M.', role: 'Parent of Two' },
        { quote: 'Age cards that tell the truth — my 5-year-old got exactly the challenge printed on the card.', author: 'D. Okafor', role: 'Verified Buyer' },
      ],
      layoutId: 'playful_bazaar',
    }
  ),

  // 47. PETS — playful_bazaar slot 3
  buildTemplateSpec(
    'pets-wag-bazaar',
    'Wag & Whiskers Bazaar',
    'pets',
    'Market Day for Pets',
    'A sky-bright bazaar for the whole animal household — treat bar, toy alley and grooming corner, each stall honestly labeled.',
    'https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#0C4A6E',
        secondary: '#BAE6FD',
        accent: '#A21CAF',
        background: '#FFFDF5',
        surface: '#FFFFFF',
        text: '#292524',
        muted: '#79716B',
      },
      typography: { displayFont: 'Fredoka', bodyFont: 'Nunito' },
      radius: 'lg',
      spacing: 'compact',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'split',
      heroVariant: 'centered',
      heroBadge: 'Market Day Is Open',
      heroHeadline: 'Everything the tail and the whiskers want',
      heroSubheadline: 'Single-protein treats, tough-toy alley and the grooming corner — every ingredient and material printed where you shop.',
      storyEyebrow: 'From the Bazaar Floor',
      storyTitle: 'Ingredients printed, marketing shelved',
      storyBody: 'The treat bar lists every ingredient in normal words, the toy alley rates toughness by real chew sessions, and the grooming corner names the gentle-tools brand on every shelf.',
      announcementText: 'Market day restock landed — the treat bar posted this month\'s single-protein arrivals',
      stats: [
        { value: '1', label: 'Protein per Treat Recipe' },
        { value: 'Chew-Rated', label: 'Toy Alley Toughness' },
        { value: '48 hrs', label: 'Bazaar Dispatch' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'What is chew-rated toughness?', answer: 'Toys in the alley carry a rating from our chew-session log — soft, firm, or determined — based on what real dogs actually did to them.' },
        { question: 'Are treats single-protein?', answer: 'Every recipe on the treat bar is one protein, and the full ingredient list prints on the product page — no blends, no vague meals.' },
      ],
      testimonials: [
        { quote: 'The chew rating on the ring toy was accurate to the week — my destroyer met his match.', author: 'K. Tanaka', role: 'Beagle Owner' },
        { quote: 'Ingredient list in normal words meant my allergy-sensitive pup could finally have the duck jerky.', author: 'M. Delacroix', role: 'Verified Buyer' },
      ],
      layoutId: 'playful_bazaar',
    }
  ),

  // 48. OTHER & GENERAL — playful_bazaar slot 3
  buildTemplateSpec(
    'general-sunburst-bazaar',
    'Sunburst Bazaar',
    'other-general',
    'Everything Market',
    'A warm, sunlit bazaar for the generalist shop — housewares, gifts and odds & ends under one bright, rounded roof.',
    'https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1472851294608-062f824d29cc?auto=format&fit=crop&w=1400&q=80',
    {
      palette: {
        primary: '#EA580C',
        secondary: '#FED7AA',
        accent: '#BE185D',
        background: '#FFF9EC',
        surface: '#FFFFFF',
        text: '#292524',
        muted: '#78716C',
      },
      typography: { displayFont: 'Grandstander', bodyFont: 'Nunito' },
      radius: 'lg',
      spacing: 'compact',
      animationPreset: 'playful',
    },
    {
      headerVariant: 'split',
      heroVariant: 'overlay',
      heroBadge: 'The Everything Market',
      heroHeadline: 'Odds, ends and small wonders',
      heroSubheadline: 'Housewares, desk toys, gift rails and the things you did not know you needed — arranged in stalls that actually make sense.',
      storyEyebrow: 'Behind the Stalls',
      storyTitle: 'A market, not a warehouse aisle',
      storyBody: 'The bazaar buys small and rotates often. Every stall card prints what changed this week, so browsing feels like market day instead of an endless grid.',
      announcementText: 'This week\'s stall rotation is live — the housewares and gift rails both turned over',
      stats: [
        { value: '9', label: 'Stalls, Rotated Weekly' },
        { value: '48 hrs', label: 'Dispatch After Order' },
        { value: 'Gift-Ready', label: 'Every Parcel Wrapped' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'What rotated this week?', answer: 'Each stall card prints its rotation note — what arrived, what sold out and what returns next week. Store Chat confirms any stall in one message.' },
        { question: 'Is gift wrapping included?', answer: 'Yes — every parcel ships wrapped, and the gift-note box at checkout prints your message on the card, not a sticker.' },
      ],
      testimonials: [
        { quote: 'Bought three gifts in ten minutes because the stalls actually match how you think about people.', author: 'N. Bergström', role: 'Verified Buyer' },
        { quote: 'The rotation notes make checking back fun — like a shop that keeps its promises public.', author: 'I. Reza', role: 'Regular Customer' },
      ],
      layoutId: 'playful_bazaar',
    }
  ),

  // 4b. FOOD & DRINK — prologue_first slot 5 (story-led)
  buildTemplateSpec(
    'food-ember-loaf',
    'Ember & Loaf',
    'food-drink',
    'Story-Led Bakery',
    'A wood-fired neighborhood bakery storefront that opens on the bake journal — flour, fire and ferment told chapter by chapter before the shelf opens.',
    'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1517433670267-08bbd4be890f?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#292018',
        secondary: '#5C5147',
        accent: '#8F3D22',
        background: '#FAF6EF',
        surface: '#FFFDF8',
        text: '#292018',
        muted: '#7A6E60',
      },
      typography: { displayFont: 'Libre Baskerville', bodyFont: 'Work Sans' },
      radius: 'sm',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'centered',
      heroBadge: "The Bake Journal · Today's Chapter",
      heroHeadline: 'The day starts at the oven door',
      heroSubheadline: 'A wood-fired neighborhood bakery — every batch logged from flour to crumb, chapter by chapter, before it reaches the shelf.',
      storyEyebrow: 'From the Bake Journal',
      storyTitle: 'Fourteen hours from flour to crumb',
      storyBody: 'The starter is fed at dusk, the dough is shaped by lamplight, and the first fire is lit before dawn. Every bake is written into the journal the same day — what the weather did to the proof, which batch earned the darker crust, and why.',
      announcementText: "The bake journal is updated with every batch — today's chapter is written before the doors open",
      stats: [
        { value: '14 Hrs', label: 'Ferment Time Per Batch' },
        { value: '4 A.M.', label: 'First Fire Lit Daily' },
        { value: '3', label: 'Bakes Out of the Oven Daily' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'What is in the bake journal?', answer: 'Each batch gets a same-day entry: flour blend, ferment hours, oven curve and crust notes. Ask in Store Chat for the entry behind any loaf on the shelf.' },
        { question: 'Can I reserve a loaf before opening?', answer: 'Yes — message the owner in Store Chat the evening before and the loaf waits behind the counter with your name on the journal page for that batch.' },
        { question: 'Do the recipes change with the seasons?', answer: 'The flour base stays constant; the ferment times move with the weather and the journal explains every adjustment, so a summer loaf and a winter loaf are both accounted for.' },
      ],
      testimonials: [
        { quote: 'The journal entry for my sourdough matched the crumb exactly — you can taste the documentation.', author: 'Mara K.', role: 'Regular Customer' },
        { quote: 'Asked about the darker crust on a Tuesday loaf; the oven-curve answer arrived the same morning.', author: 'Tom H.', role: 'Verified Buyer' },
      ],
      layoutId: 'prologue_first',
    }
  ),

  // 2b. BEAUTY & PERSONAL CARE — prologue_first slot 5 (story-led)
  buildTemplateSpec(
    'beauty-ritual-journal',
    'The Ritual Journal',
    'beauty-personal-care',
    'Story-Led Beauty',
    'A formulation-diary storefront that opens on the ritual journal — every serum and salve explained chapter by chapter, from ingredient sourcing to the shelf.',
    'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1571781926291-c477ebfd024b?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#232D20',
        secondary: '#44523D',
        accent: '#3E5F4A',
        background: '#FBF9F4',
        surface: '#FFFFFF',
        text: '#232D20',
        muted: '#6B7263',
      },
      typography: { displayFont: 'DM Serif Display', bodyFont: 'Figtree' },
      radius: 'md',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'minimal',
      heroVariant: 'centered',
      heroBadge: 'The Ritual Journal · Vol. II',
      heroHeadline: 'Every formula keeps a diary',
      heroSubheadline: 'A botanical skincare studio that publishes its formulation journal — sourcing, pH and texture notes chapter by chapter, before anything reaches the shelf.',
      storyEyebrow: 'From the Formulation Diary',
      storyTitle: 'Chapter and verse on every batch',
      storyBody: 'Each formula is written up the week it is made: where the oils were pressed, what the pH settled at, and which texture notes came back from the first fifty jars. Nothing ships before its chapter is published.',
      announcementText: 'Volume II of the ritual journal is now open — each product page links its formulation chapter',
      stats: [
        { value: '52', label: 'Formulas Published in Full' },
        { value: '100%', label: 'Ingredient Sourcing Documented' },
        { value: '48 hrs', label: 'Dispatch After Order' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: "Where do I find a product's formulation chapter?", answer: 'Every product page links its journal chapter — sourcing, pH and texture notes included. Store Chat routes deeper questions straight to the formulator.' },
        { question: 'Are the formulas suitable for sensitive skin?', answer: 'Each chapter prints the full ingredient list and the patch-test protocol we recommend. The journal records every reformulation, so sensitive-skin notes stay current.' },
        { question: 'Do you publish failed formulas?', answer: 'Yes — the journal keeps retired formulas public with what went wrong. A formula that cannot survive its own write-up does not reach the shelf.' },
      ],
      testimonials: [
        { quote: 'The pH notes in the journal answered questions my dermatologist usually gets first.', author: 'Iris L.', role: 'Verified Buyer' },
        { quote: 'Reading the sourcing chapter before opening the jar made the ritual feel earned.', author: 'Camille D.', role: 'Regular Customer' },
      ],
      layoutId: 'prologue_first',
    }
  ),

  // 11b. SERVICES & BOOKINGS & EVENTS — prologue_first slot 4 (story-led)
  buildTemplateSpec(
    'services-practice-ledger',
    'The Practice Ledger',
    'services-bookings-events',
    'Story-Led Studio',
    'A written-method consultancy storefront that opens on the practice ledger — how the studio works, documented chapter by chapter before the booking calendar.',
    'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1400&q=80',
    'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?auto=format&fit=crop&w=1200&q=80',
    {
      palette: {
        primary: '#16324F',
        secondary: '#24466B',
        accent: '#0369A1',
        background: '#F8F9FB',
        surface: '#FFFFFF',
        text: '#16324F',
        muted: '#5A6B7E',
      },
      typography: { displayFont: 'Zilla Slab', bodyFont: 'Public Sans' },
      radius: 'none',
      spacing: 'editorial',
      animationPreset: 'editorial',
    },
    {
      headerVariant: 'editorial',
      heroVariant: 'minimal',
      heroBadge: 'The Practice Ledger · How We Work',
      heroHeadline: 'The method, written down first',
      heroSubheadline: 'A studio consultancy that publishes its practice ledger — every engagement, ritual and deliverable documented chapter by chapter before you book.',
      storyEyebrow: 'From the Practice Ledger',
      storyTitle: 'We document the method, not just the deck',
      storyBody: 'Every engagement follows the ledger: how discovery runs, what a review week looks like, and what lands in your hands at each step. The ledger is public so you know the practice before you book it.',
      announcementText: 'The practice ledger now covers all four service lines — each booking page links its chapter',
      stats: [
        { value: '4', label: 'Service Lines Documented' },
        { value: '100%', label: 'Engagements Ledger-First' },
        { value: '48 hrs', label: 'Reply on Booking Requests' },
        { value: '14 Days', label: 'Platform Returns' },
      ],
      faqs: [
        { question: 'What does the practice ledger cover?', answer: 'Each service line has a chapter: the discovery ritual, the weekly review format, and the deliverables that land at every step. The booking page links the chapter for that line.' },
        { question: 'Can we adapt the method to our team?', answer: 'The ledger states what stays fixed — the documentation ritual — and what flexes. Book a consult and we map the adaptions into a written addendum before the first session.' },
        { question: 'What happens after we book?', answer: 'Your request lands in the owner dashboard, the calendar holds your slot, and the first session opens with the ledger chapter for your line so expectations are written, not assumed.' },
      ],
      testimonials: [
        { quote: 'The ledger chapter for our line read like the engagement itself — zero surprises after booking.', author: 'Helen T.', role: 'Operations Lead' },
        { quote: 'Their written method survived contact with our roadmap; the weekly reviews stayed as documented.', author: 'Anders W.', role: 'Founder' },
      ],
      layoutId: 'prologue_first',
    }
  ),
];

// Layout DNA assignment (LAYOUT_MATRIX). A per-category counter maps each
// category's 1st/2nd/3rd template onto its rotation slots 0-2 (the original
// 39-template catalog) and the expansion wave's slot 3 templates onto the
// 4th family of the nine extended rows. An unknown category or overflow slot
// degrades to the catalog baseline instead of crashing instantiation.
{
  const slotCounters = new Map<string, number>();
  for (const tpl of AGENCY_TEMPLATES) {
    const slot = slotCounters.get(tpl.categoryId) ?? 0;
    slotCounters.set(tpl.categoryId, slot + 1);
    const rotation = LAYOUT_MATRIX[tpl.categoryId];
    tpl.layoutId = rotation?.[Math.min(slot, rotation.length - 1)] ?? 'catalog';
  }
}

// ---------------------------------------------------------------------------
// Commerce-essential composition (2026-12-18 18:54Z + 18:57Z).
// Research basis: 2026 Shopify-section checklists put a benefits/trust bar
// immediately below the hero, an on-home FAQ to cut purchase hesitation, and
// a newsletter capture before the footer — our generated homes had none of
// the three, and every template shared one fixed 8-section skeleton with only
// its palette and copy changed ("the same theme with different pictures").
// The composition below is honest by construction: the trust bar states ONLY
// facts the platform actually guarantees (14-day returns and automated order
// tracking are the storefront's own Policies page copy, checkout runs on the
// platform, store chat routes to the owner), the FAQ teaser reuses the
// template's real FAQs, and every gallery image is a URL already shipping in
// this file — never a fabricated stat, discount code, or unverifiable image.
// ---------------------------------------------------------------------------

const TRUST_BAR_ITEMS: Array<{ value: string; label: string }> = [
  { value: '14-Day', label: 'Hassle-Free Returns' },
  { value: 'Encrypted', label: 'Secure Platform Checkout' },
  { value: 'Direct', label: 'Store Chat With the Owner' },
  { value: 'Automated', label: 'Order Tracking Updates' },
];

/** Per-category pools of image URLs already shipping in AGENCY_TEMPLATES. */
const CATEGORY_IMAGE_POOLS: Record<string, string[]> = (() => {
  const pools: Record<string, string[]> = {};
  for (const t of AGENCY_TEMPLATES) {
    const pool = pools[t.categoryId] ?? (pools[t.categoryId] = []);
    for (const url of [t.previewImageUrl, t.storyImageUrl]) {
      if (!pool.includes(url)) pool.push(url);
    }
  }
  return pools;
})();

const CATEGORY_SHOWCASE_COPY: Record<string, { title: string; subtitle: string }> = {
  'fashion-apparel': { title: 'Lookbook — Season Edit', subtitle: 'Styling, drape and detail shots from the current collection.' },
  'beauty-personal-care': { title: 'Texture & Detail — Close Up', subtitle: 'Formulas, finishes and rituals, shot in natural light.' },
  'home-living': { title: 'In the Home — Styled Spaces', subtitle: 'How each piece settles into a lived-in room.' },
  'food-drink': { title: 'From the Kitchen — Seasonal Spread', subtitle: 'Batch days, plating and the making-of, unretouched.' },
  'electronics-tech': { title: 'In the Wild — Everyday Carry', subtitle: 'Setups, builds and daily duty across the community.' },
  'health-fitness': { title: 'In Training — Real Sessions', subtitle: 'Programming put to work — no staged archive footage.' },
  'baby-kids-toys': { title: 'Playtime — Real Moments', subtitle: 'The toys as they are actually played with.' },
  pets: { title: 'Happy Tails — In the Wild', subtitle: 'Customers and their animals, unposed.' },
  'art-crafts-media': { title: 'Studio Notes — Work in Progress', subtitle: 'Process shots from the bench to the finished piece.' },
  'automotive-transport': { title: 'On the Road — Owner Shots', subtitle: 'Builds and daily drivers as the owners run them.' },
  'digital-products-b2b': { title: 'Inside the Product — Previews', subtitle: 'Screens, samples and what you actually receive.' },
  'other-general': { title: 'In the Wild — Everyday Use', subtitle: 'The catalog as customers actually use it.' },
};

function buildTrustBarSection(theme: StoreTheme): PageSection {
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

function buildFaqTeaserSection(template: AgencyTemplate): PageSection {
  return {
    id: 'sec-faq-teaser',
    type: 'faq_accordion',
    variant: 'default',
    visible: true,
    props: {
      title: 'Quick Answers',
      items: template.faqs.slice(0, 3).map((faq) => ({ ...faq })),
    },
    style: { paddingY: 'lg', align: 'left' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
  };
}

function buildNewsletterSection(): PageSection {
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
 * Fit table for the fit-sensitive categories (size-guide section).
 * Fashion & footwear homes carry a size guide
 * right after the collections grid, where shoppers compare pieces before
 * choosing. The table is editable template copy (the same class as the FAQ
 * placeholders — sellers replace rows with their real fit data), the note
 * points at Store Chat instead of claiming anything about policy, and the
 * renderer prints ONLY what parseSizeGuideTable accepts, so a blank or
 * malformed table never fabricates a grid.
 */
function buildSizeGuideSection(): PageSection {
  return {
    id: 'sec-size-guide',
    type: 'size_guide',
    variant: 'default',
    visible: true,
    props: {
      title: 'Size Guide',
      subtitle: 'Measurements refer to body size — match them to the row for the best fit.',
      unit: 'cm',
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
}

/** Neutral, descriptive wall captions — template copy the seller replaces
 * with their real community content (same accepted class as the FAQ
 * placeholders and the size-guide preset table). No customer names, no
 * follower counts, no promo claims: the presets must never fabricate social
 * provenance. */
const SOCIAL_WALL_CAPTIONS = [
  'Pinned by the owner — a shop favorite.',
  'Seasonal edit, styled on the studio shelf.',
  'Workbench moment — how it gets made.',
  'The piece as it lives at home.',
  'Prep day — small batches, real hands.',
  'A quiet detail worth a second look.',
];

/**
 * The deeper social/UGC rail (social-wall section). Replaces the community
 * slot's old 2-image
 * image_gallery (whose subtitle claimed "real customer photos" over stock
 * imagery — the exact slop class to avoid) with a curated
 * mosaic: 4-6 posts built exclusively from imagery the category's templates
 * already ship, neutral descriptive captions, NO fabricated credits, links
 * or follower counts, and an empty profile rail the seller fills with their
 * REAL social URLs. parseSocialWallPosts owns the caps at render time, so a
 * hostile or half-edited payload degrades to the header, never a fake grid.
 */
function buildSocialWallSection(template: AgencyTemplate): PageSection {
  const pool = CATEGORY_IMAGE_POOLS[template.categoryId] ?? [
    template.previewImageUrl,
    template.storyImageUrl,
  ];
  const posts = SOCIAL_WALL_CAPTIONS.slice(0, Math.max(pool.length, 3))
    .map((caption, i) => `${pool[i % pool.length]}|${caption}`)
    .join('\n');
  return {
    id: 'sec-ugc-gallery',
    type: 'social_wall',
    variant: 'mosaic',
    visible: true,
    props: {
      title: 'From the Community',
      subtitle: 'Moments and favorites from the shop, curated by the owner.',
      posts,
      links: '',
    },
    style: { paddingY: 'md', align: 'left' },
    animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 400 },
  };
}

/**
 * The structural-variety slot: a category-appropriate section for templates
 * that carry no extraSection of their own, so two templates from different
 * categories no longer render the same home skeleton. Services get a booking
 * CTA (their commerce is appointments, not carts); every other category gets
 * a lookbook gallery composed exclusively from image URLs already used by the
 * same category's templates — nothing unverifiable enters the storefront.
 */
function buildCategoryShowcaseSection(template: AgencyTemplate): PageSection {
  if (template.categoryId === 'services-bookings-events') {
    return {
      id: 'sec-category-showcase',
      type: 'service_booking_cta',
      variant: 'banner',
      visible: true,
      props: {
        eyebrow: 'Book Directly',
        title: `Reserve Time With ${template.name}`,
        body: 'Appointments, consultations and bookings — request a slot and the owner confirms in Store Chat.',
        ctaLabel: 'Browse Bookable Services',
        ctaHref: '#featured-products',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
    };
  }
  const copy = CATEGORY_SHOWCASE_COPY[template.categoryId] ?? {
    title: 'In the Wild — Everyday Use',
    subtitle: 'The catalog as customers actually use it.',
  };
  const pool = CATEGORY_IMAGE_POOLS[template.categoryId] ?? [];
  const candidates = pool.filter((url) => url !== template.previewImageUrl && url !== template.storyImageUrl);
  const images = candidates.slice(0, 3);
  for (const url of [template.previewImageUrl, template.storyImageUrl]) {
    if (images.length >= 3) break;
    if (!images.includes(url)) images.push(url);
  }
  return {
    id: 'sec-category-showcase',
    type: 'image_gallery',
    variant: 'default',
    visible: true,
    props: { title: copy.title, subtitle: copy.subtitle, images },
    style: { paddingY: 'lg', align: 'left' },
    animation: { entrance: 'stagger', hoverEffect: 'scale', durationMs: 450 },
  };
}

/** Header vocabulary per family. Every href resolves via
 * resolveStorefrontNavAction: #page-slug (home/about/faq/contact pages that
 * instantiateTemplateAst always emits) or #section-id emitted on the home
 * page; #featured-products is the anchor StorefrontRenderer always paints on
 * featured_products sections (StorefrontRenderer.tsx:521). */
const NAV_DEFAULT = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Catalog', href: '#featured-products' },
  { id: 'nav-about', label: 'About', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_BOUTIQUE = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Lookbook', href: '#featured-products' },
  { id: 'nav-about', label: 'Journal', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_PROMO = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Deals', href: '#featured-products' },
  { id: 'nav-about', label: 'About', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_SERVICE = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Services', href: '#featured-products' },
  { id: 'nav-about', label: 'About', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_SOCIAL = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-community', label: 'Community', href: '#sec-ugc-gallery' },
  { id: 'nav-shop', label: 'Favorites', href: '#featured-products' },
  { id: 'nav-about', label: 'About', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

/** Expansion-wave vocabularies (owner directive 2026-12-27 02:58). Every
 * href resolves the same way as the original five: page slugs the AST always
 * emits, or #featured-products. Labels stay distinct across all 8 families
 * (pinned by templates.test.ts). */
const NAV_MINIMAL = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Shop', href: '#featured-products' },
  { id: 'nav-about', label: 'Studio', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_LUXURY = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Collection', href: '#featured-products' },
  { id: 'nav-about', label: 'The House', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_BAZAAR = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-shop', label: 'Market', href: '#featured-products' },
  { id: 'nav-about', label: 'Our Story', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_KINETIC = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-films', label: 'Films', href: '#sec-film' },
  { id: 'nav-shop', label: 'Shop', href: '#featured-products' },
  { id: 'nav-about', label: 'Story', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_LOOKBOOK = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-lookbook', label: 'Lookbook', href: '#sec-lookbook' },
  { id: 'nav-shop', label: 'Shop', href: '#featured-products' },
  { id: 'nav-about', label: 'Story', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

const NAV_PROLOGUE = [
  { id: 'nav-home', label: 'Home', href: '#home' },
  { id: 'nav-prologue', label: 'Prologue', href: '#sec-prologue' },
  { id: 'nav-shop', label: 'Shop', href: '#featured-products' },
  { id: 'nav-chapters', label: 'Chapters', href: '#about' },
  { id: 'nav-faq', label: 'FAQ', href: '#faq' },
  { id: 'nav-contact', label: 'Contact', href: '#contact' },
];

/** Family 1/5 — `catalog`. The #459 composed baseline sequence, kept
 * VERBATIM for its 13 templates so the catalog family is a true control
 * group of the commerce-essential anatomy. */
function buildCatalogHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  const homeSections: PageSection[] = [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop Catalog',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop Collection',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'grid',
      visible: true,
      props: {
        title: 'Featured Catalog',
        subtitle: `Signature releases and best sellers from ${storeName}.`,
        limit: 8,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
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
    },
    // Fit-sensitive category: size guide sits right after the collections
    // grid (size-guide section).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_right',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Read Full Story',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    {
      id: 'sec-stats',
      type: 'stats_proof',
      variant: 'grid',
      visible: true,
      props: {
        items: template.stats,
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Verified Customer Voices',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Direct Message ${storeName}`,
        subtitle: 'Questions, sizing help, or custom B2B orders—routed straight to our owner inbox.',
        submitLabel: 'Send Inquiry',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your inquiry is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];

  return homeSections;
}

/** Family 2/5 — `editorial_boutique`. The journal-first boutique: the story
 * leads right after the trust bar, the product grid reads as an editorial
 * row (lookbook pacing), stats are gone, and a founder's-note rich_text
 * block precedes the FAQ teaser. Vocabulary: Lookbook / Journal / The Edit /
 * Loved & Worn. */
function buildEditorialBoutiqueHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop Catalog',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop the Lookbook',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Journal',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_left',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Read the Journal',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'editorial_row',
      visible: true,
      props: {
        title: 'The Edit',
        subtitle: `Slow-made pieces and current favorites from ${storeName}.`,
        limit: 6,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-collections',
      type: 'collections_grid',
      variant: 'bento',
      visible: true,
      props: {
        title: 'Shop by Collection',
        subtitle: 'Small-batch edits and dedicated product lines.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
    },
    // Fit-sensitive category: size guide sits right after the collections
    // grid (size-guide section).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Loved & Worn',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-note',
      type: 'rich_text',
      variant: 'default',
      visible: true,
      props: {
        title: `A note from ${storeName}`,
        paragraphs: [
          'Every piece in this shop is made or curated in small batches, and every question about fit, materials, or care is answered personally in Store Chat — by the owner, not a script.',
        ],
      },
      style: { paddingY: 'md', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: 'Write to the Studio',
        subtitle: 'Questions, sizing help, or bespoke orders—answered personally in our owner inbox.',
        submitLabel: 'Send Message',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your note is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family 3/5 — `promo_flash`. Deal-led urgency: the weekly-drop banner sits
 * ABOVE the hero, the grid renders in compact deal style, and the shop-floor
 * photo gallery carries freshness. HONESTY NOTE (anti-slop):
 * the countdown banner deliberately carries NO fake promo code and NO fake
 * deadline — scarcity theater is a trait to avoid; the copy
 * describes real, editable shop behavior. Vocabulary: Deals / Fresh
 * Arrivals / Today's Deals / Recent Reviews. */
function buildPromoFlashHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop Catalog',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-countdown',
      type: 'countdown_promo',
      variant: 'banner',
      visible: true,
      props: {
        badge: 'On Now',
        title: `New arrivals land weekly at ${storeName}`,
        subtitle: 'Browse what just hit the shelf — in-stock items dispatch the same business day.',
        ctaLabel: 'Shop What Just Landed',
        ctaHref: '#featured-products',
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'zoom', hoverEffect: 'none', durationMs: 450 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop Collection',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'compact',
      visible: true,
      props: {
        title: "Today's Deals",
        subtitle: `Best prices right now from ${storeName} — while stock lasts.`,
        limit: 8,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-gallery',
      type: 'image_gallery',
      variant: 'strip',
      visible: true,
      props: {
        title: 'Fresh Arrivals',
        subtitle: 'Recent photography straight from the shop floor.',
        images: [template.previewImageUrl, template.storyImageUrl],
      },
      style: { paddingY: 'md', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 400 },
    },
    {
      id: 'sec-stats',
      type: 'stats_proof',
      variant: 'grid',
      visible: true,
      props: {
        items: template.stats,
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Recent Reviews',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Talk to ${storeName} Now`,
        subtitle: 'Stock questions, bulk orders, delivery windows—routed straight to our owner inbox.',
        submitLabel: 'Send Inquiry',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your inquiry is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family 4/5 — `service_led`. Booking-led: the service CTA comes straight
 * after the trust bar, the product grid reframes as bookable Services &
 * Packages (quick-add OFF — booking intent, not impulse), the FAQ answers
 * "before you book" questions on the home page, and the lead form speaks
 * quote language. Vocabulary: Services / Client Results / Request a Quote. */
function buildServiceLedHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop Catalog',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'See What We Offer',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-services',
      type: 'service_booking_cta',
      variant: 'banner',
      visible: true,
      props: {
        eyebrow: 'Book a Session',
        title: `Work with ${storeName} directly`,
        body: 'Reserve a consultation or service slot and get a confirmed time from the owner—no waitlists, no bots.',
        ctaLabel: 'Browse Services & Packages',
        ctaHref: '#featured-products',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 500 },
    },
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'grid',
      visible: true,
      props: {
        title: 'Services & Packages',
        subtitle: 'Bookable sessions and take-home products, priced transparently.',
        limit: 6,
        showPrice: true,
        showQuickAdd: false,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-stats',
      type: 'stats_proof',
      variant: 'grid',
      visible: true,
      props: {
        items: template.stats,
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    {
      id: 'sec-faq-home',
      type: 'faq_accordion',
      variant: 'default',
      visible: true,
      props: {
        title: 'Before You Book',
        items: template.faqs,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Client Results',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: 'Request a Quote',
        subtitle: 'Tell us what you need—scope, timing, budget—and get a direct answer from the owner.',
        submitLabel: 'Request Quote',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your request is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family 5/5 — `social_proof_first`. Community-led: the Wall of Love leads
 * the page (before the hero), a UGC-style photo rail follows the trust bar,
 * and the grid speaks "Community Favorites". Social evidence outranks sales
 * copy — but the commerce-essential trio anatomy (trust below hero,
 * newsletter close) still holds. Vocabulary: Community / Wall of Love /
 * Community Favorites. */
function buildSocialProofFirstHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop Catalog',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Wall of Love',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'center' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop Favorites',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    // The community slot: the deeper social/UGC rail (social-wall section) —
    // a curated mosaic replacing the old 2-image gallery whose
    // subtitle fabricated "real customer photos" over stock imagery. The id
    // stays sec-ugc-gallery so the Community nav anchor keeps resolving.
    buildSocialWallSection(template),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'grid',
      visible: true,
      props: {
        title: 'Community Favorites',
        subtitle: `The pieces ${storeName} customers keep coming back for.`,
        limit: 8,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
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
    },
    // Fit-sensitive category: size guide sits right after the collections
    // grid (size-guide section).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_right',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Read Full Story',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Direct Message ${storeName}`,
        subtitle: 'Questions, sizing help, or custom B2B orders—routed straight to our owner inbox.',
        submitLabel: 'Send Inquiry',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your inquiry is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family 6/8 — `minimal_mono`. Gallery-led minimalism: the announcement
 * strip and a centered hero open, the shortlist grid (editorial row pacing)
 * is the only commerce block, the story follows immediately, and the page
 * closes quiet — no collections, no stats rail, no testimonials. Motion is
 * the `subtle` character: quick fades, no hover theatrics. Vocabulary:
 * Shop / Studio / The Shortlist / Write to the Studio. */
function buildMinimalMonoHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop the Line',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop the Shortlist',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Inside the Studio',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'editorial_row',
      visible: true,
      props: {
        title: 'The Shortlist',
        subtitle: `The current line from ${storeName} — one of each, chosen slowly.`,
        limit: 6,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
    },
    // Fit-sensitive category: size guide sits right after the commerce grid
    // (the minimal family has no collections section, so the grid is the
    // anchor point that keeps the anatomy gate's intent).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_right',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Inside the Studio',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: 'Write to the Studio',
        subtitle: 'Care, dimensions, custom requests — every note lands in the owner inbox and gets a personal answer.',
        submitLabel: 'Send Note',
        fields: ['name', 'email', 'subject', 'message'],
        successMessage: 'Thank you — your note is now in the studio inbox.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family 7/8 — `luxury_night`. The dark vault: house numbers (stats) sit
 * immediately after the trust bar, collections come BEFORE the product grid
 * (vault → pieces), the story is image-left, and the lead form speaks
 * concierge. Palettes for this family are light-on-dark — text/muted carry
 * the pale tones so every section inherits readable contrast. Vocabulary:
 * Collection / The House / Private Client Notes / The Concierge Desk. */
function buildLuxuryNightHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Enter the Collection',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 350 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Enter the Collection',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'The House',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'scale', durationMs: 600 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-stats',
      type: 'stats_proof',
      variant: 'grid',
      visible: true,
      props: {
        items: template.stats,
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
    },
    {
      id: 'sec-collections',
      type: 'collections_grid',
      variant: 'bento',
      visible: true,
      props: {
        title: 'The Vault',
        subtitle: 'The house lines, vault to counter — browse by collection first.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 500 },
    },
    // Fit-sensitive category: size guide sits right after the collections
    // grid (OWNER-TEMPLATE-FEATURES residual — size-guide slice).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'grid',
      visible: true,
      props: {
        title: 'The Collection',
        subtitle: `Numbered pieces from the current ${storeName} book.`,
        limit: 8,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 500 },
    },
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_left',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'The House',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Private Client Notes',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 500 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: 'The Concierge Desk',
        subtitle: 'Fittings, pairings and provenance questions — one message reaches the owner directly.',
        submitLabel: 'Write the Desk',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you — your note is with the concierge desk.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    buildNewsletterSection(),
  ];
}

/** Family 8/8 — `playful_bazaar`. Market energy: the honest restock banner
 * (countdown style, NO fabricated code or deadline) sits above the hero,
 * collections re-frame as market stalls, shoutouts lead the testimonial
 * voice, and the rounded palette carries the energy. Vocabulary: Market /
 * Our Story / Fresh at the Market / Shoutouts. */
function buildPlayfulBazaarHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Shop the Market',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: '#FFFFFF',
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-countdown',
      type: 'countdown_promo',
      variant: 'banner',
      visible: true,
      props: {
        badge: 'Market Day',
        title: `The ${storeName} stalls just restocked`,
        subtitle: 'Browse what landed this rotation — every stall card prints what changed and what sold out.',
        ctaLabel: 'Walk the Market',
        ctaHref: '#featured-products',
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'zoom', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop the Market',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-collections',
      type: 'collections_grid',
      variant: 'bento',
      visible: true,
      props: {
        title: 'Market Stalls',
        subtitle: 'Every stall keeps its own rotation note — browse stall by stall.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'scale', durationMs: 450 },
    },
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'grid',
      visible: true,
      props: {
        title: 'Fresh at the Market',
        subtitle: `This rotation's picks from ${storeName} — while the stall holds stock.`,
        limit: 8,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-testimonials',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: {
        title: 'Shoutouts',
        items: template.testimonials,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'scale', durationMs: 450 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Message the Market`,
        subtitle: 'Stall questions, gift notes, bulk orders — the owner reads every message and answers fast.',
        submitLabel: 'Send It Over',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your message just hit the market inbox.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family `kinetic_mosaic` — film-led kinetic storefronts (slot-4 family for
 * electronics-tech, health-fitness and automotive-transport). Research basis:
 * creator-era commerce (DJI's product-film-first pages, Gymshark's athlete
 * footage, Wiggle's race content) opens with MOTION, not merch grids. The
 * family's identity:
 *   1. a product film BEFORE the hero — the `video_showcase` section type
 *      exists in the renderer and no other family ships it. The film is a
 *      seller-authored surface: the template ships an empty `videoUrl` and
 *      the renderer's honest "set a YouTube or Vimeo link" placeholder, the
 *      same class of editable surface as the preset size-guide table — never
 *      a fabricated embed;
 *   2. the template's own stats rail directly under the fold (numbers back
 *      the film instead of a discount banner);
 *   3. `bold` motion — the strongest storefront-motion character (the preset
 *      promo_flash carries), now paired with a home sequence no other family
 *      ships: announcement → film → hero → trust bar → stats → compact
 *      quick-add grid → collections → variety slot → story → FAQ teaser →
 *      owner-inbox form → newsletter close (#459 anatomy holds).
 * Vocabulary: Films / Shop / Story. */
function buildKineticMosaicHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Watch & Shop',
        ctaHref: '#featured-products',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: template.theme.palette.background,
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-film',
      type: 'video_showcase',
      variant: 'feature',
      visible: true,
      props: {
        eyebrow: 'The Store Film',
        title: `See ${storeName} in Motion`,
        subtitle: 'Owner-curated product films, demos and field footage — updated as the work ships.',
        videoUrl: '',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop the Line',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Our Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'scale', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-stats',
      type: 'stats_proof',
      variant: 'grid',
      visible: true,
      props: {
        items: template.stats,
      },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'stagger', hoverEffect: 'none', durationMs: 450 },
    },
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'compact',
      visible: true,
      props: {
        title: 'Gear in Motion',
        subtitle: `The pieces ${storeName} films and ships most — quick-add while they last.`,
        limit: 8,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-collections',
      type: 'collections_grid',
      variant: 'bento',
      visible: true,
      props: {
        title: 'Browse by Line',
        subtitle: 'Collections mirror the film catalog — every line has its own footage.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
    },
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_right',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Read Full Story',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Direct Line to ${storeName}`,
        subtitle: 'Film requests, fit questions, bulk orders — routed straight to our owner inbox.',
        submitLabel: 'Send Message',
        fields: ['name', 'email', 'phone', 'subject', 'message'],
        successMessage: 'Thank you! Your message is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family shared surface: the LOOKBOOK WALL — a curated image_gallery of the
 * template's own studio photography (the preview and story plates). No third
 * image is fabricated: the wall renders exactly the plates the template
 * ships, every tile a real seller-editable surface (EditableImage), the same
 * honest-placeholder class as the film family's seller-authored reel. */
function buildLookbookWallSection(
  template: AgencyTemplate,
  id: string,
  title: string,
  subtitle: string
): PageSection {
  const plates = [template.previewImageUrl, template.storyImageUrl].filter(
    (url, i, all) => Boolean(url) && all.indexOf(url) === i
  );
  return {
    id,
    type: 'image_gallery',
    variant: 'default',
    visible: true,
    props: { title, subtitle, images: plates },
    style: { paddingY: 'lg', align: 'left' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
  };
}

/** Family `lookbook_atelier` — gallery-led, story-first storefronts (slot-5
 * family for fashion-apparel and home-living, slot-4 for art-crafts-media).
 * Research basis: museum-design-store commerce (MoMA Design Store's
 * object-first grids, Tate Shop's caption-led works, Kinfolk-era editorial
 * retail) shows the artwork before the interface. The family's identity:
 *   1. the LOOKBOOK WALL opens the home page — announcement → curated
 *      image_gallery → hero. No other family leads with a gallery (promo_flash
 *      drops its gallery after the fold; the rest go announcement →
 *      countdown|film|testimonials → hero);
 *   2. no countdown_promo on any page — the gallery IS the proof. The #459
 *      commerce trio (trust bar, FAQ teaser, newsletter) and the fashion
 *      size-guide slot still hold, so the family stays commerce-complete;
 *   3. `editorial` motion — the quiet fade character luxury_night carries,
 *      applied to a warmer, caption-led anatomy: announcement → wall → hero →
 *      trust → story → collections → variety → featured → notes → FAQ teaser
 *      → write-to-owner → newsletter close (#459 anatomy holds).
 * Vocabulary: Lookbook / Shop / Story. */
function buildLookbookAtelierHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Browse the Lookbook',
        ctaHref: '#sec-lookbook',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: template.theme.palette.background,
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    buildLookbookWallSection(
      template,
      'sec-lookbook',
      `The ${storeName} Lookbook`,
      'Current plates from the studio — photographed as the work is, styled as it ships.'
    ),
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop the Collection',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Read the Story',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-story',
      type: 'editorial_story',
      variant: 'image_right',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Read Full Story',
        ctaHref: '#about',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
    },
    {
      id: 'sec-collections',
      type: 'collections_grid',
      variant: 'bento',
      visible: true,
      props: {
        title: 'Browse the Collections',
        subtitle: 'Collections mirror the studio catalog — every line has its own plates.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
    },
    // Fit-sensitive category: size guide sits right after the collections
    // grid (the family-wide #459 convention, gallery DNA included).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'default',
      visible: true,
      props: {
        title: 'Studio Picks',
        subtitle: `The pieces ${storeName} makes and ships most — availability shown live, never faked.`,
        limit: 6,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-notes',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: { title: 'Collector Notes', items: template.testimonials },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    buildFaqTeaserSection(template),
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Write to ${storeName}`,
        subtitle: 'Commission questions, availability, studio visits — routed straight to our owner inbox.',
        submitLabel: 'Send Message',
        fields: ['name', 'email', 'subject', 'message'],
        successMessage: 'Thank you! Your message is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}

/** Family `prologue_first` — story-led storefronts (slot-5 family for
 * food-drink and beauty-personal-care, slot-4 for services-bookings-events).
 * Research basis: provenance-first retail — farm-table restaurants, the
 * Aesop journal tradition, studio consultancies that publish their method —
 * shows the narrative converting better than urgency furniture when the
 * product has a making story. The family's identity:
 *   1. the PROLOGUE opens the home page — announcement → editorial_story →
 *      hero. No other family leads with the written story (kinetic_mosaic
 *      leads with the film, lookbook_atelier with the wall, playful_bazaar
 *      with the countdown, the rest with the hero);
 *   2. no countdown_promo, video_showcase or social_wall on any page — the
 *      written word is the proof. The #459 commerce trio (trust bar, FAQ
 *      teaser, newsletter) and the fashion size-guide slot still hold, so
 *      the family stays commerce-complete;
 *   3. `editorial` motion — the quiet fade character, applied to a
 *      chapter-led anatomy: announcement → prologue → hero → trust →
 *      featured → numbers → collections → variety → FAQ teaser → marginalia
 *      → write-to-owner → newsletter close (#459 anatomy holds).
 * Vocabulary: Prologue / Shop / Chapters. */
function buildPrologueFirstHome(
  template: AgencyTemplate,
  storeName: string,
  tagline: string
): PageSection[] {
  return [
    {
      id: 'sec-announcement',
      type: 'announcement_bar',
      variant: 'slim',
      visible: true,
      props: {
        text: template.announcementText,
        ctaLabel: 'Begin the Prologue',
        ctaHref: '#sec-prologue',
      },
      style: {
        backgroundColor: template.theme.palette.primary,
        textColor: template.theme.palette.background,
        paddingY: 'sm',
        align: 'center',
      },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
    },
    {
      id: 'sec-prologue',
      type: 'editorial_story',
      variant: 'image_left',
      visible: true,
      props: {
        eyebrow: template.storyEyebrow,
        title: template.storyTitle,
        body: template.storyBody,
        imageUrl: template.storyImageUrl,
        ctaLabel: 'Read the Full Journal',
        ctaHref: '#about',
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 550 },
    },
    {
      id: 'sec-hero',
      type: 'hero',
      variant: template.heroVariant,
      visible: true,
      props: {
        badge: template.heroBadge,
        headline: template.heroHeadline,
        subheadline: tagline,
        ctaPrimaryLabel: 'Shop the Shelf',
        ctaPrimaryHref: '#featured-products',
        ctaSecondaryLabel: 'Meet the Makers',
        ctaSecondaryHref: '#about',
        imageUrl: template.previewImageUrl,
      },
      style: { paddingY: 'xl', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 550 },
    },
    buildTrustBarSection(template.theme),
    {
      id: 'sec-featured',
      type: 'featured_products',
      variant: 'default',
      visible: true,
      props: {
        title: 'First Chapters',
        subtitle: `The pieces ${storeName} ships most — availability shown live, never faked.`,
        limit: 6,
        showPrice: true,
        showQuickAdd: true,
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-numbers',
      type: 'stats_proof',
      variant: 'grid',
      visible: true,
      props: { items: template.stats },
      style: { paddingY: 'md', align: 'center' },
      animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
    },
    {
      id: 'sec-collections',
      type: 'collections_grid',
      variant: 'bento',
      visible: true,
      props: {
        title: 'The Collections',
        subtitle: 'Collections mirror the journal — every chapter has its own shelf.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
    },
    // Fit-sensitive category: size guide sits right after the collections
    // grid (the family-wide #459 convention, story DNA included).
    ...(template.categoryId === 'fashion-apparel' ? [buildSizeGuideSection()] : []),
    ...(template.extraSection
      ? [template.extraSection]
      : [buildCategoryShowcaseSection(template)]),
    buildFaqTeaserSection(template),
    {
      id: 'sec-marginalia',
      type: 'testimonials',
      variant: 'cards',
      visible: true,
      props: { title: 'From the Margins', items: template.testimonials },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
    },
    {
      id: 'sec-lead-form',
      type: 'lead_contact_form',
      variant: 'card',
      visible: true,
      props: {
        title: `Write to ${storeName}`,
        subtitle: 'Journal questions, batch requests, booking notes — routed straight to our owner inbox.',
        submitLabel: 'Send Message',
        fields: ['name', 'email', 'subject', 'message'],
        successMessage: 'Thank you! Your message is now in our store owner dashboard.',
      },
      style: { paddingY: 'lg', align: 'left' },
      animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
    },
    buildNewsletterSection(),
  ];
}
export interface StorefrontLayoutBlueprint {
  id: StorefrontLayoutId;
  /** Family motion character applied to the instantiated theme (null = keep
   * the template's own preset). Consumed by storefront-motion.ts. */
  animationPreset: StoreTheme['animationPreset'] | null;
  navItems: Array<{ id: string; label: string; href: string }>;
  buildHomeSections: (
    template: AgencyTemplate,
    storeName: string,
    tagline: string
  ) => PageSection[];
}

export const LAYOUT_BLUEPRINTS: Record<StorefrontLayoutId, StorefrontLayoutBlueprint> = {
  catalog: {
    id: 'catalog',
    animationPreset: null,
    navItems: NAV_DEFAULT,
    buildHomeSections: buildCatalogHome,
  },
  editorial_boutique: {
    id: 'editorial_boutique',
    animationPreset: 'editorial',
    navItems: NAV_BOUTIQUE,
    buildHomeSections: buildEditorialBoutiqueHome,
  },
  promo_flash: {
    id: 'promo_flash',
    animationPreset: 'bold',
    navItems: NAV_PROMO,
    buildHomeSections: buildPromoFlashHome,
  },
  service_led: {
    id: 'service_led',
    animationPreset: 'subtle',
    navItems: NAV_SERVICE,
    buildHomeSections: buildServiceLedHome,
  },
  social_proof_first: {
    id: 'social_proof_first',
    animationPreset: 'playful',
    navItems: NAV_SOCIAL,
    buildHomeSections: buildSocialProofFirstHome,
  },
  minimal_mono: {
    id: 'minimal_mono',
    animationPreset: 'subtle',
    navItems: NAV_MINIMAL,
    buildHomeSections: buildMinimalMonoHome,
  },
  luxury_night: {
    id: 'luxury_night',
    animationPreset: 'editorial',
    navItems: NAV_LUXURY,
    buildHomeSections: buildLuxuryNightHome,
  },
  playful_bazaar: {
    id: 'playful_bazaar',
    animationPreset: 'playful',
    navItems: NAV_BAZAAR,
    buildHomeSections: buildPlayfulBazaarHome,
  },
  kinetic_mosaic: {
    id: 'kinetic_mosaic',
    animationPreset: 'bold',
    navItems: NAV_KINETIC,
    buildHomeSections: buildKineticMosaicHome,
  },
  lookbook_atelier: {
    id: 'lookbook_atelier',
    animationPreset: 'editorial',
    navItems: NAV_LOOKBOOK,
    buildHomeSections: buildLookbookAtelierHome,
  },
  prologue_first: {
    id: 'prologue_first',
    animationPreset: 'editorial',
    navItems: NAV_PROLOGUE,
    buildHomeSections: buildPrologueFirstHome,
  },
};

/* ============================================================================
 * SECONDARY-PAGE DNA (2026-12-20 05:49: "you're using one
 * single page to put everything on the templates").
 *
 * Before this block, every one of the 39 templates instantiated the SAME
 * thin secondary pages: about = story + stats (2 sections), faq = one
 * accordion, contact = one form, policies = one rich_text — identical for a
 * fashion boutique and an auto-parts store, while home carried all the
 * family DNA. The multi-page AST (up to 20 pages) and the real
 * /store/[slug]/[page] routing existed; the templates simply never used
 * them. These builders give each layout family its own secondary-page
 * anatomy, exactly like the home blueprints above:
 *
 *   - every section type/variant already renders (no schema/renderer change)
 *   - content comes from the template's own fields (story*, stats, faqs,
 *     testimonials, announcement) or the category copy tables — the same
 *     anti-slop discipline the social-wall captions follow: no fabricated
 *     social proof, no invented claims
 *   - the #459 commerce anatomy gates keep holding on home, untouched
 *   - anchors only use shapes resolveStorefrontNavAction resolves
 * ==========================================================================*/

/** About-page anatomy per family. Each ends with the stats rail (the one
 * section every family shares) so no page feels unfinished, but the story
 * vehicle differs the way real agency sites differ. */
function buildAboutSections(
  layoutId: StorefrontLayoutId,
  template: AgencyTemplate,
  storeName: string
): PageSection[] {
  const storySection: PageSection = {
    id: 'sec-about-story',
    type: 'editorial_story',
    variant: layoutId === 'editorial_boutique' ? 'image_left' : 'image_right',
    visible: true,
    props: {
      eyebrow: template.storyEyebrow,
      title: template.storyTitle,
      body: template.storyBody,
      imageUrl: template.storyImageUrl,
    },
    style: { paddingY: 'xl', align: 'left' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
  };
  const statsSection: PageSection = {
    id: 'sec-about-stats',
    type: 'stats_proof',
    variant: 'grid',
    visible: true,
    props: { items: template.stats },
    style: { paddingY: 'md', align: 'center' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
  };

  switch (layoutId) {
    case 'editorial_boutique':
      // Atelier DNA: story → lookbook gallery → customer voices → stats.
      return [
        storySection,
        buildCategoryShowcaseSection(template),
        {
          id: 'sec-about-voices',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'What Our Clients Say', items: template.testimonials },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
        },
        statsSection,
      ];
    case 'catalog':
      // Catalog DNA: story → collections grid → stats (browse-forward).
      return [
        storySection,
        {
          id: 'sec-about-collections',
          type: 'collections_grid',
          variant: 'bento',
          visible: true,
          props: {
            title: 'What We Stock',
            subtitle: 'The product lines behind the story — browse by collection.',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
        statsSection,
      ];
    case 'promo_flash':
      // Promo DNA: story → community wall → stats (momentum + energy).
      return [storySection, buildSocialWallSection(template), statsSection];
    case 'service_led':
      // Service DNA: story → booking CTA → stats (book-forward).
      return [
        storySection,
        {
          id: 'sec-about-booking',
          type: 'service_booking_cta',
          variant: 'banner',
          visible: true,
          props: {
            eyebrow: 'Work With Us',
            title: `Book a Session with ${storeName}`,
            body: 'Appointments, consultations and bespoke requests — request a slot and the owner confirms in Store Chat.',
            ctaLabel: 'Browse Bookable Services',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
        statsSection,
      ];
    case 'social_proof_first':
      // Proof DNA: story → testimonials FIRST → gallery → stats.
      return [
        storySection,
        {
          id: 'sec-about-voices',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'Verified Customer Voices', items: template.testimonials },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
        },
        buildCategoryShowcaseSection(template),
        statsSection,
      ];
    case 'minimal_mono':
      // Minimal DNA: story → wall → stats. No voices block — the wall and
      // the numbers say everything the studio wants to say.
      return [storySection, buildCategoryShowcaseSection(template), statsSection];
    case 'luxury_night':
      // Vault DNA: house numbers lead, story explains, gallery shows, client
      // notes close — the only family that opens its about page with stats.
      return [
        statsSection,
        storySection,
        buildCategoryShowcaseSection(template),
        {
          id: 'sec-about-voices',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'Private Client Notes', items: template.testimonials },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 500 },
        },
      ];
    case 'playful_bazaar':
      // Bazaar DNA: story → wall → restock banner → stats — market energy
      // survives the About page.
      return [
        storySection,
        buildCategoryShowcaseSection(template),
        {
          id: 'sec-about-countdown',
          type: 'countdown_promo',
          variant: 'banner',
          visible: true,
          props: {
            badge: 'Market Day',
            title: `The ${storeName} stalls never sit still`,
            body: 'Stalls rotate weekly — see what just landed and what returns next rotation.',
            ctaLabel: 'Walk the Market',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'zoom', hoverEffect: 'lift', durationMs: 450 },
        },
        statsSection,
      ];
    case 'kinetic_mosaic':
      // Film DNA: story → the film room → owner voices → stats. The film
      // embed is the same seller-authored surface as the home one — honest
      // placeholder until the seller drops their reel in.
      return [
        storySection,
        {
          id: 'sec-about-film',
          type: 'video_showcase',
          variant: 'feature',
          visible: true,
          props: {
            eyebrow: 'The Film Room',
            title: `How ${storeName} Works`,
            subtitle: 'Builds, sessions and bench tests on camera — the work as it actually happens.',
            videoUrl: '',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
        },
        {
          id: 'sec-about-voices',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'From the Comments', items: template.testimonials },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
        },
        statsSection,
      ];
    case 'lookbook_atelier':
      // Gallery DNA: the archive wall leads, the story explains, the stats
      // close — the about page is a second hang, not a sales pitch. The
      // image_gallery-first sequence keeps every about signature unique.
      return [
        buildLookbookWallSection(
          template,
          'sec-about-plates',
          `The ${storeName} Archive`,
          'Plates from the studio floor — photographed as the work is, kept as it ships.'
        ),
        storySection,
        statsSection,
      ];
    case 'prologue_first':
      // Story DNA: the about page is the journal's front matter — the story
      // leads, the field-notes wall follows, the reading note explains, the
      // numbers close. (editorial_story → image_gallery → rich_text →
      // stats_proof is a sequence no other family ships — minimal_mono's
      // story → gallery → stats lacked the ledger note.)
      return [
        storySection,
        buildLookbookWallSection(
          template,
          'sec-about-notes',
          `Field Notes — ${storeName}`,
          'Chapters from the practice: process, place and the hands behind the work.'
        ),
        {
          id: 'sec-about-note',
          type: 'rich_text',
          variant: 'default',
          visible: true,
          props: {
            title: 'How the Journal Works',
            paragraphs: [
              'The journal is written by the owner — every chapter covers one stretch of the practice, from sourcing and making to the shelf.',
              'The numbers rail closes the page: only the figures the studio and the platform actually stand behind.',
            ],
          },
          style: { paddingY: 'md', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
        },
        statsSection,
      ];

  }
}

/** FAQ-page anatomy per family: the accordion always carries the real FAQ
 * content; families differ in what frames it. */
function buildFaqSections(
  layoutId: StorefrontLayoutId,
  template: AgencyTemplate,
  storeName: string
): PageSection[] {
  const accordionSection: PageSection = {
    id: 'sec-faq-main',
    type: 'faq_accordion',
    variant: 'default',
    visible: true,
    props: { title: 'Frequently Asked Questions', items: template.faqs },
    style: { paddingY: 'xl', align: 'left' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
  };
  const contactFormSection: PageSection = {
    id: 'sec-faq-contact',
    type: 'lead_contact_form',
    variant: 'compact',
    visible: true,
    props: {
      title: `Still Have a Question?`,
      subtitle: `Ask ${storeName} directly — the owner answers every message.`,
      submitLabel: 'Send Question',
      fields: ['name', 'email', 'message'],
      successMessage: 'Thank you! Your question is with our team.',
    },
    style: { paddingY: 'lg', align: 'left' },
    animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
  };

  switch (layoutId) {
    case 'service_led':
      // Service buyers need the booking path right after answers.
      return [
        accordionSection,
        {
          id: 'sec-faq-booking',
          type: 'service_booking_cta',
          variant: 'banner',
          visible: true,
          props: {
            eyebrow: 'Ready When You Are',
            title: 'Prefer to Ask in Person?',
            body: 'Book a consultation and bring your questions — first impressions are free.',
            ctaLabel: 'Browse Bookable Services',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'editorial_boutique':
      // Answer → newsletter capture: the boutique closes pages with the list.
      return [accordionSection, buildNewsletterSection()];
    case 'promo_flash':
      // Answer → announcement strip: the promo family re-injects its live
      // offer (the announcement text is the template's own field), then the
      // accordion so the offer reads as a banner, not a buried footer.
      return [
        {
          id: 'sec-faq-announcement',
          type: 'announcement_bar',
          variant: 'slim',
          visible: true,
          props: {
            text: template.announcementText,
            ctaLabel: 'Back to Shop',
            ctaHref: '#featured-products',
          },
          style: {
            backgroundColor: template.theme.palette.primary,
            textColor: '#FFFFFF',
            paddingY: 'sm',
            align: 'center',
          },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
        },
        accordionSection,
      ];
    case 'catalog':
      // Answer → collections: the catalog family keeps browsing one click
      // away from every page (its about page does the same).
      return [
        accordionSection,
        {
          id: 'sec-faq-collections',
          type: 'collections_grid',
          variant: 'bento',
          visible: true,
          props: {
            title: 'Answers in the Aisles',
            subtitle: 'Most questions resolve faster browsing the collection that raised them.',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'social_proof_first':
      // Answer → direct line: the proof family routes unanswered questions
      // to the owner, not a dead end.
      return [accordionSection, contactFormSection];
    case 'minimal_mono':
      // Minimal DNA: answer → the numbers. No chatter after the accordion —
      // the stats rail closes the page the way it closes the studio voice.
      return [
        accordionSection,
        {
          id: 'sec-faq-stats',
          type: 'stats_proof',
          variant: 'grid',
          visible: true,
          props: { items: template.stats },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
        },
      ];
    case 'luxury_night':
      // Vault DNA: answer → the vault. Browsing is the follow-up question.
      return [accordionSection, buildCategoryShowcaseSection(template)];
    case 'playful_bazaar':
      // Bazaar DNA: answer → back to the stalls. The restock banner is the
      // family's signature close (honest rotation copy, never a fake clock).
      return [
        accordionSection,
        {
          id: 'sec-faq-countdown',
          type: 'countdown_promo',
          variant: 'banner',
          visible: true,
          props: {
            badge: 'Market Day',
            title: 'Back to the Stalls',
            body: 'Most answers live on the stall cards — the current rotation is one click away.',
            ctaLabel: 'Walk the Market',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'zoom', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'kinetic_mosaic':
      // Answer → the live strip: the film family answers first, then closes
      // with the template's own announcement bar (energy to the end, the
      // inverse of promo_flash which opens with it).
      return [
        accordionSection,
        {
          id: 'sec-faq-announcement',
          type: 'announcement_bar',
          variant: 'slim',
          visible: true,
          props: {
            text: template.announcementText,
            ctaLabel: 'Shop the Line',
            ctaHref: '#featured-products',
          },
          style: {
            backgroundColor: template.theme.palette.primary,
            textColor: template.theme.palette.background,
            paddingY: 'sm',
            align: 'center',
          },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
        },
      ];
    case 'lookbook_atelier':
      // Answer → the curatorial note: the gallery family closes its FAQ with
      // the studio's own story voice instead of urgency furniture or another
      // commerce rail. (faq_accordion → editorial_story is a sequence no
      // other family ships.)
      return [
        accordionSection,
        {
          id: 'sec-faq-story',
          type: 'editorial_story',
          variant: 'image_right',
          visible: true,
          props: {
            eyebrow: template.storyEyebrow,
            title: template.storyTitle,
            body: template.storyBody,
            imageUrl: template.storyImageUrl,
            ctaLabel: 'Read Full Story',
            ctaHref: '#about',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
        },
      ];
    case 'prologue_first':
      // Story DNA: answers first, then the reader notes — voices close the
      // FAQ instead of another commerce rail. (faq_accordion → testimonials
      // is a sequence no other family ships.)
      return [
        accordionSection,
        {
          id: 'sec-faq-notes',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'Reader Notes', items: template.testimonials },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
        },
      ];

  }
}

/** Contact-page anatomy per family. The lead form is always present (it is
 * the page's job); families differ in the trust-building frame around it. */
function buildContactSections(
  layoutId: StorefrontLayoutId,
  template: AgencyTemplate,
  storeName: string
): PageSection[] {
  const formSection: PageSection = {
    id: 'sec-contact-main',
    type: 'lead_contact_form',
    variant: layoutId === 'editorial_boutique' ? 'split' : 'default',
    visible: true,
    props: {
      title: `Get in Touch with ${storeName}`,
      subtitle: 'Reach our team for order support, bespoke requests, or wholesale quotes.',
      submitLabel: 'Submit Message',
      fields: ['name', 'email', 'phone', 'subject', 'message'],
      successMessage: 'Thank you! Your inquiry has been delivered to our team.',
    },
    style: { paddingY: 'xl', align: 'left' },
    animation: { entrance: 'slide_up', hoverEffect: 'none', durationMs: 450 },
  };

  switch (layoutId) {
    case 'social_proof_first':
      // Proof before pitch: voices, then the form.
      return [
        {
          id: 'sec-contact-voices',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'Talk to Owners Who Already Did', items: template.testimonials },
          style: { paddingY: 'md', align: 'left' },
          animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 400 },
        },
        formSection,
      ];
    case 'editorial_boutique':
      // Boutique: a gallery strip of the work, then the form.
      return [buildCategoryShowcaseSection(template), formSection];
    case 'catalog':
      // Catalog: announcement + form (the human answer to the browse flow).
      return [
        {
          id: 'sec-contact-announcement',
          type: 'announcement_bar',
          variant: 'slim',
          visible: true,
          props: {
            text: template.announcementText,
            ctaLabel: 'Back to Shop',
            ctaHref: '#featured-products',
          },
          style: {
            backgroundColor: template.theme.palette.primary,
            textColor: '#FFFFFF',
            paddingY: 'sm',
            align: 'center',
          },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
        },
        formSection,
      ];
    case 'promo_flash':
      // Promo: form + newsletter capture (momentum to the end).
      return [formSection, buildNewsletterSection()];
    case 'service_led':
      // Service: form + booking CTA (two ways to reach the owner).
      return [
        formSection,
        {
          id: 'sec-contact-booking',
          type: 'service_booking_cta',
          variant: 'banner',
          visible: true,
          props: {
            eyebrow: 'Or Skip the Form',
            title: 'Book Directly on the Calendar',
            body: 'Pick a service slot and confirm in Store Chat — no back-and-forth needed.',
            ctaLabel: 'Browse Bookable Services',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'minimal_mono':
      // Minimal DNA: the studio voice first, then the form — context before
      // the ask.
      return [
        {
          id: 'sec-contact-story',
          type: 'editorial_story',
          variant: 'image_right',
          visible: true,
          props: {
            eyebrow: template.storyEyebrow,
            title: template.storyTitle,
            body: template.storyBody,
            imageUrl: template.storyImageUrl,
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
        },
        formSection,
      ];
    case 'luxury_night':
      // Vault DNA: form first (concierge is the point), gallery after.
      return [formSection, buildCategoryShowcaseSection(template)];
    case 'playful_bazaar':
      // Bazaar DNA: form + the restock banner — energy carries the page out.
      return [
        formSection,
        {
          id: 'sec-contact-countdown',
          type: 'countdown_promo',
          variant: 'banner',
          visible: true,
          props: {
            badge: 'Market Day',
            title: 'While You Are Here',
            body: 'The stalls just turned over — see what landed this rotation before you go.',
            ctaLabel: 'Walk the Market',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'zoom', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'kinetic_mosaic':
      // Film family: see the work first, then reach the owner — the film
      // room replaces the trust rail other families lead with.
      return [
        {
          id: 'sec-contact-film',
          type: 'video_showcase',
          variant: 'feature',
          visible: true,
          props: {
            eyebrow: 'Watch First',
            title: `The ${storeName} Reel`,
            subtitle: 'Two minutes of the actual work — then the form below goes straight to the owner.',
            videoUrl: '',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
        },
        formSection,
      ];
    case 'lookbook_atelier':
      // Gallery family: see the plates, read the studio note, then write —
      // image_gallery → rich_text → lead_contact_form is a sequence no other
      // family ships, and it keeps the page's job (the form) last.
      return [
        buildLookbookWallSection(
          template,
          'sec-contact-plates',
          `Visit ${storeName}`,
          'Plates from the current hang — then the form below goes straight to the studio.'
        ),
        {
          id: 'sec-contact-note',
          type: 'rich_text',
          variant: 'default',
          visible: true,
          props: {
            title: 'Studio Note',
            paragraphs: [
              'Replies come from the owner, not a ticket queue — commission questions, availability and studio visits all get personal answers.',
              'Shipping is quoted per piece before payment; nothing ships until the packing plan is agreed.',
            ],
          },
          style: { paddingY: 'md', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
        },
        formSection,
      ];
    case 'prologue_first':
      // Story DNA: the form is the chapter's end — the owner's reply promise
      // closes with the numbers rail. (lead_contact_form → stats_proof is a
      // sequence no other family ships.)
      return [
        formSection,
        {
          id: 'sec-contact-numbers',
          type: 'stats_proof',
          variant: 'grid',
          visible: true,
          props: { items: template.stats },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
        },
      ];

  }
}

/** Policies-page anatomy per family: the honest policy text always leads;
 * families differ in the closing rail. */
function buildPoliciesSections(
  layoutId: StorefrontLayoutId,
  template: AgencyTemplate,
  storeName: string
): PageSection[] {
  const policySection: PageSection = {
    id: 'sec-policies-main',
    type: 'rich_text',
    variant: 'default',
    visible: true,
    props: {
      title: `${storeName} Store Policies`,
      paragraphs: [
        'Fulfillment & Shipping: Orders dispatch on business days with automated tracking notifications. Digital downloads unlock instantly upon confirmation.',
        'Returns & Refunds: Eligible unused items may be returned within 14 days from your Orders page.',
        'Direct Escalation: Open Store Chat anytime to speak directly with our store owner.',
      ],
    },
    style: { paddingY: 'xl', align: 'left' },
    animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
  };

  switch (layoutId) {
    case 'editorial_boutique':
      // Boutique closes with the newsletter capture.
      return [policySection, buildNewsletterSection()];
    case 'promo_flash':
      // Promo re-injects its live offer as the closing strip — the policy
      // page is where hesitant buyers land, exactly where the banner belongs.
      return [
        policySection,
        {
          id: 'sec-policies-announcement',
          type: 'announcement_bar',
          variant: 'slim',
          visible: true,
          props: {
            text: template.announcementText,
            ctaLabel: 'Back to Shop',
            ctaHref: '#featured-products',
          },
          style: {
            backgroundColor: template.theme.palette.primary,
            textColor: '#FFFFFF',
            paddingY: 'sm',
            align: 'center',
          },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 300 },
        },
      ];
    case 'service_led':
      // Service family points policy disputes at the booking path.
      return [
        policySection,
        {
          id: 'sec-policies-booking',
          type: 'service_booking_cta',
          variant: 'banner',
          visible: true,
          props: {
            eyebrow: 'Questions on a Policy?',
            title: 'Walk Through It with the Owner',
            body: 'Book a quick call — we clarify terms before you commit, never after.',
            ctaLabel: 'Browse Bookable Services',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'catalog':
      // Catalog keeps browsing one click away: collections rail closes.
      return [
        policySection,
        {
          id: 'sec-policies-collections',
          type: 'collections_grid',
          variant: 'bento',
          visible: true,
          props: {
            title: 'Shop With the Terms in Mind',
            subtitle: 'Collections are one click away — policies apply per product line.',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'social_proof_first':
      // Proof family closes with the community wall.
      return [policySection, buildSocialWallSection(template)];
    case 'minimal_mono':
      // Minimal DNA: terms, then the wall of work — nothing else needed.
      return [policySection, buildCategoryShowcaseSection(template)];
    case 'luxury_night':
      // Vault DNA: terms, then the house numbers — guarantees in writing.
      return [
        policySection,
        {
          id: 'sec-policies-stats',
          type: 'stats_proof',
          variant: 'grid',
          visible: true,
          props: { items: template.stats },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
        },
      ];
    case 'playful_bazaar':
      // Bazaar DNA: terms, then the restock banner — the market stays open.
      return [
        policySection,
        {
          id: 'sec-policies-countdown',
          type: 'countdown_promo',
          variant: 'banner',
          visible: true,
          props: {
            badge: 'Market Day',
            title: 'Terms Read, Market Open',
            body: 'The stalls keep their rotation notes public — see what is on the shelf right now.',
            ctaLabel: 'Walk the Market',
            ctaHref: '#featured-products',
          },
          style: { paddingY: 'md', align: 'center' },
          animation: { entrance: 'zoom', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'kinetic_mosaic':
      // Film family closes with owner voices: reviews that talk about how
      // the owner settles things — the human proof behind the policy text.
      // (stats_proof is the wave's luxury_night policies closer; the film
      // family's distinct sequence keeps every policies signature unique.)
      return [
        policySection,
        {
          id: 'sec-policies-voices',
          type: 'testimonials',
          variant: 'cards',
          visible: true,
          props: { title: 'How We Settle It', items: template.testimonials },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'stagger', hoverEffect: 'lift', durationMs: 450 },
        },
      ];
    case 'lookbook_atelier':
      // Policy letter, then the studio's voice: the gallery family closes
      // policies with the story every other page already leads with — the
      // record stays human, not only legal text. (rich_text → editorial_story
      // keeps the policies signature unique across all 10 families.)
      return [
        policySection,
        {
          id: 'sec-policies-story',
          type: 'editorial_story',
          variant: 'image_right',
          visible: true,
          props: {
            eyebrow: template.storyEyebrow,
            title: template.storyTitle,
            body: template.storyBody,
            imageUrl: template.storyImageUrl,
            ctaLabel: 'Read Full Story',
            ctaHref: '#about',
          },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 500 },
        },
      ];
    case 'prologue_first':
      // Story DNA: the policy letter, then the straight answers — the journal
      // family settles terms with transparency, not urgency. (rich_text →
      // faq_accordion keeps the policies signature unique across all 11
      // families.)
      return [
        policySection,
        {
          id: 'sec-policies-answers',
          type: 'faq_accordion',
          variant: 'default',
          visible: true,
          props: { title: 'Terms, Answered', items: template.faqs },
          style: { paddingY: 'lg', align: 'left' },
          animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
        },
      ];

  }
}

export function instantiateTemplateAst(
  template: AgencyTemplate,
  opts: { storeName: string; tagline?: string }
): PageBuilderAST {
  const storeName = opts.storeName.trim() || template.name;
  const tagline = opts.tagline?.trim() || template.heroSubheadline;
  const blueprint = LAYOUT_BLUEPRINTS[template.layoutId];
  const homeSections = blueprint.buildHomeSections(template, storeName, tagline);
  const theme = JSON.parse(JSON.stringify(template.theme)) as StoreTheme;
  if (blueprint.animationPreset) theme.animationPreset = blueprint.animationPreset;

  return {
    version: 1,
    templateId: template.id,
    theme,
    header: {
      logoText: storeName,
      navItems: blueprint.navItems,
      showSearch: true,
      showCart: true,
      showChat: true,
      sticky: true,
      variant: template.defaultHeaderVariant,
    },
    footer: {
      columns: [
        {
          id: 'col-shop',
          title: 'Storefront',
          links: [
            { label: 'Home', href: '#home' },
            { label: 'Featured Catalog', href: '#featured-products' },
            { label: 'About Us', href: '#about' },
          ],
        },
        {
          id: 'col-care',
          title: 'Support & Policies',
          links: [
            { label: 'FAQ', href: '#faq' },
            { label: 'Contact', href: '#contact' },
            { label: 'Store Policies', href: '#policies' },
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
        seo: { title: storeName, description: tagline, ogImage: template.previewImageUrl },
        sections: homeSections,
      },
      {
        slug: 'about',
        title: 'About',
        seo: { title: `About | ${storeName}`, description: template.storyBody, ogImage: template.storyImageUrl },
        sections: buildAboutSections(template.layoutId, template, storeName),
      },
      {
        slug: 'faq',
        title: 'FAQ',
        seo: { title: `FAQ | ${storeName}`, description: `Frequently asked questions for ${storeName}` },
        sections: buildFaqSections(template.layoutId, template, storeName),
      },
      {
        slug: 'contact',
        title: 'Contact',
        seo: { title: `Contact | ${storeName}`, description: `Contact ${storeName}` },
        sections: buildContactSections(template.layoutId, template, storeName),
      },
      {
        slug: 'policies',
        title: 'Policies',
        seo: { title: `Policies | ${storeName}`, description: `Shipping, returns & privacy policies for ${storeName}` },
        sections: buildPoliciesSections(template.layoutId, template, storeName),
      },
    ],
  };
}
