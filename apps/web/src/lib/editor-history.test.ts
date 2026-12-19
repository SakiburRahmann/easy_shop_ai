import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PageBuilderASTSchema,
  createDefaultAst,
  parseSizeGuideTable,
  parseSocialWallLinks,
  parseSocialWallPosts,
} from '@easyshop/shared';
import {
  addPageToAst,
  addSectionToPage,
  createDefaultSectionForType,
  createHistoryState,
  duplicateSectionOnPage,
  moveSectionOnPage,
  pushHistoryState,
  redoHistory,
  removePageFromAst,
  removeSectionFromPage,
  undoHistory,
  updateFooterOnAst,
  updateHeaderOnAst,
  updatePageSeoOnAst,
  updateSectionOnPage,
  SECTION_LIBRARY_META,
  updateThemeOnAst,
  validateAst,
} from './editor-history';

describe('editor-history pure AST state machine', () => {
  const baseAst = createDefaultAst({
    storeName: 'Atelier Test',
    tagline: 'Precision essentials',
    templateId: 'fashion-obsidian-editorial',
  });

  it('supports push, undo, and redo cleanly across multiple edits', () => {
    let history = createHistoryState(baseAst);
    const updated1 = updateThemeOnAst(history.present, {
      palette: { accent: '#D97706' },
      radius: 'lg',
    });
    history = pushHistoryState(history, updated1);
    assert.equal(history.present.theme.palette.accent, '#D97706');
    assert.equal(history.past.length, 1);

    const addedSection = createDefaultSectionForType('testimonials');
    const updated2 = addSectionToPage(history.present, 'home', addedSection, 2);
    history = pushHistoryState(history, updated2);
    assert.equal(history.present.pages[0]!.sections[2]!.id, addedSection.id);

    history = undoHistory(history);
    assert.equal(history.present.pages[0]!.sections.some((s) => s.id === addedSection.id), false);
    assert.equal(history.future.length, 1);

    history = redoHistory(history);
    assert.equal(history.present.pages[0]!.sections.some((s) => s.id === addedSection.id), true);
  });

  it('adds, duplicates, moves, updates, and deletes sections cleanly', () => {
    const firstId = baseAst.pages[0]!.sections[0]!.id;
    const secondId = baseAst.pages[0]!.sections[1]!.id;

    let ast = moveSectionOnPage(baseAst, 'home', secondId, 'up');
    assert.equal(ast.pages[0]!.sections[0]!.id, secondId);
    assert.equal(ast.pages[0]!.sections[1]!.id, firstId);

    const dup = duplicateSectionOnPage(ast, 'home', secondId);
    assert.ok(dup.duplicatedId);
    ast = dup.ast;
    assert.equal(ast.pages[0]!.sections[1]!.id, dup.duplicatedId);

    ast = updateSectionOnPage(ast, 'home', dup.duplicatedId!, (sec) => ({
      ...sec,
      visible: false,
      props: { ...sec.props, headline: 'Updated Variant' },
    }));
    assert.equal(ast.pages[0]!.sections[1]!.visible, false);
    assert.equal(ast.pages[0]!.sections[1]!.props.headline, 'Updated Variant');

    ast = removeSectionFromPage(ast, 'home', dup.duplicatedId!);
    assert.equal(ast.pages[0]!.sections.some((s) => s.id === dup.duplicatedId), false);
  });

  it('adds and removes custom pages while protecting the home page', () => {
    let ast = addPageToAst(baseAst, { slug: 'lookbook', title: 'Lookbook' });
    assert.equal(ast.pages.some((p) => p.slug === 'lookbook'), true);
    assert.equal(ast.header.navItems.some((n) => n.href === '#lookbook'), true);

    ast = removePageFromAst(ast, 'home');
    assert.equal(ast.pages.some((p) => p.slug === 'home'), true);

    ast = removePageFromAst(ast, 'lookbook');
    assert.equal(ast.pages.some((p) => p.slug === 'lookbook'), false);
  });

  it('rejects unsafe javascript: URLs via Zod validation', () => {
    const validCheck = validateAst(baseAst);
    assert.equal(validCheck.ok, true);

    const broken = updateSectionOnPage(baseAst, 'home', 'sec-hero', (sec) => ({
      ...sec,
      props: { ...sec.props, ctaPrimaryHref: 'javascript:alert(1)' },
    }));
    // Section props are record<unknown>, but header/footer URLs are validated strictly by SafeUrlSchema
    broken.header.navItems.push({ id: 'bad', label: 'XSS', href: 'javascript:alert(1)' });
    const invalidCheck = validateAst(broken);
    assert.equal(invalidCheck.ok, false);
  });

  it('updates header nav items and footer columns cleanly', () => {
    const withHeader = updateHeaderOnAst(baseAst, {
      logoText: 'Renamed Atelier',
      variant: 'editorial',
      navItems: [
        ...baseAst.header.navItems,
        { id: 'nav-custom', label: 'Journal', href: '#journal' },
      ],
    });
    assert.equal(withHeader.header.logoText, 'Renamed Atelier');
    assert.equal(withHeader.header.variant, 'editorial');
    assert.ok(withHeader.header.navItems.some((n) => n.href === '#journal'));

    const withFooter = updateFooterOnAst(withHeader, {
      copyrightText: '© 2026 Renamed Atelier',
      newsletterEnabled: false,
      columns: [
        {
          id: 'col-1',
          title: 'Shop',
          links: [{ label: 'All Goods', href: '#featured-products' }],
        },
      ],
    });
    assert.equal(withFooter.footer.newsletterEnabled, false);
    assert.equal(withFooter.footer.columns.length, 1);
    assert.equal(validateAst(withFooter).ok, true);
  });

  it('updates per-page SEO title, description, and ogImage cleanly', () => {
    const updated = updatePageSeoOnAst(baseAst, 'home', {
      title: 'Atelier Test — Winter Lookbook',
      description: 'Curated winter garments.',
      ogImage: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?w=1200',
    });
    assert.equal(updated.pages[0]!.seo.title, 'Atelier Test — Winter Lookbook');
    assert.equal(updated.pages[0]!.seo.description, 'Curated winter garments.');
    assert.equal(validateAst(updated).ok, true);
  });
});

import {
  addElementToSection,
  createDefaultElementForType,
  duplicateElementInSection,
  extractStoreMediaLibrary,
  moveElementInSection,
  removeElementFromSection,
  updateElementInSection,
} from './editor-history';

describe('composable element blocks & media library extraction', () => {
  const baseAst = createDefaultAst({
    storeName: 'Atelier Test',
    tagline: 'Precision essentials',
  });

  it('adds, updates, moves, duplicates, and deletes elements cleanly inside a section', () => {
    const canvasSec = createDefaultSectionForType('element_canvas');
    let ast = addSectionToPage(baseAst, 'home', canvasSec, 1);
    const badgeEl = createDefaultElementForType('badge');
    ast = addElementToSection(ast, 'home', canvasSec.id, badgeEl, 0);

    const sec1 = ast.pages[0]!.sections.find((s) => s.id === canvasSec.id)!;
    assert.equal(sec1.elements![0]!.id, badgeEl.id);

    ast = updateElementInSection(ast, 'home', canvasSec.id, badgeEl.id, {
      content: 'Limited Capsule',
      style: { fontSizePx: 13 },
    });
    assert.equal(
      ast.pages[0]!.sections.find((s) => s.id === canvasSec.id)!.elements![0]!.content,
      'Limited Capsule'
    );

    ast = moveElementInSection(ast, 'home', canvasSec.id, badgeEl.id, 'down');
    assert.equal(
      ast.pages[0]!.sections.find((s) => s.id === canvasSec.id)!.elements![1]!.id,
      badgeEl.id
    );

    const dup = duplicateElementInSection(ast, 'home', canvasSec.id, badgeEl.id);
    assert.ok(dup.duplicatedId);
    ast = dup.ast;

    ast = removeElementFromSection(ast, 'home', canvasSec.id, dup.duplicatedId!);
    assert.equal(
      ast.pages[0]!.sections.find((s) => s.id === canvasSec.id)!.elements!.some((e) => e.id === dup.duplicatedId),
      false
    );
    assert.equal(validateAst(ast).ok, true);
  });

  it('extracts deduplicated store media assets from AST and catalog products', () => {
    const media = extractStoreMediaLibrary(baseAst, [
      {
        id: 'p1',
        storeId: 's1',
        title: 'Wool Trench',
        slug: 'wool-trench',
        subtitle: '',
        description: '',
        brand: '',
        fulfillmentType: 'physical',
        categoryId: 'fashion-apparel',
        subcategoryId: 'clothing-store',
        priceCents: 24000,
        compareAtPriceCents: null,
        isFeatured: true,
        stockQty: 5,
        trackInventory: true,
        serviceSlots: [],
        wholesaleTiers: [],
        images: ['https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=800'],
        specs: {},
        tags: [],
        status: 'active',
        ratingAvg: 5,
        ratingCount: 2,
        salesCount: 4,
        createdAt: new Date().toISOString(),
        variants: [],
      },
    ]);
    assert.ok(media.some((m) => m.source === 'product' && m.label === 'Wool Trench'));
    assert.ok(media.some((m) => m.source === 'page'));
  });
});

describe('size_guide editor wiring (OWNER-TEMPLATE-FEATURES residual — GLM_3)', () => {
  it('exposes size_guide in the section library with an honest default', () => {
    const meta = SECTION_LIBRARY_META.find((m) => m.type === 'size_guide');
    assert.ok(meta, 'size_guide must appear in SECTION_LIBRARY_META');
    assert.equal(meta.defaultVariant, 'default');
    assert.deepEqual(meta.variants, ['default', 'compact']);

    const section = createDefaultSectionForType('size_guide');
    assert.equal(section.type, 'size_guide');
    assert.equal(section.visible, true);
    const table = parseSizeGuideTable(section.props.table);
    assert.ok(table, 'factory default table must parse');
    assert.equal(table.header[0], 'Size');
    assert.ok(table.rows.length >= 3);
    assert.ok(String(section.props.note).length > 0);
    assert.ok(
      !/(free shipping|discount|promo code|limited time)/i.test(String(section.props.note)),
      'factory note must not fabricate claims'
    );
  });

  it('keeps the new section passing AST Zod validation through addSectionToPage', () => {
    const ast = createDefaultAst({ storeName: 'Atelier Fit' });
    const section = createDefaultSectionForType('size_guide');
    const next = addSectionToPage(ast, 'home', section);
    assert.equal(PageBuilderASTSchema.safeParse(next).success, true);
    assert.ok(next.pages[0]!.sections.some((s) => s.type === 'size_guide'));
  });
});

describe('social_wall editor wiring (OWNER-TEMPLATE-FEATURES residual — GLM_3)', () => {
  it('exposes social_wall in the section library with an honest default', () => {
    const meta = SECTION_LIBRARY_META.find((m) => m.type === 'social_wall');
    assert.ok(meta, 'social_wall must appear in SECTION_LIBRARY_META');
    assert.equal(meta.defaultVariant, 'mosaic');
    assert.deepEqual(meta.variants, ['mosaic', 'strip']);

    const section = createDefaultSectionForType('social_wall');
    assert.equal(section.type, 'social_wall');
    assert.equal(section.visible, true);
    const posts = parseSocialWallPosts(section.props.posts);
    assert.ok(posts.length >= 1, 'factory default must carry at least one editable starter tile');
    for (const post of posts) {
      assert.ok(post.image.startsWith('https://'), 'starter tile image must be a real https URL');
      assert.equal(post.credit, '', 'factory default must not fabricate a customer credit');
      assert.equal(post.href, undefined, 'factory default must not fabricate a social link');
      assert.ok(
        !/(free shipping|discount|promo code|limited time|followers)/i.test(post.caption),
        'factory caption must not fabricate claims'
      );
    }
    assert.deepEqual(parseSocialWallLinks(section.props.links), [], 'factory default must not invent social profiles');
  });

  it('keeps the new section passing AST Zod validation through addSectionToPage', () => {
    const ast = createDefaultAst({ storeName: 'Community Studio' });
    const section = createDefaultSectionForType('social_wall');
    const next = addSectionToPage(ast, 'home', section);
    assert.equal(PageBuilderASTSchema.safeParse(next).success, true);
    assert.ok(next.pages[0]!.sections.some((s) => s.type === 'social_wall'));
  });
});
