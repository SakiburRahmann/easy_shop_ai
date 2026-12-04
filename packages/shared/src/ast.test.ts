import test from 'node:test';
import assert from 'node:assert/strict';
import { PageBuilderASTSchema, createDefaultAst, getPageBySlug, isSafeHttpOrRelativeUrl } from './ast.js';
import { BUSINESS_TAXONOMY, isValidCategoryPair } from './taxonomy.js';
import { CreateStoreSchema } from './schemas.js';

test('BUSINESS_TAXONOMY has exact 13 categories and valid subcategory lookup', () => {
  assert.equal(BUSINESS_TAXONOMY.length, 13);
  assert.equal(isValidCategoryPair('fashion-apparel', 'clothing-store'), true);
  assert.equal(isValidCategoryPair('fashion-apparel', 'nonexistent'), false);
});

test('createDefaultAst produces valid PageBuilderAST passing Zod schema', () => {
  const ast = createDefaultAst({ storeName: 'Atelier Lumina', tagline: 'Modern homeware' });
  const parsed = PageBuilderASTSchema.safeParse(ast);
  assert.equal(parsed.success, true);
  assert.equal(getPageBySlug(ast, 'home').slug, 'home');
  assert.equal(getPageBySlug(ast, 'contact').sections.some((s) => s.type === 'lead_contact_form'), true);
});

test('XSS URLs like javascript: are rejected by SafeUrlSchema and AST', () => {
  assert.equal(isSafeHttpOrRelativeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpOrRelativeUrl('https://images.unsplash.com/photo-1'), true);
  const badStore = CreateStoreSchema.safeParse({
    name: 'Test Store',
    slug: 'test-store',
    categoryId: 'fashion-apparel',
    subcategoryId: 'clothing-store',
    logoUrl: 'javascript:alert(1)',
  });
  assert.equal(badStore.success, false);
});
