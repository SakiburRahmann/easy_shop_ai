import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst } from '@easyshop/shared';
import {
  addPageToAst,
  addSectionToPage,
  createDefaultSectionForType,
  createHistoryState,
  duplicateSectionOnPage,
  moveSectionOnPage,
  pushHistoryState,
  redoHistory,
  removePageFromAst,
  removeSectionFromPage,
  undoHistory,
  updateFooterOnAst,
  updateHeaderOnAst,
  updatePageSeoOnAst,
  updateSectionOnPage,
  updateThemeOnAst,
  validateAst,
} from './editor-history';

describe('editor-history pure AST state machine', () => {
  const baseAst = createDefaultAst({
    storeName: 'Atelier Test',
    tagline: 'Precision essentials',
    templateId: 'fashion-obsidian-editorial',
  });

  it('supports push, undo, and redo cleanly across multiple edits', () => {
    let history = createHistoryState(baseAst);
    const updated1 = updateThemeOnAst(history.present, {
      palette: { accent: '#D97706' },
      radius: 'lg',
    });
    history = pushHistoryState(history, updated1);
    assert.equal(history.present.theme.palette.accent, '#D97706');
    assert.equal(history.past.length, 1);

    const addedSection = createDefaultSectionForType('testimonials');
    const updated2 = addSectionToPage(history.present, 'home', addedSection, 2);
    history = pushHistoryState(history, updated2);
    assert.equal(history.present.pages[0]!.sections[2]!.id, addedSection.id);

    history = undoHistory(history);
    assert.equal(history.present.pages[0]!.sections.some((s) => s.id === addedSection.id), false);
    assert.equal(history.future.length, 1);

    history = redoHistory(history);
    assert.equal(history.present.pages[0]!.sections.some((s) => s.id === addedSection.id), true);
  });

  it('adds, duplicates, moves, updates, and deletes sections cleanly', () => {
    const firstId = baseAst.pages[0]!.sections[0]!.id;
    const secondId = baseAst.pages[0]!.sections[1]!.id;

    let ast = moveSectionOnPage(baseAst, 'home', secondId, 'up');
    assert.equal(ast.pages[0]!.sections[0]!.id, secondId);
    assert.equal(ast.pages[0]!.sections[1]!.id, firstId);

    const dup = duplicateSectionOnPage(ast, 'home', secondId);
    assert.ok(dup.duplicatedId);
    ast = dup.ast;
    assert.equal(ast.pages[0]!.sections[1]!.id, dup.duplicatedId);

    ast = updateSectionOnPage(ast, 'home', dup.duplicatedId!, (sec) => ({
      ...sec,
      visible: false,
      props: { ...sec.props, headline: 'Updated Variant' },
    }));
    assert.equal(ast.pages[0]!.sections[1]!.visible, false);
    assert.equal(ast.pages[0]!.sections[1]!.props.headline, 'Updated Variant');

    ast = removeSectionFromPage(ast, 'home', dup.duplicatedId!);
    assert.equal(ast.pages[0]!.sections.some((s) => s.id === dup.duplicatedId), false);
  });

  it('adds and removes custom pages while protecting the home page', () => {
    let ast = addPageToAst(baseAst, { slug: 'lookbook', title: 'Lookbook' });
    assert.equal(ast.pages.some((p) => p.slug === 'lookbook'), true);
    assert.equal(ast.header.navItems.some((n) => n.href === '#lookbook'), true);

    ast = removePageFromAst(ast, 'home');
    assert.equal(ast.pages.some((p) => p.slug === 'home'), true);

    ast = removePageFromAst(ast, 'lookbook');
    assert.equal(ast.pages.some((p) => p.slug === 'lookbook'), false);
  });

  it('rejects unsafe javascript: URLs via Zod validation', () => {
    const validCheck = validateAst(baseAst);
    assert.equal(validCheck.ok, true);

    const broken = updateSectionOnPage(baseAst, 'home', 'sec-hero', (sec) => ({
      ...sec,
      props: { ...sec.props, ctaPrimaryHref: 'javascript:alert(1)' },
    }));
    // Section props are record<unknown>, but header/footer URLs are validated strictly by SafeUrlSchema
    broken.header.navItems.push({ id: 'bad', label: 'XSS', href: 'javascript:alert(1)' });
    const invalidCheck = validateAst(broken);
    assert.equal(invalidCheck.ok, false);
  });

  it('updates header nav items and footer columns cleanly', () => {
    const withHeader = updateHeaderOnAst(baseAst, {
      logoText: 'Renamed Atelier',
      variant: 'editorial',
      navItems: [
        ...baseAst.header.navItems,
        { id: 'nav-custom', label: 'Journal', href: '#journal' },
      ],
    });
    assert.equal(withHeader.header.logoText, 'Renamed Atelier');
    assert.equal(withHeader.header.variant, 'editorial');
    assert.ok(withHeader.header.navItems.some((n) => n.href === '#journal'));

    const withFooter = updateFooterOnAst(withHeader, {
      copyrightText: '© 2026 Renamed Atelier',
      newsletterEnabled: false,
      columns: [
        {
          id: 'col-1',
          title: 'Shop',
          links: [{ label: 'All Goods', href: '#featured-products' }],
        },
      ],
    });
    assert.equal(withFooter.footer.newsletterEnabled, false);
    assert.equal(withFooter.footer.columns.length, 1);
    assert.equal(validateAst(withFooter).ok, true);
  });

  it('updates per-page SEO title, description, and ogImage cleanly', () => {
    const updated = updatePageSeoOnAst(baseAst, 'home', {
      title: 'Atelier Test — Winter Lookbook',
      description: 'Curated winter garments.',
      ogImage: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?w=1200',
    });
    assert.equal(updated.pages[0]!.seo.title, 'Atelier Test — Winter Lookbook');
    assert.equal(updated.pages[0]!.seo.description, 'Curated winter garments.');
    assert.equal(validateAst(updated).ok, true);
  });
});
