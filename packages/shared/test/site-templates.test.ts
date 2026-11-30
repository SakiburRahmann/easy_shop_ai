import { describe, expect, it } from 'vitest';
import {
  SITE_PAGE_KEYS,
  SITE_TEMPLATES,
  buildTemplateSite,
  contrastRatio,
  parseSiteDocument,
  siteDocumentSchema,
  templatePalette,
  templatesForBusinessType,
} from '../src/index';

const shop = {
  name: 'Rahman Fashion',
  description: 'Everyday clothing from Dhaka.',
  businessType: 'fashion' as const,
  templateId: 'classic' as const,
  contact: { phone: '01700000000', email: 'hello@rahman.test' },
  policies: { returnPolicy: 'Exchange within 7 days.' },
  deliveryZones: [{ name: 'Inside Dhaka', charge: 60, etaDays: 2 }],
};

const NOW = '2026-01-01T00:00:00.000Z';

describe('studio templates', () => {
  it('ships a distinct, named template for each curated style', () => {
    expect(SITE_TEMPLATES).toHaveLength(5);
    const ids = new Set(SITE_TEMPLATES.map((template) => template.id));
    expect(ids.size).toBe(5);
    for (const template of SITE_TEMPLATES) {
      expect(template.heroImage.startsWith(`/templates/${template.id}/`)).toBe(true);
      expect(template.gallery).toHaveLength(3);
      expect(templatePalette(template)).toHaveLength(5);
    }
  });

  it('builds a valid multi-page document for every template', () => {
    for (const template of SITE_TEMPLATES) {
      const doc = buildTemplateSite(template.id, shop, NOW);
      expect(siteDocumentSchema.safeParse(doc).success).toBe(true);
      expect(parseSiteDocument(doc)).not.toBeNull();
      for (const page of SITE_PAGE_KEYS) {
        expect(doc.pages[page]?.length).toBeGreaterThan(0);
      }
      expect(doc.header.nav.every((link) => link.page in doc.pages)).toBe(true);
      expect(doc.tokens).toEqual(template.tokens);
    }
  });

  it('uses the pack photography with site-relative paths only', () => {
    for (const template of SITE_TEMPLATES) {
      const doc = buildTemplateSite(template.id, shop, NOW);
      const urls: string[] = [];
      for (const sections of Object.values(doc.pages)) {
        for (const section of sections ?? []) {
          if (section.imageUrl) urls.push(section.imageUrl);
          for (const item of section.items ?? []) if (item.imageUrl) urls.push(item.imageUrl);
          for (const element of section.elements ?? [])
            if (element.imageUrl) urls.push(element.imageUrl);
        }
      }
      expect(urls.length).toBeGreaterThan(0);
      expect(urls.every((url) => url.startsWith(`/templates/${template.id}/`))).toBe(true);
    }
  });

  it('keeps body copy readable on every page surface', () => {
    for (const template of SITE_TEMPLATES) {
      const { surface, ink } = template.tokens;
      expect(contrastRatio(surface, ink)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('carries real shop facts and never invents prices', () => {
    const doc = buildTemplateSite('coza', shop, NOW);
    const text = JSON.stringify(doc.pages);
    expect(text).toContain('01700000000');
    expect(text).toContain('Inside Dhaka');
    expect(text).not.toMatch(/\$\d/);
  });

  it('recommends trade-relevant templates first', () => {
    expect(templatesForBusinessType('fashion').map((template) => template.id)).toContain('coza');
    expect(templatesForBusinessType('home').map((template) => template.id)).toContain(
      'pillow-home',
    );
    expect(templatesForBusinessType('groceries').map((template) => template.id)).toContain(
      'tasty-table',
    );
  });

  it('falls back to the house starter for an unknown template id', () => {
    const doc = buildTemplateSite('not-a-template', shop, NOW);
    expect(siteDocumentSchema.safeParse(doc).success).toBe(true);
    expect(doc.pages.home?.[0]?.imageUrl).toBeUndefined();
    expect(JSON.stringify(doc.pages)).not.toContain('/templates/');
  });
});
