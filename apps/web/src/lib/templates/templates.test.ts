import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_TAXONOMY, PageBuilderASTSchema } from '@easyshop/shared';
import { AGENCY_TEMPLATES, getTemplatesForCategory, instantiateTemplateAst } from './index';

describe('39 Agency Templates across all 13 PRD business categories', () => {
  it('provides 3 distinct templates for every one of the 13 categories and matches every subcategory', () => {
    assert.equal(AGENCY_TEMPLATES.length, 39);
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

  it('instantiates valid PageBuilderAST JSON passing Zod schema for all 39 templates', () => {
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
