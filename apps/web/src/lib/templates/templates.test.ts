import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_TAXONOMY,
  PageBuilderASTSchema,
  SIZE_GUIDE_MAX_COLS,
  SIZE_GUIDE_MAX_ROWS,
  parseSizeGuideTable,
  parseSocialWallLinks,
  parseSocialWallPosts,
} from '@easyshop/shared';
import {
  AGENCY_TEMPLATES,
  STOREFRONT_LAYOUT_IDS,
  getTemplatesForCategory,
  instantiateTemplateAst,
  type AgencyTemplate,
  type StorefrontLayoutId,
} from './index';

describe('57 Agency Templates across all 13 PRD business categories (02:58 wave + kinetic_mosaic film-led family + lookbook_atelier gallery-led family + prologue_first story-led family)', () => {
  it('provides >= 3 distinct templates for every one of the 13 categories and matches every subcategory', () => {
    // 39 original templates + 9 expansion-wave templates (slot 3 in nine
    // categories) + 3 kinetic_mosaic film-led templates (slot 4 in
    // electronics-tech, slot 3 in health-fitness + automotive-transport)
    // + 3 lookbook_atelier gallery-led templates (slot 5 in fashion-apparel
    // and home-living, slot 4 in art-crafts-media)
    // + 3 prologue_first story-led templates (slot 5 in food-drink and
    // beauty-personal-care, slot 4 in services-bookings-events) = 57.
    assert.equal(AGENCY_TEMPLATES.length, 57);
    for (const category of BUSINESS_TAXONOMY) {
      const catTemplates = getTemplatesForCategory(category.id);
      assert.ok(
        catTemplates.length >= 3,
        `Category ${category.id} expected >= 3 templates, got ${catTemplates.length}`
      );
      for (const sub of category.subcategories) {
        const subTemplates = getTemplatesForCategory(category.id, sub.id);
        assert.ok(
          subTemplates.length >= 1,
          `Subcategory ${category.id}/${sub.id} expected >= 1 template`
        );
      }
    }
  });

  it('keeps template ids unique and design languages differentiated (anti-slop sameness gate)', () => {
    const ids = new Set(AGENCY_TEMPLATES.map((t) => t.id));
    assert.equal(ids.size, AGENCY_TEMPLATES.length, 'template ids must be unique');
    for (const category of BUSINESS_TAXONOMY) {
      const catTemplates = getTemplatesForCategory(category.id);
      const designSignatures = new Set(
        catTemplates.map((t) => `${t.theme.palette.accent}|${t.theme.typography.displayFont}|${t.heroVariant}`)
      );
      assert.equal(
        designSignatures.size,
        catTemplates.length,
        `Category ${category.id} templates must differ in accent/typography/hero layout`
      );
    }
  });

  it('instantiates valid PageBuilderAST JSON passing Zod schema for all 57 templates', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      const ast = instantiateTemplateAst(tpl, {
        storeName: `Demo ${tpl.name}`,
        tagline: 'Verified schema run',
      });
      const parsed = PageBuilderASTSchema.safeParse(ast);
      assert.equal(
        parsed.success,
        true,
        `Template ${tpl.id} failed PageBuilderASTSchema: ${
          parsed.success ? '' : JSON.stringify(parsed.error.issues)
        }`
      );
      assert.equal(ast.pages.length, 5);
    }
  });
});

describe('commerce-essential home composition (2026-12-18 18:54Z/18:57Z)', () => {
  const homes = AGENCY_TEMPLATES.map((tpl) => ({
    tpl,
    home: instantiateTemplateAst(tpl, { storeName: `Demo ${tpl.name}` }).pages[0]!,
  }));

  const TRUST_LABELS = new Set([
    'Hassle-Free Returns',
    'Secure Platform Checkout',
    'Store Chat With the Owner',
    'Order Tracking Updates',
  ]);

  it('places the commerce-essential trio on every home: trust bar below the hero, FAQ teaser, newsletter capture', () => {
    for (const { tpl, home } of homes) {
      const types = home.sections.map((s) => s.type);
      const trustIdx = home.sections.findIndex((s) => s.id === 'sec-trust-bar');
      const heroIdx = home.sections.findIndex((s) => s.type === 'hero');
      const featuredIdx = home.sections.findIndex((s) => s.type === 'featured_products');
      assert.ok(trustIdx >= 0, `${tpl.id} missing the trust bar`);
      assert.ok(
        trustIdx === heroIdx + 1 && trustIdx < featuredIdx,
        `${tpl.id} trust bar must sit immediately below the hero (2026 checklist anatomy)`
      );
      assert.ok(home.sections.some((s) => s.id === 'sec-faq-teaser'), `${tpl.id} missing the on-home FAQ teaser`);
      assert.ok(
        types[types.length - 1] === 'newsletter_banner',
        `${tpl.id} newsletter capture must close the page before the footer`
      );
      const trust = home.sections.find((s) => s.id === 'sec-trust-bar')!;
      const items = trust.props.items as Array<{ value: string; label: string }>;
      assert.equal(items.length, 4);
      for (const item of items) {
        assert.ok(
          TRUST_LABELS.has(item.label),
          `${tpl.id} trust bar carries a fabricated claim: ${item.label}`
        );
      }
    }
  });

  it('keeps the FAQ teaser honest: only questions the template itself ships, never fabricated Q&A', () => {
    for (const { tpl, home } of homes) {
      const teaser = home.sections.find((s) => s.id === 'sec-faq-teaser')!;
      const items = teaser.props.items as Array<{ question: string; answer: string }>;
      assert.ok(items.length >= 1 && items.length <= 3);
      const shippedQuestions = new Set(tpl.faqs.map((f) => f.question));
      for (const item of items) {
        assert.ok(
          shippedQuestions.has(item.question),
          `${tpl.id} FAQ teaser invented a question the template does not ship`
        );
      }
    }
  });

  it('breaks the single-skeleton sameness: every home carries a variety slot, slots differ across the catalog, category copy is flavored', () => {
    // Within a category the three templates intentionally share the niche and
    // already differ by the design-language gate above (accent/typography/hero).
    // The sameness to avoid was the ONE fixed 8-section skeleton every
    // template rendered — so the gate pins: a variety slot on every home, more
    // than one slot composition across the catalog, and per-category flavor.
    const slotTypeByCategory = new Map<string, Set<string>>();
    const slotTitleByCategory = new Map<string, Set<string>>();
    for (const { tpl, home } of homes) {
      const slot = home.sections.find(
        (s) => s.id === 'sec-category-showcase' || (tpl.extraSection != null && s.id === tpl.extraSection.id)
      );
      assert.ok(slot, `${tpl.id} home has no variety slot (neither extraSection nor category showcase)`);
      const types = slotTypeByCategory.get(tpl.categoryId) ?? new Set<string>();
      types.add(slot!.type);
      slotTypeByCategory.set(tpl.categoryId, types);
      if (slot!.props.title) {
        const titles = slotTitleByCategory.get(tpl.categoryId) ?? new Set<string>();
        titles.add(String(slot!.props.title));
        slotTitleByCategory.set(tpl.categoryId, titles);
      }
    }
    const slotTypes = new Set([...slotTypeByCategory.values()].flatMap((s) => [...s]));
    assert.ok(
      slotTypes.size >= 2,
      `every category got the same filler slot (${[...slotTypes].join(',')}) — structural variety is required`
    );
    // Services commerce is appointments, not carts: their slot is a booking CTA.
    assert.ok(
      slotTypeByCategory.get('services-bookings-events')?.has('service_booking_cta'),
      'services-bookings-events must compose the booking CTA slot'
    );
    // Category flavor: galleries must not all share one title.
    const galleryTitles = new Set(
      [...slotTitleByCategory.entries()]
        .filter(([cat]) => cat !== 'services-bookings-events')
        .flatMap(([, titles]) => [...titles])
    );
    assert.ok(
      galleryTitles.size >= 10,
      `gallery flavor collapsed to ${galleryTitles.size} titles across categories`
    );
    for (const { tpl, home } of homes) {
      if (tpl.categoryId === 'services-bookings-events' && !tpl.extraSection) {
        const showcase = home.sections.find((s) => s.id === 'sec-category-showcase');
        assert.ok(showcase, `${tpl.id} services template missing the booking showcase`);
        assert.equal(showcase!.type, 'service_booking_cta');
      }
    }
  });

  it('never fabricates: auto-composed sections carry no discount code and galleries reuse only shipping image URLs', () => {
    const shippingUrls = new Set<string>();
    for (const tpl of AGENCY_TEMPLATES) {
      shippingUrls.add(tpl.previewImageUrl);
      shippingUrls.add(tpl.storyImageUrl);
    }
    for (const { tpl, home } of homes) {
      for (const section of home.sections) {
        const autoComposed = ['sec-trust-bar', 'sec-category-showcase', 'sec-faq-teaser', 'sec-newsletter'].includes(
          section.id
        );
        if (autoComposed) {
          assert.equal(
            section.props.code,
            undefined,
            `${tpl.id} auto-composed section fabricates a discount code (${section.type}) — the nudge_discount_code class`
          );
        }
        if (section.id === 'sec-category-showcase' && section.type === 'image_gallery') {
          const images = section.props.images as string[] | undefined;
          assert.ok(Array.isArray(images), `${tpl.id} showcase gallery missing its images array`);
          assert.ok(images.length >= 2, `${tpl.id} showcase gallery below the 2-image floor`);
          for (const url of images) {
            assert.ok(shippingUrls.has(url), `${tpl.id} gallery ships an image URL no template already uses`);
          }
        }
      }
    }
  });

  it('keeps every nav/CTA anchor resolvable: page slug, section id, or the featured-products DOM alias', () => {
    for (const { tpl } of homes) {
      const ast = instantiateTemplateAst(tpl, { storeName: `Demo ${tpl.name}` });
      const slugs = new Set(ast.pages.map((p) => p.slug));
      const sectionIds = new Set<string>();
      for (const page of ast.pages) {
        for (const section of page.sections) sectionIds.add(section.id);
      }
      // The web renderer special-cases the featured_products wrapper id.
      const resolvable = (href: string) =>
        href.startsWith('#') &&
        (slugs.has(href.slice(1)) ||
          sectionIds.has(href.slice(1)) ||
          href.slice(1) === 'featured-products');
      const hrefs: string[] = [];
      for (const item of ast.header.navItems) hrefs.push(item.href);
      for (const column of ast.footer.columns) {
        for (const link of column.links) hrefs.push(link.href);
      }
      const home = ast.pages.find((p) => p.slug === 'home')!;
      for (const section of home.sections) {
        for (const [key, value] of Object.entries(section.props)) {
          if (key.startsWith('cta') && key.endsWith('Href') && typeof value === 'string') hrefs.push(value);
        }
      }
      for (const href of hrefs) {
        assert.ok(
          resolvable(href),
          `${tpl.id} ships a dead anchor ${href} — nav/CTA must resolve to a page or section`
        );
      }
    }
  });
});

describe('Layout DNA (owner directives: theme variety #461 + 02:58 wave + kinetic_mosaic film-led family + lookbook_atelier gallery-led family + prologue_first story-led family — 11 families, 57 templates)', () => {
  const probe = (layoutId: StorefrontLayoutId) => {
    const base: AgencyTemplate = { ...AGENCY_TEMPLATES[0]!, layoutId };
    return instantiateTemplateAst(base, {
      storeName: 'Probe Store',
      tagline: 'Layout DNA probe',
    });
  };

  it('assigns every template a known layout family with 3 DISTINCT families per category', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      assert.ok(
        STOREFRONT_LAYOUT_IDS.includes(tpl.layoutId),
        `Template ${tpl.id} has unknown layoutId ${tpl.layoutId}`
      );
    }
    for (const category of BUSINESS_TAXONOMY) {
      const families = getTemplatesForCategory(category.id).map((t) => t.layoutId);
      assert.equal(
        new Set(families).size,
        families.length,
        `Category ${category.id} templates must differ in layout DNA (got ${families.join(', ')})`
      );
    }
    for (const id of STOREFRONT_LAYOUT_IDS) {
      const census = AGENCY_TEMPLATES.filter((t) => t.layoutId === id).length;
      assert.ok(census >= 3, `Layout family ${id} must keep >= 3 templates, got ${census}`);
    }
  });

  it('emits 11 DISTINCT home-page section sequences (structural variety, not reskins)', () => {
    const signatures = STOREFRONT_LAYOUT_IDS.map((id) =>
      probe(id).pages[0]!.sections.map((s) => s.type).join('>')
    );
    assert.equal(
      new Set(signatures).size,
      STOREFRONT_LAYOUT_IDS.length,
      `Home sequences must differ per family: ${signatures.join(' | ')}`
    );
    for (const id of STOREFRONT_LAYOUT_IDS) {
      const parsed = PageBuilderASTSchema.safeParse(probe(id));
      assert.equal(parsed.success, true, `Layout ${id} produced an invalid AST`);
    }
  });

  it('gives each family its own vocabulary (nav labels) and motion character', () => {
    const navSignatures = STOREFRONT_LAYOUT_IDS.map((id) =>
      probe(id).header.navItems.map((n) => n.label).join('/')
    );
    assert.equal(new Set(navSignatures).size, STOREFRONT_LAYOUT_IDS.length);
    // Family animationPreset override lands on the instantiated theme.
    assert.equal(probe('promo_flash').theme.animationPreset, 'bold');
    assert.equal(probe('service_led').theme.animationPreset, 'subtle');
    assert.equal(probe('social_proof_first').theme.animationPreset, 'playful');
    assert.equal(probe('editorial_boutique').theme.animationPreset, 'editorial');
    // Expansion-wave families (owner directive 2026-12-27 02:58).
    assert.equal(probe('minimal_mono').theme.animationPreset, 'subtle');
    assert.equal(probe('luxury_night').theme.animationPreset, 'editorial');
    assert.equal(probe('playful_bazaar').theme.animationPreset, 'playful');
    // Film-led family: the only blueprint shipping video_showcase, on the
    // strongest motion character.
    assert.equal(probe('kinetic_mosaic').theme.animationPreset, 'bold');
    const filmSignature = probe('kinetic_mosaic').pages[0]!.sections.map((s) => s.type).join('>');
    assert.ok(filmSignature.includes('video_showcase'), 'kinetic_mosaic home must lead with the store film');
    assert.ok(!filmSignature.includes('social_wall'), 'kinetic_mosaic is film-led, not community-wall-led');
    // Gallery-led family: the lookbook wall opens the home page, no urgency
    // furniture, quiet editorial motion.
    assert.equal(probe('lookbook_atelier').theme.animationPreset, 'editorial');
    const gallerySignature = probe('lookbook_atelier').pages[0]!.sections.map((s) => s.type).join('>');
    assert.ok(gallerySignature.startsWith('announcement_bar>image_gallery'), 'lookbook_atelier home must open with the lookbook wall');
    assert.ok(!gallerySignature.includes('countdown_promo'), 'lookbook_atelier is gallery-led, not urgency-led');
    assert.ok(!gallerySignature.includes('video_showcase'), 'lookbook_atelier is gallery-led, not film-led');
    // Story-led family: the written prologue opens the home page, no urgency/
    // film/community furniture, quiet editorial motion.
    assert.equal(probe('prologue_first').theme.animationPreset, 'editorial');
    const prologueSignature = probe('prologue_first').pages[0]!.sections.map((s) => s.type).join('>');
    assert.ok(prologueSignature.startsWith('announcement_bar>editorial_story'), 'prologue_first home must open with the written prologue');
    assert.ok(!prologueSignature.includes('countdown_promo'), 'prologue_first is story-led, not urgency-led');
    assert.ok(!prologueSignature.includes('video_showcase'), 'prologue_first is story-led, not film-led');
    assert.ok(!prologueSignature.includes('social_wall'), 'prologue_first is story-led, not community-wall-led');
  });

  it('keeps every nav item and section CTA anchor resolvable on the emitted home page', () => {
    for (const id of STOREFRONT_LAYOUT_IDS) {
      const ast = probe(id);
      const home = ast.pages[0]!;
      const resolvable = (href: string) => {
        const target = href.replace(/^#/, '');
        if (!target) return true;
        return (
          ast.pages.some((p) => p.slug === target) ||
          home.sections.some(
            (s) => s.id === target || (s.type === 'featured_products' && target === 'featured-products')
          )
        );
      };
      for (const item of ast.header.navItems) {
        assert.ok(resolvable(item.href), `Layout ${id} nav item ${item.label} -> ${item.href} does not resolve`);
      }
      for (const section of home.sections) {
        const href = section.props?.ctaHref;
        if (typeof href === 'string' && href.startsWith('#')) {
          assert.ok(
            resolvable(href),
            `Layout ${id} section ${section.id} CTA -> ${href} does not resolve`
          );
        }
      }
    }
  });
});

describe('size_guide composition', () => {
  const homes = AGENCY_TEMPLATES.map((tpl) => ({
    tpl,
    home: instantiateTemplateAst(tpl, { storeName: `Demo ${tpl.name}` }).pages[0]!,
  }));

  it('gives every fashion-apparel home exactly one size_guide right after the collections grid; zero elsewhere', () => {
    for (const { tpl, home } of homes) {
      const count = home.sections.filter((s) => s.type === 'size_guide').length;
      if (tpl.categoryId === 'fashion-apparel') {
        assert.equal(count, 1, `${tpl.id} must carry exactly one size_guide`);
        const guideIdx = home.sections.findIndex((s) => s.type === 'size_guide');
        const collIdx = home.sections.findIndex((s) => s.id === 'sec-collections');
        assert.ok(collIdx >= 0, `${tpl.id} missing collections grid`);
        assert.equal(guideIdx, collIdx + 1, `${tpl.id} size guide must sit right after the collections grid`);
      } else {
        assert.equal(count, 0, `${tpl.id} is not fit-sensitive and must not carry a size_guide`);
      }
    }
  });

  it('keeps the preset size-guide table honest: parseable, Size-first header, inside the shared caps, no fabricated claims', () => {
    for (const { tpl, home } of homes) {
      const guide = home.sections.find((s) => s.type === 'size_guide');
      if (!guide) continue;
      const table = parseSizeGuideTable(guide.props.table);
      assert.ok(table, `${tpl.id} size guide table must parse through the canonical shared parser`);
      assert.equal(table.header[0], 'Size');
      assert.ok(table.header.length >= 2 && table.header.length <= SIZE_GUIDE_MAX_COLS);
      assert.ok(table.rows.length >= 3 && table.rows.length <= SIZE_GUIDE_MAX_ROWS);
      assert.ok(
        table.rows.every((row) => row.length >= 2 && row.length <= SIZE_GUIDE_MAX_COLS),
        `${tpl.id} size guide rows must stay within the shared caps`
      );
      const note = String(guide.props.note ?? '');
      assert.ok(note.length > 0, `${tpl.id} size guide should carry a fit note`);
      assert.ok(
        !/(free shipping|discount|promo code|limited time|ends soon)/i.test(note),
        `${tpl.id} size guide note fabricates a claim: ${note}`
      );
    }
  });

  it('adds no size_guide to any other page of any template (fit data is a home-shopping surface)', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      const ast = instantiateTemplateAst(tpl, { storeName: `Demo ${tpl.name}` });
      for (const page of ast.pages.slice(1)) {
        assert.equal(
          page.sections.filter((s) => s.type === 'size_guide').length,
          0,
          `${tpl.id}/${page.slug} must not carry a size_guide`
        );
      }
    }
  });
});


describe('social_wall composition (the deeper social/UGC rail)', () => {
  const homes = AGENCY_TEMPLATES.map((tpl) => ({
    tpl,
    home: instantiateTemplateAst(tpl, { storeName: `Demo ${tpl.name}` }).pages[0]!,
  }));
  // Mirrors presets.ts CATEGORY_IMAGE_POOLS: per-category union of imagery
  // already shipping in the category's templates.
  const poolByCategory = new Map<string, Set<string>>();
  for (const tpl of AGENCY_TEMPLATES) {
    const set = poolByCategory.get(tpl.categoryId) ?? new Set<string>();
    set.add(tpl.previewImageUrl);
    set.add(tpl.storyImageUrl);
    poolByCategory.set(tpl.categoryId, set);
  }

  it('carries exactly one social_wall on every social_proof_first home (id sec-ugc-gallery) and zero on every other family', () => {
    for (const { tpl, home } of homes) {
      const walls = home.sections.filter((s) => s.type === 'social_wall');
      if (tpl.layoutId === 'social_proof_first') {
        assert.equal(walls.length, 1, `${tpl.id} must carry exactly one social_wall`);
        assert.equal(walls[0]!.id, 'sec-ugc-gallery', 'the Community nav anchor target must survive');
        assert.equal(walls[0]!.variant, 'mosaic');
      } else {
        assert.equal(
          walls.length,
          0,
          `${tpl.id} (${tpl.layoutId}) is not community-led and must not carry a social_wall`
        );
      }
    }
  });

  it('is genuinely deeper than the retired 2-image gallery: >= 3 posts with >= 3 distinct in-pool images', () => {
    for (const { tpl, home } of homes) {
      const wall = home.sections.find((s) => s.type === 'social_wall');
      if (!wall) continue;
      const posts = parseSocialWallPosts(wall.props.posts);
      assert.ok(
        posts.length >= 3,
        `${tpl.id} wall has ${posts.length} posts — the residual was "beyond the 2-image gallery"`
      );
      const images = new Set(posts.map((p) => p.image));
      assert.ok(images.size >= 3, `${tpl.id} wall collapses to ${images.size} distinct tiles`);
      const pool = poolByCategory.get(tpl.categoryId)!;
      for (const post of posts) {
        assert.ok(pool.has(post.image), `${tpl.id} wall ships an image outside the category pool`);
      }
    }
  });

  it('keeps the preset wall honest: no fabricated credits, links, or provenance claims', () => {
    const claimRe =
      /(free shipping|discount|promo code|limited time|ends soon|followers|real customer|verified buyer|from instagram|live from)/i;
    for (const { tpl, home } of homes) {
      const wall = home.sections.find((s) => s.type === 'social_wall');
      if (!wall) continue;
      const posts = parseSocialWallPosts(wall.props.posts);
      for (const post of posts) {
        assert.equal(post.credit, '', `${tpl.id} wall fabricates a customer credit: ${post.credit}`);
        assert.equal(post.href, undefined, `${tpl.id} wall post fabricates a social link`);
        assert.ok(!claimRe.test(post.caption), `${tpl.id} wall caption fabricates a claim: ${post.caption}`);
      }
      assert.deepEqual(
        parseSocialWallLinks(wall.props.links),
        [],
        `${tpl.id} wall fabricates social profiles the seller never authored`
      );
      const subtitle = String(wall.props.subtitle ?? '');
      assert.ok(!claimRe.test(subtitle), `${tpl.id} wall subtitle fabricates provenance: ${subtitle}`);
    }
  });
});

describe('secondary-page DNA (2026-12-20 05:49: no single-page templates)', () => {
  const SECONDARY_SLUGS = ['about', 'faq', 'contact', 'policies'] as const;
  const astsByFamily = new Map<StorefrontLayoutId, ReturnType<typeof instantiateTemplateAst>>();
  const allAsts = AGENCY_TEMPLATES.map((tpl) => ({
    tpl,
    ast: instantiateTemplateAst(tpl, { storeName: `Demo ${tpl.name}`, tagline: 'Secondary DNA run' }),
  }));
  for (const { tpl, ast } of allAsts) astsByFamily.set(tpl.layoutId, ast);

  it('every secondary page carries at least 2 sections (no thin 1-section boilerplate)', () => {
    for (const { tpl, ast } of allAsts) {
      for (const slug of SECONDARY_SLUGS) {
        const page = ast.pages.find((p) => p.slug === slug)!;
        assert.ok(
          page.sections.length >= 2,
          `${tpl.id} /${slug} has only ${page.sections.length} section(s) — thin single-section boilerplate is the slop class to avoid`
        );
      }
    }
  });

  it('the 11 layout families produce 11 distinct secondary-page signatures per slug', () => {
    for (const slug of SECONDARY_SLUGS) {
      const signatures = new Set<string>();
      for (const layoutId of STOREFRONT_LAYOUT_IDS) {
        const ast = astsByFamily.get(layoutId)!;
        const page = ast.pages.find((p) => p.slug === slug)!;
        signatures.add(page.sections.map((s) => s.type).join('>'));
      }
      assert.equal(
        signatures.size,
        STOREFRONT_LAYOUT_IDS.length,
        `/${slug} section sequences must differ across all 11 layout families (got ${signatures.size})`
      );
    }
  });

  it('about pages always keep the story + stats anchors and add family-specific depth (>= 3 sections)', () => {
    for (const { tpl, ast } of allAsts) {
      const about = ast.pages.find((p) => p.slug === 'about')!;
      assert.ok(
        about.sections.some((s) => s.type === 'editorial_story'),
        `${tpl.id} about lost the brand story`
      );
      assert.ok(
        about.sections.some((s) => s.type === 'stats_proof'),
        `${tpl.id} about lost the stats rail`
      );
      assert.ok(
        about.sections.length >= 3,
        `${tpl.id} about still thin: ${about.sections.length} sections`
      );
    }
  });

  it('faq pages always keep the real FAQ accordion (template.faqs content survives)', () => {
    for (const { tpl, ast } of allAsts) {
      const faq = ast.pages.find((p) => p.slug === 'faq')!;
      const accordion = faq.sections.find((s) => s.type === 'faq_accordion');
      assert.ok(accordion, `${tpl.id} faq lost the accordion`);
      assert.deepEqual(accordion!.props.items, tpl.faqs, `${tpl.id} faq no longer ships the template's real FAQ content`);
    }
  });

  it('contact pages always keep the lead form with the full field set', () => {
    for (const { tpl, ast } of allAsts) {
      const contact = ast.pages.find((p) => p.slug === 'contact')!;
      const form = contact.sections.find((s) => s.type === 'lead_contact_form');
      assert.ok(form, `${tpl.id} contact lost the lead form`);
      assert.ok(
        Array.isArray(form!.props.fields) && form!.props.fields.length >= 3,
        `${tpl.id} contact form lost its fields`
      );
    }
  });

  it('policies pages always keep the honest policy text (no fabricated legal depth)', () => {
    for (const { tpl, ast } of allAsts) {
      const policies = ast.pages.find((p) => p.slug === 'policies')!;
      const rich = policies.sections.find((s) => s.type === 'rich_text');
      assert.ok(rich, `${tpl.id} policies lost the policy text`);
      const paragraphs = rich!.props.paragraphs as string[];
      assert.ok(
        paragraphs.some((p) => p.includes('Returns & Refunds')),
        `${tpl.id} policies lost the returns terms`
      );
    }
  });

  it('secondary sections only use section types the renderer already ships, with Zod-valid ASTs', () => {
    for (const { ast } of allAsts) {
      const parsed = PageBuilderASTSchema.safeParse(ast);
      assert.equal(parsed.success, true, 'secondary-page DNA broke PageBuilderASTSchema');
      for (const slug of SECONDARY_SLUGS) {
        const page = ast.pages.find((p) => p.slug === slug)!;
        for (const section of page.sections) {
          assert.equal(
            typeof section.type === 'string' && section.type.length > 0,
            true,
            `/${slug} has an empty section type`
          );
        }
      }
    }
  });

  it('secondary-page content stays honest: no fabricated social proof or promo claims in the family-framing sections', () => {
    // The stats rail reuses template.stats — pre-existing content the home
    // suite already pins. This check targets the NEW framing sections the
    // secondary DNA adds (galleries, testimonials, CTA banners, walls).
    const claimRe = /(free shipping|discount|limited time|ends soon|followers|real customer)/i;
    const framingTypes = new Set([
      'image_gallery',
      'testimonials',
      'social_wall',
      'service_booking_cta',
      'newsletter_banner',
      'announcement_bar',
      'collections_grid',
    ]);
    for (const { tpl, ast } of allAsts) {
      for (const slug of SECONDARY_SLUGS) {
        const page = ast.pages.find((p) => p.slug === slug)!;
        for (const section of page.sections) {
          if (!framingTypes.has(section.type)) continue;
          const serialized = JSON.stringify(section.props ?? {});
          assert.ok(
            !claimRe.test(serialized),
            `${tpl.id} /${slug} section ${section.id} fabricates a claim: ${serialized.slice(0, 120)}`
          );
        }
      }
    }
  });
});
