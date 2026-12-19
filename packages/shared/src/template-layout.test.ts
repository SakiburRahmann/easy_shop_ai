import test from 'node:test';
import assert from 'node:assert/strict';
import { PageBuilderASTSchema, createDefaultAst, type PageBuilderAST } from './ast.js';
import {
  composeMobileStorefrontAst,
  layoutFamilyForTemplate,
  TRUST_BAR_ITEMS,
  type StorefrontLayoutId,
} from './template-layout.js';

/** The real mobile template identities (apps/mobile/src/lib/commerce-helpers.ts
 * MOBILE_STORE_TEMPLATES). Kept in sync — a drift here means mobile gained or
 * lost a template and the family census below must be revisited. */
const MOBILE_TEMPLATES: Array<{ id: string; categoryId: string }> = [
  { id: 'minimal-editorial', categoryId: 'other-general' },
  { id: 'fashion-atelier', categoryId: 'fashion-apparel' },
  { id: 'tech-obsidian', categoryId: 'electronics-tech' },
  { id: 'beauty-botanical', categoryId: 'beauty-personal-care' },
  { id: 'wellness-studio', categoryId: 'services-consulting' },
  { id: 'b2b-industrial', categoryId: 'b2b-wholesale' },
  { id: 'digital-creator', categoryId: 'digital-media' },
  { id: 'food-artisan', categoryId: 'food-beverage' },
];

function baseAst(storeName: string): PageBuilderAST {
  return createDefaultAst({ storeName, tagline: 'Base skeleton tagline.' });
}

function composedFor(tpl: { id: string; categoryId: string }): PageBuilderAST {
  const base = baseAst('Test Store');
  const composed = composeMobileStorefrontAst(base, {
    templateId: tpl.id,
    categoryId: tpl.categoryId,
  });
  // Parsed AST (defaults applied) so assertions see exactly what ships.
  return PageBuilderASTSchema.parse(composed);
}

function homeTypes(ast: PageBuilderAST): string[] {
  const home = ast.pages.find((p) => p.slug === 'home')!;
  return home.sections.filter((s) => s.visible).map((s) => s.type);
}

/** Anchor resolvability: `#section-id` must exist on the composed home;
 * `#featured-products` is the renderer-synthesized featured anchor; the
 * rest must be a page slug the AST always emits. */
const PAGE_SLUGS = ['home', 'about', 'faq', 'contact', 'policies'];
function anchorResolves(ast: PageBuilderAST, href: string): boolean {
  if (!href.startsWith('#')) return false;
  const target = href.slice(1);
  const home = ast.pages.find((p) => p.slug === 'home')!;
  const sectionIds = new Set(home.sections.map((s) => s.id));
  if (sectionIds.has(target)) return true;
  if (target === 'featured-products') {
    return home.sections.some((s) => s.type === 'featured_products');
  }
  return ast.pages.some((p) => p.slug === target) || PAGE_SLUGS.includes(target);
}

function collectHrefs(ast: PageBuilderAST): string[] {
  const hrefs: string[] = [];
  for (const nav of ast.header.navItems) hrefs.push(nav.href);
  for (const page of ast.pages) {
    for (const section of page.sections) {
      for (const value of Object.values(section.props)) {
        if (typeof value === 'string' && value.startsWith('#')) hrefs.push(value);
      }
    }
  }
  for (const column of ast.footer.columns) {
    for (const link of column.links) hrefs.push(link.href);
  }
  return hrefs;
}

test('family mapping: 3 distinct families across the 8 mobile templates (vs 1 skeleton before)', () => {
  const families = new Set<StorefrontLayoutId>();
  const counts = new Map<StorefrontLayoutId, number>();
  for (const tpl of MOBILE_TEMPLATES) {
    const family = layoutFamilyForTemplate(tpl.id, tpl.categoryId);
    families.add(family);
    counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  assert.equal(families.size, 3, 'catalog + editorial_boutique + service_led must all be in use');
  assert.deepEqual(
    [...counts.entries()].sort(),
    [
      ['catalog', 4],
      ['editorial_boutique', 3],
      ['service_led', 1],
    ]
  );
});

test('family mapping is pinned per template (drift is visible, not silent)', () => {
  const expected: Record<string, StorefrontLayoutId> = {
    'minimal-editorial': 'editorial_boutique',
    'fashion-atelier': 'editorial_boutique',
    'beauty-botanical': 'editorial_boutique',
    'wellness-studio': 'service_led',
    'tech-obsidian': 'catalog',
    'digital-creator': 'catalog',
    'food-artisan': 'catalog',
    'b2b-industrial': 'catalog',
  };
  for (const tpl of MOBILE_TEMPLATES) {
    assert.equal(
      layoutFamilyForTemplate(tpl.id, tpl.categoryId),
      expected[tpl.id],
      `family drift for ${tpl.id}`
    );
  }
  assert.equal(layoutFamilyForTemplate('unknown-tpl', 'unknown-category'), 'catalog', 'unknown falls back to the control group');
});

test('composed homes differ structurally per family (the owner complaint, closed)', () => {
  const signatures = new Set<string>();
  for (const tpl of MOBILE_TEMPLATES) {
    signatures.add(homeTypes(composedFor(tpl)).join('->'));
  }
  assert.equal(signatures.size, 3, 'each family must own a distinct home sequence');
});

test('every composed home carries the commerce trio: trust bar (platform-TRUE facts) + newsletter', () => {
  for (const tpl of MOBILE_TEMPLATES) {
    const ast = composedFor(tpl);
    const home = ast.pages.find((p) => p.slug === 'home')!;
    const trustBar = home.sections.find((s) => s.id === 'sec-trust-bar');
    assert.ok(trustBar, `trust bar missing for ${tpl.id}`);
    assert.equal(trustBar.type, 'stats_proof');
    assert.deepEqual(trustBar.props.items, TRUST_BAR_ITEMS.map((i) => ({ ...i })));
    assert.ok(
      home.sections.some((s) => s.type === 'newsletter_banner'),
      `newsletter capture missing for ${tpl.id}`
    );
  }
  // Platform-TRUE pin: no fabricated metrics in the trust bar.
  for (const item of TRUST_BAR_ITEMS) {
    assert.ok(item.value.length > 0 && item.label.length > 0);
  }
  assert.deepEqual(
    TRUST_BAR_ITEMS.map((i) => i.label),
    ['Hassle-Free Returns', 'Secure Platform Checkout', 'Store Chat With the Owner', 'Order Tracking Updates'],
    'trust facts must stay the Policies-page copy (web #459 verbatim)'
  );
});

test('honesty: no fabricated Q&A and no fabricated testimonials in any composed home', () => {
  for (const tpl of MOBILE_TEMPLATES) {
    const types = homeTypes(composedFor(tpl));
    assert.ok(!types.includes('faq_accordion'), `faq_accordion composed for ${tpl.id} — mobile templates carry no real FAQs`);
    assert.ok(!types.includes('testimonials'), `testimonials composed for ${tpl.id} — mobile templates carry no real quotes`);
    assert.ok(!types.includes('countdown_promo'), `countdown composed for ${tpl.id} — no fake deadlines`);
  }
});

test('anchor resolvability: every nav, CTA and footer href resolves in every composed AST', () => {
  for (const tpl of MOBILE_TEMPLATES) {
    const ast = composedFor(tpl);
    for (const href of collectHrefs(ast)) {
      assert.ok(
        anchorResolves(ast, href),
        `unresolved anchor ${href} in ${tpl.id}`
      );
    }
  }
});

test('family DNA: editorial_boutique is journal-first (overlay hero, editorial row, image-left story, no collections)', () => {
  const ast = composedFor({ id: 'fashion-atelier', categoryId: 'fashion-apparel' });
  const home = ast.pages.find((p) => p.slug === 'home')!;
  const byId = new Map(home.sections.map((s) => [s.id, s]));
  assert.equal(byId.get('sec-hero')!.variant, 'overlay');
  assert.equal(byId.get('sec-featured')!.variant, 'editorial_row');
  assert.equal(byId.get('sec-featured')!.props.title, 'The Lookbook');
  assert.equal(byId.get('sec-story')!.variant, 'image_left');
  assert.equal(byId.get('sec-story')!.props.eyebrow, 'From the Journal');
  assert.ok(!home.sections.some((s) => s.type === 'collections_grid'), 'boutique homes carry no collections bento');
  assert.equal(ast.header.navItems[1]!.label, 'Lookbook');
  assert.equal(ast.header.navItems[2]!.label, 'Journal');
});

test('family DNA: service_led is booking-first (booking CTA, quick-add OFF, quote-language lead form)', () => {
  const ast = composedFor({ id: 'wellness-studio', categoryId: 'services-consulting' });
  const home = ast.pages.find((p) => p.slug === 'home')!;
  const byId = new Map(home.sections.map((s) => [s.id, s]));
  const booking = byId.get('sec-booking');
  assert.ok(booking, 'booking CTA missing');
  assert.equal(booking!.type, 'service_booking_cta');
  const bookingIdx = home.sections.findIndex((s) => s.id === 'sec-booking');
  const trustIdx = home.sections.findIndex((s) => s.id === 'sec-trust-bar');
  assert.ok(bookingIdx > trustIdx, 'booking CTA must come after the trust bar');
  const featured = byId.get('sec-featured')!;
  assert.equal(featured.props.title, 'Services & Packages');
  assert.equal(featured.props.showQuickAdd, false, 'services are appointments, not impulse carts');
  const lead = byId.get('sec-lead-form')!;
  assert.equal(lead.props.title, 'Request a Quote');
  assert.equal(lead.props.submitLabel, 'Request Quote');
  assert.equal(ast.theme.animationPreset, 'subtle');
});

test('family DNA: catalog is the control group (base + trio: trust bar, collections bento, newsletter)', () => {
  const base = baseAst('Test Store');
  const baseTypes = PageBuilderASTSchema.parse(base).pages.find((p) => p.slug === 'home')!.sections.map((s) => s.type);
  const ast = composedFor({ id: 'tech-obsidian', categoryId: 'electronics-tech' });
  const home = ast.pages.find((p) => p.slug === 'home')!;
  const byId = new Map(home.sections.map((s) => [s.id, s]));
  assert.equal(byId.get('sec-hero')!.variant, base.pages[0]!.sections.find((s) => s.id === 'sec-hero')!.variant, 'catalog keeps the base hero variant');
  assert.equal(byId.get('sec-featured')!.props.title, 'Featured Catalog');
  assert.ok(home.sections.some((s) => s.id === 'sec-collections' && s.type === 'collections_grid'));
  // Base sequence is a subsequence of the composed one (trio inserted, order preserved).
  let cursor = 0;
  for (const type of baseTypes) {
    const idx = home.sections.slice(cursor).findIndex((s) => s.type === type);
    assert.ok(idx >= 0, `base section ${type} lost in catalog composition`);
    cursor += idx + 1;
  }
});

test('truthful templateId: the composed AST records the template it was built from', () => {
  for (const tpl of MOBILE_TEMPLATES) {
    const ast = composedFor(tpl);
    assert.equal(ast.templateId, tpl.id, `AST templateId must not lie for ${tpl.id}`);
  }
});

test('store content flows through: store name and tagline reach the composed hero', () => {
  const base = baseAst('Atelier Lumière');
  const composed = composeMobileStorefrontAst(base, { templateId: 'fashion-atelier', categoryId: 'fashion-apparel' });
  const home = composed.pages.find((p) => p.slug === 'home')!;
  const hero = home.sections.find((s) => s.id === 'sec-hero')!;
  assert.equal(hero.props.headline, 'Atelier Lumière');
  assert.equal(hero.props.subheadline, 'Base skeleton tagline.');
});

test('no mutation of the input AST (composition is pure)', () => {
  const base = baseAst('Pure Store');
  const before = JSON.stringify(base);
  composeMobileStorefrontAst(base, { templateId: 'wellness-studio', categoryId: 'services-consulting' });
  assert.equal(JSON.stringify(base), before, 'base AST must be untouched');
});

test('every composed AST passes the full PageBuilderAST schema for all 8 templates', () => {
  for (const tpl of MOBILE_TEMPLATES) {
    const ast = composedFor(tpl);
    assert.ok(ast.pages.length >= 5, 'about/faq/contact/policies pages must survive composition');
  }
});
