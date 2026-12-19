/**
 * Size-guide draft helpers (migration 2018 — owner directive (c)/(d)
 * residual "size guide"). Pure logic shared by the seller product form
 * (draft editing + honest pre-save validation, mirroring the wholesale /
 * variant draft parsers) and the unsaved-changes snapshot.
 *
 * The wire shape and caps live in @easyshop/shared's SizeGuideSchema — this
 * module never invents a second validation rule that could drift from it;
 * it only pre-validates the same invariants with friendlier messages so the
 * seller sees "Row 3 needs 4 measurement cells" instead of a zod path.
 */

import type { SizeGuideDTO } from '@easyshop/shared';

export interface SizeGuideDraftRow {
  label: string;
  cells: string[];
}

export interface SizeGuideDraft {
  unit: string;
  note: string;
  columns: string[];
  rows: SizeGuideDraftRow[];
}

/** Caps mirror shared SizeGuideSchema (8 columns x 14 rows, string lengths). */
export const SIZE_GUIDE_MAX_COLUMNS = 8;
export const SIZE_GUIDE_MAX_ROWS = 14;
export const SIZE_GUIDE_COLUMN_MAX = 16;
export const SIZE_GUIDE_LABEL_MAX = 24;
export const SIZE_GUIDE_CELL_MAX = 16;
export const SIZE_GUIDE_NOTE_MAX = 280;
export const SIZE_GUIDE_UNIT_MAX = 8;

/** A usable starting chart — sellers edit it, never stare at a blank grid. */
export function emptySizeGuideDraft(): SizeGuideDraft {
  return {
    unit: 'cm',
    note: '',
    columns: ['Chest', 'Waist', 'Length'],
    rows: [
      { label: 'S', cells: ['', '', ''] },
      { label: 'M', cells: ['', '', ''] },
      { label: 'L', cells: ['', '', ''] },
    ],
  };
}

export function sizeGuideDraftFromGuide(guide: SizeGuideDTO): SizeGuideDraft {
  return {
    unit: guide.unit,
    note: guide.note ?? '',
    columns: [...guide.columns],
    rows: guide.rows.map((r) => ({ label: r.label, cells: [...r.cells] })),
  };
}

export type SizeGuideParseResult = { error: string } | { guide: SizeGuideDTO | null };

const trim = (v: string) => v.trim();

/**
 * Honest pre-save validation of the seller draft. Every rule here mirrors a
 * SizeGuideSchema constraint; anything that passes here passes the API schema
 * (and anything the API would reject is already explained in plain language).
 */
export function parseSizeGuideDraft(draft: SizeGuideDraft | null): SizeGuideParseResult {
  if (!draft) return { guide: null };
  const unit = trim(draft.unit);
  if (!unit) return { error: 'Size guide needs a measurement unit (e.g. cm or in).' };
  if (unit.length > SIZE_GUIDE_UNIT_MAX) {
    return { error: `Size guide unit must be at most ${SIZE_GUIDE_UNIT_MAX} characters.` };
  }

  const columns = draft.columns.map(trim);
  if (columns.length < 1) return { error: 'Size guide needs at least one measurement column.' };
  if (columns.length > SIZE_GUIDE_MAX_COLUMNS) {
    return { error: `Size guide allows at most ${SIZE_GUIDE_MAX_COLUMNS} columns.` };
  }
  const emptyColumn = columns.findIndex((c) => !c);
  if (emptyColumn !== -1) {
    return { error: `Column ${emptyColumn + 1} needs a name (e.g. Chest, Waist, Length).` };
  }
  if (columns.some((c) => c.length > SIZE_GUIDE_COLUMN_MAX)) {
    return { error: `Column names must be at most ${SIZE_GUIDE_COLUMN_MAX} characters.` };
  }

  if (draft.rows.length < 1) return { error: 'Size guide needs at least one size row.' };
  if (draft.rows.length > SIZE_GUIDE_MAX_ROWS) {
    return { error: `Size guide allows at most ${SIZE_GUIDE_MAX_ROWS} rows.` };
  }
  for (let i = 0; i < draft.rows.length; i++) {
    const row = draft.rows[i]!;
    const label = trim(row.label);
    if (!label) return { error: `Row ${i + 1} needs a size label (e.g. S, M, L or numeric sizes).` };
    if (label.length > SIZE_GUIDE_LABEL_MAX) {
      return { error: `Row ${i + 1} label must be at most ${SIZE_GUIDE_LABEL_MAX} characters.` };
    }
    if (row.cells.length !== columns.length) {
      return {
        error: `Row ${i + 1} needs exactly one cell per column (${columns.length}).`,
      };
    }
    const emptyCell = row.cells.findIndex((c) => !trim(c));
    if (emptyCell !== -1) {
      return { error: `Row ${i + 1}, column "${columns[emptyCell]}" needs a value (use "-" if it does not apply).` };
    }
    if (row.cells.some((c) => trim(c).length > SIZE_GUIDE_CELL_MAX)) {
      return { error: `Row ${i + 1} cell values must be at most ${SIZE_GUIDE_CELL_MAX} characters.` };
    }
  }

  const note = trim(draft.note);
  if (note.length > SIZE_GUIDE_NOTE_MAX) {
    return { error: `Size guide note must be at most ${SIZE_GUIDE_NOTE_MAX} characters.` };
  }

  const guide: SizeGuideDTO = {
    unit,
    columns,
    rows: draft.rows.map((r) => ({ label: trim(r.label), cells: r.cells.map(trim) })),
  };
  if (note) guide.note = note;
  return { guide };
}

/** Snapshot encoding for the unsaved-changes guard: stable, deep-comparable. */
export function serializeSizeGuideForSnapshot(draft: SizeGuideDraft | null): string | null {
  if (!draft) return null;
  // Intentionally the RAW draft (not the parsed guide): the guard must detect
  // drift even while the draft is mid-edit and not yet valid.
  return JSON.stringify({
    unit: trim(draft.unit),
    note: trim(draft.note),
    columns: draft.columns.map(trim),
    rows: draft.rows.map((r) => ({ label: trim(r.label), cells: r.cells.map(trim) })),
  });
}
