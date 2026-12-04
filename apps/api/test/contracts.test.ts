/**
 * Contract + helper unit tests (fast, no network).
 * Live E2E verification happens against the deployed Worker (see HANDOFF_LOG).
 */
import { describe, it, expect } from 'vitest';
import { CATEGORIES, findCategory, ALL_SUBCATEGORY_SLUGS } from '../src/contracts/taxonomy';
import { paginationQuery, encodeCursor } from '../src/lib/pagination';
import { HttpError, badRequest, notFound } from '../src/lib/http';
import { pgEscape, ilikePattern, taxonomyParams } from '../src/routes/helpers';

describe('taxonomy', () => {
  it('has exactly 13 categories per PRD §3.5', () => {
    expect(CATEGORIES).toHaveLength(13);
  });

  it('exposes every PRD category name verbatim', () => {
    const names = CATEGORIES.map((c) => c.name);
    expect(names).toContain('Fashion & Apparel');
    expect(names).toContain('Beauty & Personal Care');
    expect(names).toContain('Home & Living');
    expect(names).toContain('Food & Drink');
    expect(names).toContain('Electronics & Tech');
    expect(names).toContain('Health & Fitness');
    expect(names).toContain('Baby, Kids & Toys');
    expect(names).toContain('Pets');
    expect(names).toContain('Art, Crafts & Media');
    expect(names).toContain('Automotive & Transport');
    expect(names).toContain('Services, Bookings & Events');
    expect(names).toContain('Digital Products & B2B');
    expect(names).toContain('Other / General Business');
  });

  it('slugs subcategories uniquely and mechanically (DB convention: & removed, accents folded)', () => {
    expect(findCategory('food-drink')?.subcategories.map((s) => s.slug))
      .toEqual(['restaurant-cafe', 'bakery-desserts', 'specialty-food-groceries', 'catering-meal-prep', 'other-food-drink']);
    const unique = new Set(ALL_SUBCATEGORY_SLUGS);
    expect(unique.size).toBe(ALL_SUBCATEGORY_SLUGS.length);
  });
});

describe('pagination', () => {
  it('round-trips offset cursors', () => {
    const cursor = encodeCursor(120);
    const parsed = paginationQuery.parse({ limit: '24', cursor });
    expect(parsed).toEqual({ limit: 24, offset: 120, cursor });
  });

  it('treats malformed cursors as page 0', () => {
    const parsed = paginationQuery.parse({ limit: '10', cursor: '%%%garbage%%%' });
    expect(parsed.offset).toBe(0);
  });

  it('clamps limit to sane bounds', () => {
    expect(() => paginationQuery.parse({ limit: '1000' })).toThrow();
    expect(paginationQuery.parse({}).limit).toBe(24);
  });
});

describe('http errors', () => {
  it('maps helpers to stable codes and statuses', () => {
    const e = badRequest('nope');
    expect(e).toBeInstanceOf(HttpError);
    expect(e.code).toBe('bad_request');
    expect(e.status).toBe(400);
    expect(notFound().code).toBe('not_found');
  });
});

describe('postgrest filter helpers', () => {
  it('strips dangerous characters from user search input', () => {
    expect(pgEscape('red (t-shirt), "limited"')).toBe('red t-shirt limited');
  });

  it('builds quoted ilike patterns', () => {
    expect(ilikePattern('lamp')).toBe('"*lamp*"');
  });

  it('rejects unknown taxonomy slugs', () => {
    expect(() => taxonomyParams('not-a-category')).toThrow();
    expect(taxonomyParams('pets', 'pet-store-supplies')).toEqual({
      category_id: 'eq.pets',
      subcategory_id: 'eq.pet-store-supplies',
    });
  });
});
