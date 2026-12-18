import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst } from './ast.js';
import { sanitizeAstDeep, sanitizeImageUrl, sanitizeText, sanitizeUrl, validateAndSanitizeAst } from './sanitize.js';

test('sanitizes XSS payloads in storefront AST', () => {
  const ast = createDefaultAst({ storeName: '<b>Studio</b> Nova', tagline: '<script>alert(1)</script>Crafted' });
  ast.header.logoUrl = 'javascript:alert(1)';
  const clean = validateAndSanitizeAst(ast);
  assert.equal(clean.header.logoText, 'Studio Nova');
  assert.equal(clean.header.logoUrl, '');
});

test('sanitizeAstDeep blocks protocol-relative, backslash, control-char, and SVG data URLs (ARCH-02)', () => {
  const ast = createDefaultAst({ storeName: 'Studio Test', tagline: 'Crafted' });
  ast.header.logoUrl = '//evil.example/logo.png';
  const hero = ast.pages[0]!.sections[0]!;
  hero.props.ctaHref = '/\\evil.example/redirect';
  hero.props.secondaryCtaHref = '/products\r\nLocation: https://evil.example';
  hero.props.backgroundImageUrl = 'data:image/svg+xml;base64,PHN2Zy8+';
  const clean = validateAndSanitizeAst(ast);
  assert.equal(clean.header.logoUrl, '');
  assert.equal(clean.pages[0]!.sections[0]!.props.ctaHref, '');
  assert.equal(clean.pages[0]!.sections[0]!.props.secondaryCtaHref, '');
  assert.equal(clean.pages[0]!.sections[0]!.props.backgroundImageUrl, '');

  assert.equal(sanitizeAstDeep({ ogImage: 'data:image/svg+xml;base64,PHN2Zy8+' }).ogImage, '');
  assert.equal(sanitizeAstDeep({ ctaHref: 'data:image/png;base64,AAAA' }).ctaHref, '');
  assert.equal(sanitizeAstDeep({ logoUrl: 'data:image/png;base64,AAAA' }).logoUrl, '');
  assert.equal(sanitizeAstDeep({ imageUrl: 'data:image/png;base64,AAAA' }).imageUrl, 'data:image/png;base64,AAAA');
});

test('sanitizeUrl keeps relative and safe absolute URLs, drops javascript/data/control-char forms', () => {
  assert.equal(sanitizeUrl('/stores/atelier'), '/stores/atelier');
  assert.equal(sanitizeUrl('#collections'), '#collections');
  assert.equal(sanitizeUrl('https://cdn.example.com/a.png'), 'https://cdn.example.com/a.png');
  assert.equal(sanitizeUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(sanitizeUrl('//evil.example'), undefined);
  assert.equal(sanitizeUrl('/\\evil.example'), undefined);
  assert.equal(sanitizeUrl('/a\r\nb'), undefined);
  assert.equal(sanitizeUrl('   '), undefined);
  assert.equal(sanitizeUrl(42), undefined);
});

test('sanitizeImageUrl allows raster data URLs and relative paths, rejects SVG and remote non-image policy violations', () => {
  assert.equal(sanitizeImageUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(sanitizeImageUrl('/img/hero.webp'), '/img/hero.webp');
  assert.equal(sanitizeImageUrl('data:image/svg+xml;base64,PHN2Zy8+'), undefined);
  assert.equal(sanitizeImageUrl('//cdn.evil.example/x.png'), undefined);
  assert.equal(sanitizeImageUrl(''), undefined);
});

test('sanitizeText strips tags (innerText semantics), clamps to maxLen', () => {
  // Markup removed; block content survives as INERT text (no tag can exist
  // in the output because no '<' does).
  assert.equal(sanitizeText('<script>alert(1)</script>Crafted'), 'alert(1)Crafted');
  assert.equal(sanitizeText('<b>Bold</b> Nova'), 'Bold Nova');
  assert.equal(sanitizeText('A'.repeat(50), 10), 'A'.repeat(10));
  assert.equal(sanitizeText(123), '');
  assert.equal(sanitizeText(null), '');
});

test('sanitizeText is recombination-proof: hybrid fragments cannot reassemble into a tag', () => {
  // One-pass strippers recombine this into a live <script>alert(1)</script>.
  const hybrid = '<scr<script></script>ipt>alert(1)</scr</script>ipt>';
  const clean = sanitizeText(hybrid);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('<'), false);
  // Plain text with a stray comparison bracket keeps its words, loses the '<'.
  assert.equal(sanitizeText('a < b'), 'a  b');
});

test('sanitizeText drops malformed tag spans and unterminated tails safely', () => {
  // Whitespace/junk inside the "tag" — dropped to the first '>', no regex bypass.
  assert.equal(sanitizeText('<script >x</script >y'), 'xy');
  assert.equal(sanitizeText('</script\t\n bar>tail'), 'tail');
  // Unterminated script chunk (no closing '>'): bracket dropped, tail kept inert.
  const clean = sanitizeText('a <script alert(1)');
  assert.equal(clean.includes('<'), false);
  assert.equal(clean.includes('script'), true); // inert text residue only
});

test('validateAndSanitizeAst rejects a structurally invalid AST via the shared Zod schema', () => {
  assert.throws(() => validateAndSanitizeAst({ header: 'not-an-object' }));
});
