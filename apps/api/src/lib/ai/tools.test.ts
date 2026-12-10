import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst } from '@easyshop/shared';
import {
  applyAstMutations,
  buildStoreAiSystemPrompt,
  detectHumanHandoffRequest,
  sanitizeAstDeep,
  validateAndSanitizeAst,
} from './tools.js';

test('detects human handoff phrases accurately', () => {
  assert.equal(detectHumanHandoffRequest('Please connect me to a human store owner'), true);
  assert.equal(detectHumanHandoffRequest('What colors are available?'), false);
});

test('sanitizes XSS payloads in storefront AST', () => {
  const ast = createDefaultAst({ storeName: '<b>Studio</b> Nova', tagline: '<script>alert(1)</script>Crafted' });
  ast.header.logoUrl = 'javascript:alert(1)';
  const clean = validateAndSanitizeAst(ast);
  assert.equal(clean.header.logoText, 'Studio Nova');
  assert.equal(clean.header.logoUrl, '');
});

test('applies Seller AI AST mutations and preserves valid schema', () => {
  const ast = createDefaultAst({ storeName: 'Atelier Test', tagline: 'Original' });
  const heroId = ast.pages[0]!.sections[0]!.id;
  const updated = applyAstMutations(ast, [
    { op: 'update_theme', patch: { palette: { primary: '#0F172A' } } },
    { op: 'update_section', pageSlug: 'home', sectionId: heroId, patch: { props: { headline: 'Summer Drop' } } },
  ]);
  assert.equal(updated.theme.palette.primary, '#0F172A');
  assert.equal(updated.pages[0]!.sections[0]!.props.headline, 'Summer Drop');
});

test('builds Store AI system prompt with rules and FAQs', () => {
  const prompt = buildStoreAiSystemPrompt({
    storeName: 'SonicLabs Audio',
    personaName: 'Pulse',
    tone: 'crisp and technical',
    systemRules: 'Highlight 2-year warranty.',
    faqs: [{ question: 'Warranty?', answer: '2 years included.' }],
  });
  assert.match(prompt, /SonicLabs Audio/);
  assert.match(prompt, /Highlight 2-year warranty/);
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
