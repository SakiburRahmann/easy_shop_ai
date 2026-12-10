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
  assert.equal(isSafeHttpOrRelativeUrl('//evil.example/phish'), false);
  assert.equal(isSafeHttpOrRelativeUrl('/\\evil.example/phish'), false);
  assert.equal(isSafeHttpOrRelativeUrl('/stores/atelier'), true);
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

test('composable elements and element_canvas section pass PageBuilderASTSchema and block SVG XSS data URLs', () => {
  const ast = createDefaultAst({ storeName: 'Studio Nord' });
  ast.pages[0]!.sections.push({
    id: 'sec-canvas-1',
    type: 'element_canvas',
    label: 'Free-Form Grid',
    variant: 'default',
    visible: true,
    columns: 2,
    props: { title: 'Lookbook Notes', subtitle: 'Crafted details' },
    elements: [
      {
        id: 'el-h1',
        type: 'heading',
        content: 'Hand-finished wool',
        style: { fontSizePx: 28, fontWeight: '600', textAlign: 'left' },
      },
      {
        id: 'el-cta',
        type: 'button',
        content: 'Explore Collection',
        href: '#featured-products',
        buttonVariant: 'solid',
      },
    ],
    style: { paddingY: 'lg', align: 'left' },
    animation: { entrance: 'fade', hoverEffect: 'lift', durationMs: 400 },
  });
  assert.equal(PageBuilderASTSchema.safeParse(ast).success, true);

  ast.pages[0]!.sections[ast.pages[0]!.sections.length - 1]!.elements!.push({
    id: 'el-xss',
    type: 'image',
    imageUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
  });
  assert.equal(PageBuilderASTSchema.safeParse(ast).success, false);
});

test('isSafeHttpOrRelativeUrl rejects control characters in URLs', () => {
  assert.equal(isSafeHttpOrRelativeUrl('/products\r\nLocation: https://evil.example'), false);
});
