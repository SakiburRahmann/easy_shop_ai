import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AGENCY_TEMPLATES } from './templates';
import {
  TEMPLATE_PREVIEW_VIEWPORTS,
  buildTemplatePreviewAst,
  buildTemplatePreviewPayload,
  buildTemplatePreviewStore,
  countTemplateSections,
  getTemplatePreviewViewport,
  resolveTemplatePreviewProducts,
} from './template-preview';
import { DEMO_PRODUCTS } from './demo-studio-data';

const TEMPLATE = AGENCY_TEMPLATES[0]!;

describe('template preview engine (theme gallery live preview)', () => {
  it('builds a preview store for every template with safe slug, active status, and template identity', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      const store = buildTemplatePreviewStore(tpl);
      assert.equal(store.status, 'active');
      assert.ok(store.slug.startsWith('preview-'), `slug ${store.slug} must be namespaced`);
      assert.match(store.slug, /^[a-z0-9-]+$/);
      assert.equal(store.categoryId, tpl.categoryId);
      assert.ok(store.name.length >= 2);
      assert.ok(store.tagline.length >= 2);
      assert.equal(store.currency, 'USD');
    }
  });

  it('prefers seller-entered name/tagline over template defaults', () => {
    const store = buildTemplatePreviewStore(TEMPLATE, {
      storeName: '  Raven & Co  ',
      tagline: '  Slow-made leather goods  ',
    });
    assert.equal(store.name, 'Raven & Co');
    assert.equal(store.tagline, 'Slow-made leather goods');

    const ast = buildTemplatePreviewAst(TEMPLATE, { storeName: 'Raven & Co' });
    assert.equal(ast.header.logoText, 'Raven & Co');
  });

  it('preview AST is the exact apply-time AST: templateId, theme identity, header variant', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      const ast = buildTemplatePreviewAst(tpl);
      assert.equal(ast.templateId, tpl.id);
      assert.deepEqual(ast.theme, tpl.theme);
      assert.equal(ast.header.variant, tpl.defaultHeaderVariant);
      assert.ok(ast.pages.length >= 1);
      assert.ok((ast.pages[0]?.sections.length ?? 0) >= 5, 'template must ship a full page');
    }
  });

  it('falls back to category-matched demo products when the store has fewer than 3, and remaps storeId', () => {
    const store = buildTemplatePreviewStore(TEMPLATE);
    const products = resolveTemplatePreviewProducts(TEMPLATE, store, {});
    assert.ok(products.length >= 3);
    for (const p of products) {
      assert.equal(p.status, 'active');
      assert.equal(p.storeId, store.id, 'preview products must belong to the preview store');
    }
    const fashionDemo = DEMO_PRODUCTS.filter(
      (p) => p.categoryId === TEMPLATE.categoryId && p.status === 'active'
    );
    assert.equal(products[0]!.slug, fashionDemo[0]!.slug, 'category match comes first');
  });

  it('uses the seller real catalog when at least 3 active products exist', () => {
    const store = buildTemplatePreviewStore(TEMPLATE);
    const real = AGENCY_TEMPLATES.slice(0, 4).map((tpl, i) => ({
      ...DEMO_PRODUCTS[0]!,
      id: `real-${i}`,
      title: `Real product ${i}`,
      status: 'active' as const,
    }));
    const products = resolveTemplatePreviewProducts(TEMPLATE, store, { products: real });
    assert.deepEqual(products, real);
  });

  it('excludes draft/archived/suspended products from both real and demo fallback pools', () => {
    const store = buildTemplatePreviewStore(TEMPLATE);
    const real = AGENCY_TEMPLATES.slice(0, 5).map((tpl, i) => ({
      ...DEMO_PRODUCTS[0]!,
      id: `real-${i}`,
      status: i === 0 ? ('draft' as const) : ('active' as const),
    }));
    const products = resolveTemplatePreviewProducts(TEMPLATE, store, { products: real });
    assert.ok(!products.some((p) => p.status === 'draft'));
    assert.ok(products.every((p) => p.status === 'active'));
  });

  it('synthesizes collections bound to preview product ids, passes real collections through', () => {
    const payload = buildTemplatePreviewPayload(TEMPLATE, {});
    assert.equal(payload.collections.length, 2);
    const productIds = new Set(payload.products.map((p) => p.id));
    for (const col of payload.collections) {
      assert.equal(col.storeId, payload.store.id);
      for (const pid of col.productIds ?? []) {
        assert.ok(productIds.has(pid), `collection references unknown product ${pid}`);
      }
    }

    const realCollections = [
      {
        id: 'col-real-1',
        storeId: 'store-real',
        slug: 'real-one',
        title: 'Real One',
        description: 'desc',
        imageUrl: null,
        isPublished: true,
        productIds: [],
      },
      {
        id: 'col-real-2',
        storeId: 'store-real',
        slug: 'real-two',
        title: 'Real Two',
        description: 'desc',
        imageUrl: null,
        isPublished: true,
        productIds: [],
      },
    ];
    const withReal = buildTemplatePreviewPayload(TEMPLATE, { collections: realCollections });
    assert.deepEqual(withReal.collections, realCollections);
  });

  it('full payload is coherent for all 26 templates', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      const payload = buildTemplatePreviewPayload(tpl);
      assert.equal(payload.store.id, `preview-${tpl.id}`);
      assert.equal(payload.ast.templateId, tpl.id);
      assert.ok(payload.products.length >= 3);
      assert.deepEqual(payload.ast.theme, tpl.theme);
    }
  });

  it('counts concrete section metadata for gallery cards', () => {
    for (const tpl of AGENCY_TEMPLATES) {
      const count = countTemplateSections(tpl);
      assert.ok(count >= 5 && count <= 12, `${tpl.id} section count ${count} out of range`);
    }
  });

  it('viewports cover desktop/tablet/mobile with stable widths', () => {
    assert.deepEqual(
      TEMPLATE_PREVIEW_VIEWPORTS.map((v) => v.id),
      ['desktop', 'tablet', 'mobile']
    );
    assert.equal(getTemplatePreviewViewport('mobile').width, 390);
    assert.equal(getTemplatePreviewViewport('desktop').width, 1280);
    assert.equal(getTemplatePreviewViewport('tablet').label, 'Tablet');
    // unknown id falls back to desktop
    assert.equal(getTemplatePreviewViewport('watch' as 'mobile').id, 'desktop');
  });
});
