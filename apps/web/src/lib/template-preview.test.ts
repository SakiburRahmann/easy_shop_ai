import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AGENCY_TEMPLATES } from './templates/presets';
import { buildTemplatePreviewPayload, collectTemplateImages } from './template-preview';
import { DEMO_PRODUCTS } from './demo-studio-data';
import type { AgencyTemplate } from './templates';

describe('buildTemplatePreviewPayload', () => {
  it('builds a self-contained payload for every registered blueprint', () => {
    for (const template of AGENCY_TEMPLATES) {
      const payload = buildTemplatePreviewPayload(template);
      assert.ok(payload.store, `${template.id}: store missing`);
      assert.equal(payload.store.slug, `preview-${template.id}`);
      assert.equal(payload.website?.templateId, template.id);
      assert.ok(payload.website?.ast, `${template.id}: AST missing`);
      assert.ok(payload.website?.ast.pages.length >= 1, `${template.id}: AST has no pages`);
      assert.ok(payload.products.length >= 2, `${template.id}: preview needs >=2 products`);
      assert.ok(payload.collections.length >= 2, `${template.id}: preview needs collections`);
      for (const product of payload.products) {
        assert.equal(product.storeId, payload.store.id);
        assert.ok(product.title.length >= 3);
        assert.ok(product.priceCents > 0);
      }
      for (const collection of payload.collections) {
        assert.equal(collection.storeId, payload.store.id);
      }
    }
  });

  it('honors the store-name override (wizard live-typing case)', () => {
    const template = AGENCY_TEMPLATES[0]!;
    const payload = buildTemplatePreviewPayload(template, { storeName: 'Kyoto Ceramic Atelier' });
    assert.equal(payload.store.name, 'Kyoto Ceramic Atelier');
    assert.equal(payload.store.seoTitle, 'Kyoto Ceramic Atelier — ' + template.badge);
  });

  it('falls back to the template name when no store name is given', () => {
    const template = AGENCY_TEMPLATES[0]!;
    const payload = buildTemplatePreviewPayload(template);
    assert.equal(payload.store.name, template.name);
    assert.equal(payload.store.tagline, template.heroSubheadline);
  });

  it('uses the matching demo catalog when the category has one, synthesizes otherwise', () => {
    const covered = AGENCY_TEMPLATES.filter((t) => {
      const pool = DEMO_PRODUCTS.filter((p) => p.categoryId === t.categoryId);
      return pool.length >= 2; // builder remaps only when the demo pool is rich enough
    });
    const uncovered = AGENCY_TEMPLATES.filter((t) => {
      const pool = DEMO_PRODUCTS.filter((p) => p.categoryId === t.categoryId);
      return pool.length < 2;
    });
    for (const template of covered) {
      const payload = buildTemplatePreviewPayload(template);
      const pool = DEMO_PRODUCTS.filter((p) => p.categoryId === template.categoryId);
      // remapped demo products keep their demo titles
      assert.ok(
        payload.products.every((p) => pool.some((d) => d.title === p.title)),
        `${template.id}: expected remapped demo titles`,
      );
    }
    for (const template of uncovered) {
      const payload = buildTemplatePreviewPayload(template);
      assert.ok(
        payload.products.every((p) => p.title.startsWith('Signature Release')),
        `${template.id}: expected synthesized titles`,
      );
      assert.equal(payload.products[0]!.fulfillmentType, template.categoryId === 'digital-products-b2b' ? 'digital' : template.categoryId === 'services-bookings-events' ? 'service' : 'physical');
    }
  });

  it('keeps preview ids clearly synthetic (no collision with real ids)', () => {
    const template = AGENCY_TEMPLATES[0]!;
    const payload = buildTemplatePreviewPayload(template);
    assert.ok(payload.store.id.startsWith('preview-store-'));
    assert.ok(payload.store.ownerId.startsWith('00000000'));
    for (const product of payload.products) {
      assert.ok(product.id.startsWith('preview-prod-'));
      assert.ok(product.slug.startsWith('preview-'));
    }
    for (const collection of payload.collections) {
      assert.ok(collection.id.startsWith('preview-col-'));
    }
  });
});

describe('collectTemplateImages host-exactness (CodeQL #4 regression)', () => {
  // Keys are chosen to miss the /image|photo|cover|hero|src/i heuristic arm so
  // the test isolates the Unsplash allowlist arm.
  const fake = (extraSection: Record<string, string>): AgencyTemplate =>
    ({
      previewImageUrl: '',
      storyImageUrl: '',
      extraSection,
    }) as unknown as AgencyTemplate;

  it('collects real unsplash URLs from extraSection', () => {
    const urls = collectTemplateImages(
      fake({ banner: 'https://images.unsplash.com/photo-1?w=1400' }),
    );
    assert.deepEqual(urls, ['https://images.unsplash.com/photo-1?w=1400']);
  });

  it('never collects spoof URLs that merely contain the unsplash hostname', () => {
    const urls = collectTemplateImages(
      fake({
        banner: 'https://images.unsplash.com.evil.com/photo-1?w=1400', // suffix host
        footnote: 'https://evil.com/?u=https://images.unsplash.com/photo-1', // host in query
        credits: 'https://images.unsplash.com@evil.com/x', // userinfo trick
        badge: '//images.unsplash.com/photo-1', // protocol-relative
      }),
    );
    assert.deepEqual(urls, []);
  });
});
