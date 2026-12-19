import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PageBuilderASTSchema,
  SectionTypeSchema,
  SIZE_GUIDE_MAX_CELL_CHARS,
  SIZE_GUIDE_MAX_COLS,
  SIZE_GUIDE_MAX_ROWS,
  createDefaultAst,
  getPageBySlug,
  isSafeHttpOrRelativeUrl,
  parseSizeGuideTable,
} from './ast.js';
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


test('SectionTypeSchema accepts the 18th section type social_wall after the 17th size_guide', () => {
  const types = SectionTypeSchema.options as readonly string[];
  assert.equal(types.length, 18);
  assert.ok(types.includes('size_guide'));
  assert.ok(types.includes('social_wall'));
  const ast = createDefaultAst({ storeName: 'Fit Studio' });
  ast.pages[0]!.sections.push({
    id: 'sec-size-guide',
    type: 'size_guide',
    variant: 'default',
    visible: true,
    props: { title: 'Size Guide', table: 'Size|Chest\nS|88' },
  });
  assert.equal(PageBuilderASTSchema.safeParse(ast).success, true);
});

test('parseSizeGuideTable parses pipe-delimited seller content with shared caps', () => {
  const parsed = parseSizeGuideTable('Size | Chest (cm) | Waist\nS | 88 | 70\nM|94|76\nL|100|82');
  assert.ok(parsed);
  assert.deepEqual(parsed.header, ['Size', 'Chest (cm)', 'Waist']);
  assert.deepEqual(parsed.rows, [['S', '88', '70'], ['M', '94', '76'], ['L', '100', '82']]);

  // Honesty: anything that cannot render as a real table degrades to null so
  // callers render title/note only instead of a fabricated grid.
  assert.equal(parseSizeGuideTable(undefined), null);
  assert.equal(parseSizeGuideTable(null), null);
  assert.equal(parseSizeGuideTable(42), null);
  assert.equal(parseSizeGuideTable(''), null);
  assert.equal(parseSizeGuideTable('   \n  '), null);
  assert.equal(parseSizeGuideTable('onlyonecolumn'), null);
  assert.equal(parseSizeGuideTable('A|B\n\n\n'), null);

  // Caps: 16 body rows max, 8 columns max, 60 chars per cell.
  const manyRows = Array.from({ length: 30 }, (_, i) => `R${i}|x`).join('\n');
  const capped = parseSizeGuideTable(`Size|Value\n${manyRows}`);
  assert.ok(capped);
  assert.equal(capped.rows.length, SIZE_GUIDE_MAX_ROWS);
  const manyCols = Array.from({ length: 20 }, (_, i) => `C${i}`).join('|');
  const cappedCols = parseSizeGuideTable(`${manyCols}\n${manyCols}`);
  assert.ok(cappedCols);
  assert.equal(cappedCols.header.length, SIZE_GUIDE_MAX_COLS);
  const longCell = parseSizeGuideTable(`Size|Note\nS|${'x'.repeat(200)}`);
  assert.ok(longCell);
  assert.equal(longCell.rows[0]![1]!.length, SIZE_GUIDE_MAX_CELL_CHARS);
});
