/**
 * Product CSV contract for Seller bulk import/export (maintainer audit-A).
 *
 * Round-trip guarantee: export produces exactly the header row this importer
 * accepts; import accepts any column ORDER but requires every REQUIRED
 * column to be present (unknown columns are reported as errors, not silently
 * dropped — a silently-ignored column is silent data loss).
 *
 * Variants are intentionally NOT part of CSV v1 (nested rows in flat CSV are
 * an ambiguity magnet); the report says so honestly on import and export.
 */
import { CreateProductSchema, type ProductDTO } from '@easyshop/shared';
import { parseCsv, serializeCsv, stripCsvFormulaGuard, type CsvRow } from './csv.js';

export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_CHARS = 1_500_000;

const REQUIRED_COLUMNS = [
  'title',
  'slug',
  'category_id',
  'subcategory_id',
  'price_cents',
] as const;

const KNOWN_COLUMNS = [
  'sku',
  'title',
  'slug',
  'subtitle',
  'description',
  'brand',
  'fulfillment_type',
  'category_id',
  'subcategory_id',
  'price_cents',
  'compare_at_price_cents',
  'cost_cents',
  'stock_qty',
  'track_inventory',
  'status',
  'tags',
  'images',
] as const;

export const PRODUCT_CSV_HEADER: CsvRow = [...KNOWN_COLUMNS];

export interface CsvRowError {
  row: number;
  field: string;
  message: string;
}

export interface CsvParseResult {
  /** Validated payloads ready to insert (empty when errors exist). */
  inputs: Array<Record<string, unknown>>;
  /** Row-numbered problems (row 0/1 = file-level/header-level fatals). */
  errors: CsvRowError[];
  /** Data rows seen in the file (excludes the header), for honest reporting. */
  dataRowCount: number;
}

function fatal(field: string, message: string): CsvRowError {
  return { row: 0, field, message };
}

function splitList(raw: string): string[] {
  if (raw.trim() === '') return [];
  return raw
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

function toOptionalInt(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  return Number(trimmed);
}

/** Map one data row (already aligned to the known-column order) to a payload. */
function rowToPayload(cells: string[]): Record<string, unknown> {
  // stripCsvFormulaGuard undoes the export-side CWE-1236 guard so a file
  // produced by GET .../products/export.csv re-imports to the exact values
  // that are stored (the leading apostrophe is the spreadsheet text marker,
  // not data). Hand-authored files without the prefix are untouched.
  const get = (col: (typeof KNOWN_COLUMNS)[number]): string => {
    const idx = KNOWN_COLUMNS.indexOf(col);
    return stripCsvFormulaGuard(cells[idx] ?? '');
  };
  const compareAt = toOptionalInt(get('compare_at_price_cents'));
  const cost = toOptionalInt(get('cost_cents'));

  return {
    title: get('title'),
    slug: get('slug'),
    subtitle: get('subtitle'),
    description: get('description'),
    brand: get('brand'),
    fulfillmentType: get('fulfillment_type') || 'physical',
    categoryId: get('category_id'),
    subcategoryId: get('subcategory_id'),
    priceCents: get('price_cents').trim() === '' ? undefined : Number(get('price_cents').trim()),
    compareAtPriceCents: compareAt === 'invalid' ? -1 : compareAt,
    costCents: cost === 'invalid' ? -1 : cost,
    sku: get('sku').trim() === '' ? undefined : get('sku').trim(),
    stockQty: get('stock_qty').trim() === '' ? 0 : Number(get('stock_qty').trim()),
    trackInventory: get('track_inventory').trim().toLowerCase() !== 'false',
    status: get('status') || 'active',
    tags: splitList(get('tags')),
    images: splitList(get('images')),
  };
}

/**
 * Validate the whole document: header sanity, row caps, per-row schema
 * validation, and in-file duplicate slug/sku detection. Never talks to the
 * database — pure, so the dry-run report is exactly what commit re-checks.
 */
export function parseProductCsv(text: string): CsvParseResult {
  if (text.length > MAX_IMPORT_CHARS) {
    return {
      inputs: [],
      errors: [
        fatal('csv', `File too large (${text.length} chars, max ${MAX_IMPORT_CHARS}). Split the file.`),
      ],
      dataRowCount: 0,
    };
  }

  const rows = parseCsv(text).filter((row) => row.some((cell) => cell.trim() !== ''));
  if (rows.length === 0) {
    return {
      inputs: [],
      errors: [fatal('csv', 'Empty CSV: a header row plus at least one data row is required.')],
      dataRowCount: 0,
    };
  }

  const headerRow = rows[0] ?? [];
  const header = headerRow.map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((col) => !header.includes(col));
  if (missing.length > 0) {
    return {
      inputs: [],
      errors: [fatal('header', `Missing required column(s): ${missing.join(', ')}.`)],
      dataRowCount: 0,
    };
  }
  const unknown = header.filter((col) => !(KNOWN_COLUMNS as readonly string[]).includes(col));
  if (unknown.length > 0) {
    return {
      inputs: [],
      errors: [
        fatal(
          'header',
          `Unknown column(s): ${unknown.join(', ')}. Supported columns: ${KNOWN_COLUMNS.join(', ')}.`
        ),
      ],
      dataRowCount: 0,
    };
  }

  // Re-order each data row into KNOWN_COLUMNS order based on the file header.
  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      inputs: [],
      errors: [fatal('csv', `Too many rows (${dataRows.length}, max ${MAX_IMPORT_ROWS}). Split the file.`)],
      dataRowCount: dataRows.length,
    };
  }

  const inputs: Array<Record<string, unknown>> = [];
  const errors: CsvRowError[] = [];
  const seenSlugs = new Map<string, number>();
  const seenSkus = new Map<string, number>();

  dataRows.forEach((rawRow, i) => {
    // 1-based data-row numbering the UI shows (row 1 = header).
    const rowNumber = i + 2;
    let cells: string[];
    if (rawRow.length === header.length) {
      // Re-order into canonical KNOWN_COLUMNS order: the file's column order
      // may differ; rowToPayload indexes cells by the canonical order.
      cells = KNOWN_COLUMNS.map((col) => {
        const idx = header.indexOf(col);
        return idx >= 0 ? (rawRow[idx] ?? '') : '';
      });
    } else {
      errors.push({
        row: rowNumber,
        field: 'csv',
        message: `Row has ${rawRow.length} field(s), header has ${header.length}. Quote fields that contain commas.`,
      });
      return;
    }

    const errCountBeforeRow = errors.length;

    const slugIdx = KNOWN_COLUMNS.indexOf('slug');
    const seenSlugKey = (cells[slugIdx] ?? '').trim().toLowerCase();
    if (seenSlugKey) {
      const firstAt = seenSlugs.get(seenSlugKey);
      if (firstAt !== undefined) {
        errors.push({
          row: rowNumber,
          field: 'slug',
          message: `Duplicate slug in file (also on row ${firstAt}).`,
        });
      } else {
        seenSlugs.set(seenSlugKey, rowNumber);
      }
    }
    const skuIdx = KNOWN_COLUMNS.indexOf('sku');
    const skuKey = (cells[skuIdx] ?? '').trim().toLowerCase();
    if (skuKey) {
      const firstAt = seenSkus.get(skuKey);
      if (firstAt !== undefined) {
        errors.push({
          row: rowNumber,
          field: 'sku',
          message: `Duplicate sku in file (also on row ${firstAt}).`,
        });
      } else {
        seenSkus.set(skuKey, rowNumber);
      }
    }

    const payload = rowToPayload(cells);
    const parsed = CreateProductSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          row: rowNumber,
          field: String(issue.path[0] ?? 'csv'),
          message: issue.message,
        });
      }
      return;
    }
    // A row flagged for in-file duplicates is schema-valid but must NOT
    // count as importable — any error on the row excludes it from inputs.
    if (errors.length === errCountBeforeRow) {
      inputs.push(parsed.data as Record<string, unknown>);
    }
  });

  return { inputs, errors, dataRowCount: dataRows.length };
}

function csvList(values: string[]): string {
  return values.join('|');
}

/** Serialize mapped product rows (mapProductRow output) into the CSV contract. */
export function productsToCsv(products: Array<ProductDTO & { costCents?: number | null }>): string {
  const rows: CsvRow[] = [PRODUCT_CSV_HEADER];
  for (const p of products) {
    rows.push([
      p.sku ?? '',
      String(p.title ?? ''),
      String(p.slug ?? ''),
      String(p.subtitle ?? ''),
      String(p.description ?? ''),
      String(p.brand ?? ''),
      String(p.fulfillmentType ?? 'physical'),
      String(p.categoryId ?? ''),
      String(p.subcategoryId ?? ''),
      String(p.priceCents ?? 0),
      p.compareAtPriceCents != null ? String(p.compareAtPriceCents) : '',
      p.costCents != null ? String(p.costCents) : '',
      String(p.stockQty ?? 0),
      p.trackInventory === false ? 'false' : 'true',
      String(p.status ?? 'active'),
      csvList(Array.isArray(p.tags) ? p.tags.map(String) : []),
      csvList(Array.isArray(p.images) ? p.images.map(String) : []),
    ]);
  }
  return serializeCsv(rows);
}
