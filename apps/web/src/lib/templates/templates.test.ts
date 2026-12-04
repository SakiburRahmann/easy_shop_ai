import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_TAXONOMY, PageBuilderASTSchema } from '@easyshop/shared';
import { AGENCY_TEMPLATES, getTemplatesForCategory, instantiateTemplateAst } from './index';

describe('26 Agency Templates across all 13 PRD business categories', () => {
  it('provides 2 distinct templates for every one of the 13 categories and matches every subcategory', () => {
    assert.equal(AGENCY_TEMPLATES.length, 26);
    for (const category of BUSINESS_TAXONOMY) {
      const catTemplates = getTemplatesForCategory(category.id);
      assert.ok(
        catTemplates.length >= 2,
        `Category ${category.id} expected >= 2 templates, got ${catTemplates.length}`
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

  it('instantiates valid PageBuilderAST JSON passing Zod schema for all 26 templates', () => {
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
