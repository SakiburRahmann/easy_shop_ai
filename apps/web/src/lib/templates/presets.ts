import {
  BUSINESS_TAXONOMY,
  type PageBuilderAST,
  type PageSection,
  type StoreTheme,
} from '@easyshop/shared';

export interface AgencyTemplate {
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
        accent: '#E11D48',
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
        accent: '#D97706',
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
        accent: '#D97706',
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
        accent: '#0EA5E9',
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
        accent: '#10B981',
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
        accent: '#0D9488',
        background: '#F5F7F5',
        surface: '#FFFFFF',
        text: '#0F172A',
        muted: '#64748B',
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
        accent: '#D97706',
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
        accent: '#EA580C',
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
        accent: '#0D9488',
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
        accent: '#EA580C',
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
        accent: '#0284C7',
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
        accent: '#D97706',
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
];

export function instantiateTemplateAst(
  template: AgencyTemplate,
  opts: { storeName: string; tagline?: string }
): PageBuilderAST {
  const storeName = opts.storeName.trim() || template.name;
  const tagline = opts.tagline?.trim() || template.heroSubheadline;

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
    ...(template.extraSection ? [template.extraSection] : []),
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
  ];

  return {
    version: 1,
    templateId: template.id,
    theme: JSON.parse(JSON.stringify(template.theme)) as StoreTheme,
    header: {
      logoText: storeName,
      navItems: [
        { id: 'nav-home', label: 'Home', href: '#home' },
        { id: 'nav-shop', label: 'Catalog', href: '#featured-products' },
        { id: 'nav-about', label: 'About', href: '#about' },
        { id: 'nav-faq', label: 'FAQ', href: '#faq' },
        { id: 'nav-contact', label: 'Contact', href: '#contact' },
      ],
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
        sections: [
          {
            id: 'sec-about-hero',
            type: 'editorial_story',
            variant: 'image_left',
            visible: true,
            props: {
              eyebrow: template.storyEyebrow,
              title: template.storyTitle,
              body: template.storyBody,
              imageUrl: template.storyImageUrl,
            },
            style: { paddingY: 'xl', align: 'left' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 450 },
          },
          {
            id: 'sec-about-stats',
            type: 'stats_proof',
            variant: 'grid',
            visible: true,
            props: { items: template.stats },
            style: { paddingY: 'md', align: 'center' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
          },
        ],
      },
      {
        slug: 'faq',
        title: 'FAQ',
        seo: { title: `FAQ | ${storeName}`, description: `Frequently asked questions for ${storeName}` },
        sections: [
          {
            id: 'sec-faq-main',
            type: 'faq_accordion',
            variant: 'default',
            visible: true,
            props: {
              title: `Frequently Asked Questions`,
              items: template.faqs,
            },
            style: { paddingY: 'xl', align: 'left' },
            animation: { entrance: 'fade', hoverEffect: 'none', durationMs: 400 },
          },
        ],
      },
      {
        slug: 'contact',
        title: 'Contact',
        seo: { title: `Contact | ${storeName}`, description: `Contact ${storeName}` },
        sections: [
          {
            id: 'sec-contact-main',
            type: 'lead_contact_form',
            variant: 'split',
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
          },
        ],
      },
      {
        slug: 'policies',
        title: 'Policies',
        seo: { title: `Policies | ${storeName}`, description: `Shipping, returns & privacy policies for ${storeName}` },
        sections: [
          {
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
          },
        ],
      },
    ],
  };
}
