import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { CreateProductSchema, UpdateProductSchema } from '@easyshop/shared';

/**
 * Size guide (migration 2018) wiring tests. Two layers:
 *
 * 1. RUNTIME — the shared zod boundary the seller route actually parses with
 *    (CreateProductSchema / UpdateProductSchema): valid charts survive and
 *    come out sanitizeText'd; malformed ones get a clean VALIDATION_ERROR.
 *
 * 2. SOURCE PINS — the same repo precedent as auth-chat-stores.test.ts
 *    ("products select must include brand"): assert the seller route persists
 *    the column on insert AND update, and that mapProductRow flows it to the
 *    PDP wire. A silent drop of the field would pass every other gate.
 */

const SELLER_SRC = fs.readFileSync(path.resolve(import.meta.dirname, './seller.ts'), 'utf8');
const MAPPERS_SRC = fs.readFileSync(path.resolve(import.meta.dirname, '../lib/mappers.ts'), 'utf8');

const PRODUCT_BASE = {
  title: 'Merino Crew Sweater',
  slug: 'merino-crew-sweater',
  categoryId: 'fashion-apparel',
  subcategoryId: 'clothing-store',
  priceCents: 8900,
};

const VALID_GUIDE = {
  unit: 'cm',
  columns: ['Chest', 'Waist', 'Length'],
  rows: [
    { label: 'S', cells: ['96', '78', '66'] },
    { label: 'M', cells: ['102', '84', '68'] },
    { label: 'L', cells: ['110', '92', '70'] },
  ],
};

test('create payload accepts a size guide, sanitizes its strings, and persists size_guide', () => {
  const parsed = CreateProductSchema.parse({
    ...PRODUCT_BASE,
    sizeGuide: { ...VALID_GUIDE, note: ' <i>Garment-flat</i>, hand-measured ' },
  });
  assert.ok(parsed.sizeGuide);
  assert.equal(parsed.sizeGuide.note, 'Garment-flat, hand-measured');
  assert.equal(parsed.sizeGuide.rows.length, 3);
  assert.ok(
    SELLER_SRC.includes('size_guide: body.sizeGuide ?? null'),
    'seller product insert must persist the size_guide column'
  );
});

test('update payload supports partial size-guide patches (including explicit clear)', () => {
  const patched = UpdateProductSchema.parse({ sizeGuide: VALID_GUIDE });
  assert.equal(patched.sizeGuide?.columns.length, 3);
  const cleared = UpdateProductSchema.parse({ sizeGuide: null });
  assert.equal(cleared.sizeGuide, null);
  assert.ok(
    SELLER_SRC.includes('if (body.sizeGuide !== undefined) updates.size_guide = body.sizeGuide;'),
    'seller product update must map sizeGuide to the size_guide column'
  );
});

test('malformed size guides are rejected at the validation boundary', () => {
  assert.equal(
    CreateProductSchema.safeParse({
      ...PRODUCT_BASE,
      sizeGuide: { ...VALID_GUIDE, rows: [{ label: 'S', cells: ['96'] }] },
    }).success,
    false,
    'cell/column mismatch must fail'
  );
  assert.equal(
    CreateProductSchema.safeParse({
      ...PRODUCT_BASE,
      sizeGuide: { unit: '', columns: ['Chest'], rows: [{ label: 'S', cells: ['96'] }] },
    }).success,
    false,
    'empty unit must fail'
  );
  assert.equal(
    UpdateProductSchema.safeParse({ sizeGuide: { unit: 'cm', columns: [], rows: [] } }).success,
    false,
    'empty chart must fail'
  );
});

test('mapProductRow flows size_guide to the PDP wire as sizeGuide', () => {
  assert.ok(
    MAPPERS_SRC.includes('row.size_guide'),
    'mapProductRow must read the size_guide column'
  );
  assert.ok(
    MAPPERS_SRC.includes('sizeGuide: row.size_guide as SizeGuideDTO'),
    'mapProductRow must emit the camelCase sizeGuide field'
  );
});
