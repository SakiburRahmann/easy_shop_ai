import { describe, expect, it } from 'vitest';
import {
  SITE_PAGE_KEYS,
  addElement,
  addSection,
  buildStarterSite,
  deleteElement,
  deleteSection,
  duplicateSection,
  moveSection,
  newElement,
  newSection,
  parseSiteDocument,
  repairSiteDocument,
  siteDocumentSchema,
  updateElement,
  updateSection,
  type SiteDocument,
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

function starter(): SiteDocument {
  return buildStarterSite(shop, 'classic', '2026-01-01T00:00:00.000Z');
}

describe('buildStarterSite', () => {
  it('creates every built-in page with a valid document', () => {
    const doc = starter();
    expect(siteDocumentSchema.safeParse(doc).success).toBe(true);
    for (const page of SITE_PAGE_KEYS) {
      expect(doc.pages[page]?.length).toBeGreaterThan(0);
    }
    expect(doc.header.nav.every((link) => link.page in doc.pages)).toBe(true);
  });

  it('uses only real shop facts in the starter (no invented commerce)', () => {
    const doc = starter();
    const serialized = JSON.stringify(doc);
    expect(serialized).toContain('01700000000');
    expect(serialized).toContain('Inside Dhaka');
    expect(serialized).toContain('Exchange within 7 days.');
    // No fabricated prices, ratings or years.
    expect(serialized).not.toMatch(/\$\d|4\.9 ★|12\+ years/i);
  });

  it('derives tokens from the requested template', () => {
    const classic = buildStarterSite(shop, 'classic');
    const boutique = buildStarterSite(shop, 'boutique');
    expect(classic.tokens.font).toBe('sans');
    expect(boutique.tokens.font).toBe('serif');
    expect(boutique.templateId).toBe('boutique');
  });
});

describe('section operations', () => {
  it('adds, updates, moves, duplicates and deletes without mutating input', () => {
    const doc = starter();
    const original = JSON.stringify(doc);
    const section = newSection('rich-text', { heading: 'Hello' });

    const added = addSection(doc, 'home', section);
    expect(added.pages.home).toHaveLength((doc.pages.home?.length ?? 0) + 1);
    expect(JSON.stringify(doc)).toBe(original);

    const updated = updateSection(added, 'home', section.id, { heading: 'Updated' });
    expect(updated.pages.home?.find((entry) => entry.id === section.id)?.heading).toBe('Updated');

    const duplicated = duplicateSection(updated, 'home', section.id);
    const copies = duplicated.pages.home ?? [];
    expect(copies).toHaveLength((updated.pages.home?.length ?? 0) + 1);
    expect(new Set(copies.map((entry) => entry.id)).size).toBe(copies.length);
    expect(copies.at(-1)?.label).toContain('(copy)');

    const moved = moveSection(duplicated, 'home', section.id, 'down');
    const movedIndex = (moved.pages.home ?? []).findIndex((entry) => entry.id === section.id);
    const originalIndex = (duplicated.pages.home ?? []).findIndex(
      (entry) => entry.id === section.id,
    );
    expect(movedIndex).toBe(originalIndex + 1);

    const removed = deleteSection(moved, 'home', section.id);
    expect(removed.pages.home?.some((entry) => entry.id === section.id)).toBe(false);
  });

  it('never removes the last section of a page', () => {
    const doc = starter();
    const about = doc.pages.about ?? [];
    expect(about).toHaveLength(1);
    const after = deleteSection(doc, 'about', about[0]!.id);
    expect(after.pages.about).toHaveLength(1);
  });
});

describe('element operations', () => {
  it('manages elements inside a canvas section', () => {
    const base = starter();
    const canvas = newSection('element-canvas');
    const doc = addSection(base, 'home', canvas);
    const heading = newElement('heading');

    const withElement = addElement(doc, 'home', canvas.id, heading);
    expect(withElement.pages.home?.find((entry) => entry.id === canvas.id)?.elements).toHaveLength(
      1,
    );

    const edited = updateElement(withElement, 'home', canvas.id, heading.id, {
      content: 'New copy',
    });
    expect(edited.pages.home?.find((entry) => entry.id === canvas.id)?.elements?.[0]?.content).toBe(
      'New copy',
    );

    const cleared = deleteElement(edited, 'home', canvas.id, heading.id);
    expect(cleared.pages.home?.find((entry) => entry.id === canvas.id)?.elements).toHaveLength(0);
  });
});

describe('repairSiteDocument', () => {
  it('repairs unreadable palettes', () => {
    const doc = starter();
    const broken: SiteDocument = {
      ...doc,
      tokens: { ...doc.tokens, surface: '#ffffff', ink: '#fefefe', muted: '#fdfdfd' },
    };
    const repaired = repairSiteDocument(broken);
    expect(repaired.tokens.ink).not.toBe('#fefefe');
    expect(repaired.tokens.muted).not.toBe('#fdfdfd');
  });

  it('rebuilds empty pages and drops nav links that do not exist', () => {
    const doc = starter();
    const broken = {
      ...doc,
      pages: { ...doc.pages, home: [] },
      header: {
        ...doc.header,
        nav: [
          { label: 'Home', page: 'home' },
          { label: 'Ghost', page: 'does-not-exist' },
        ],
      },
    } as unknown as SiteDocument;
    const repaired = repairSiteDocument(broken);
    expect(repaired.pages.home?.length).toBeGreaterThan(0);
    expect(repaired.header.nav.map((link) => link.page)).toEqual(['home']);
    expect(siteDocumentSchema.safeParse(repaired).success).toBe(true);
  });

  it('deduplicates section ids so selection stays stable', () => {
    const doc = starter();
    const first = doc.pages.home?.[0];
    expect(first).toBeDefined();
    const broken = {
      ...doc,
      pages: { ...doc.pages, home: [first!, { ...first!, label: 'Clone' }] },
    } as SiteDocument;
    const repaired = repairSiteDocument(broken);
    const ids = (repaired.pages.home ?? []).map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('parseSiteDocument', () => {
  it('rejects garbage instead of throwing', () => {
    expect(parseSiteDocument(null)).toBeNull();
    expect(parseSiteDocument({ version: 2 })).toBeNull();
    expect(parseSiteDocument('nope')).toBeNull();
    expect(parseSiteDocument([])).toBeNull();
  });

  it('accepts and repairs a stored starter document', () => {
    const parsed = parseSiteDocument(starter());
    expect(parsed).not.toBeNull();
    expect(parsed?.pages.home?.length).toBeGreaterThan(0);
  });
});
