import test from 'node:test';
import assert from 'node:assert/strict';

import {
  emptySizeGuideDraft,
  parseSizeGuideDraft,
  serializeSizeGuideForSnapshot,
  sizeGuideDraftFromGuide,
} from './size-guide-helpers';

const VALID_DRAFT = {
  unit: 'cm',
  note: 'Measured flat',
  columns: ['Chest', 'Waist'],
  rows: [
    { label: 'S', cells: ['92', '74'] },
    { label: 'M', cells: [' 98 ', '80'] },
  ],
};

test('emptySizeGuideDraft gives the seller an editable starting skeleton', () => {
  const draft = emptySizeGuideDraft();
  assert.ok(draft.columns.length >= 1);
  assert.ok(draft.rows.length >= 1);
  assert.ok(draft.rows.every((r) => r.cells.length === draft.columns.length));
  // The skeleton ships EMPTY cells on purpose: no fabricated measurements.
  // Saving without filling them fails with plain-language guidance instead.
  const parsed = parseSizeGuideDraft(draft);
  assert.ok('error' in parsed, 'an untouched skeleton must not silently parse into a chart');
  assert.ok(parsed.error.includes('needs a value'), parsed.error);
});

test('parseSizeGuideDraft(null) yields an explicit null guide (clears on update)', () => {
  assert.deepEqual(parseSizeGuideDraft(null), { guide: null });
});

test('parseSizeGuideDraft trims every field and only keeps a non-empty note', () => {
  const parsed = parseSizeGuideDraft(VALID_DRAFT);
  assert.ok(!('error' in parsed));
  if (!('guide' in parsed) || !parsed.guide) throw new Error('expected guide');
  assert.equal(parsed.guide.unit, 'cm');
  assert.equal(parsed.guide.note, 'Measured flat');
  assert.equal(parsed.guide.rows[1]!.cells[0], '98');
});

test('parseSizeGuideDraft keeps guide null when the note is blank', () => {
  const parsed = parseSizeGuideDraft({ ...VALID_DRAFT, note: '   ' });
  assert.ok(!('error' in parsed));
  if (!('guide' in parsed) || !parsed.guide) throw new Error('expected guide');
  assert.equal('note' in parsed.guide, false);
});

test('parseSizeGuideDraft explains every seller-visible failure in plain language', () => {
  const cases: Array<[unknown, string]> = [
    [{ ...VALID_DRAFT, unit: '  ' }, 'measurement unit'],
    [{ ...VALID_DRAFT, columns: [] }, 'at least one measurement column'],
    [{ ...VALID_DRAFT, columns: ['Chest', '  '] }, 'Column 2 needs a name'],
    [{ ...VALID_DRAFT, rows: [] }, 'at least one size row'],
    [{ ...VALID_DRAFT, rows: [{ label: '', cells: ['1', '2'] }] }, 'Row 1 needs a size label'],
    [
      { ...VALID_DRAFT, rows: [{ label: 'S', cells: ['1'] }] },
      'exactly one cell per column',
    ],
    [
      { ...VALID_DRAFT, rows: [{ label: 'S', cells: ['1', ''] }] },
      'column "Waist" needs a value',
    ],
    [{ ...VALID_DRAFT, note: 'x'.repeat(281) }, 'at most 280 characters'],
  ];
  for (const [draft, expectedFragment] of cases) {
    const parsed = parseSizeGuideDraft(draft as never);
    assert.ok('error' in parsed, `expected an error for ${JSON.stringify(draft)}`);
    assert.ok(
      parsed.error.toLowerCase().includes(expectedFragment.toLowerCase()),
      `error "${parsed.error}" should mention "${expectedFragment}"`
    );
  }
});

test('sizeGuideDraftFromGuide round-trips a parsed guide losslessly', () => {
  const parsed = parseSizeGuideDraft(VALID_DRAFT);
  assert.ok(!('error' in parsed));
  if (!('guide' in parsed) || !parsed.guide) throw new Error('expected guide');
  const draft = sizeGuideDraftFromGuide(parsed.guide);
  const reparsed = parseSizeGuideDraft(draft);
  assert.deepEqual(reparsed, { guide: parsed.guide });
});

test('serializeSizeGuideForSnapshot encodes the RAW draft so mid-edit invalid state still counts as dirty', () => {
  assert.equal(serializeSizeGuideForSnapshot(null), null);
  const serialized = serializeSizeGuideForSnapshot({
    ...VALID_DRAFT,
    rows: [{ label: 'S', cells: ['92'] }], // invalid (cell count) but still a real edit
  });
  assert.ok(serialized, 'non-null draft serializes to a string');
  assert.ok(JSON.parse(serialized).rows[0].cells.length === 1);
  // Trimming is part of the snapshot so whitespace-only edits do not trip the guard.
  const spaced = serializeSizeGuideForSnapshot({ ...VALID_DRAFT, unit: ' cm ' });
  const clean = serializeSizeGuideForSnapshot(VALID_DRAFT);
  assert.equal(spaced, clean);
});
