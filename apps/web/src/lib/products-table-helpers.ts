import type { ProductDTO } from '@easyshop/shared';

/**
 * S3-B: pure logic for the seller products dense table — column sorting and
 * inline price/stock edit parsing. Deliberately DOM-free so every decision
 * here is unit-testable and the component stays a thin renderer.
 *
 * The API accepts single-field partial patches (UpdateProductSchema =
 * CreateProductObjectSchema.partial()), and price/stock constraints are
 * int / nonnegative / INT4_MAX — the parsers below enforce the exact same
 * contract client-side so an invalid keystroke never reaches the wire.
 */

export type ProductsTableSortColumn = 'title' | 'price' | 'stock' | 'sales' | 'created';
export type ProductsSortDirection = 'asc' | 'desc';

export interface ProductsTableSort {
  column: ProductsTableSortColumn;
  direction: ProductsSortDirection;
}

/** Postgres int4 ceiling — the same bound the API schemas enforce. */
const INT4_MAX = 2_147_483_647;

/**
 * Stable, deterministic sort of the (already-filtered) products for the
 * dense table. Never mutates the input. Tie-break chain after the primary
 * column: title ascending, then id — so equal rows always render in the
 * same order across re-renders instead of shuffling with the sort seed.
 * `created` compares as instants (Date.parse), not raw strings, so mixed
 * ISO shapes (fractional seconds vs none) order correctly; unparseable
 * timestamps sort as oldest. (ProductDTO carries createdAt only — the
 * audit's "updated" column would need a DTO/API extension, out of scope
 * for this display-layer change.)
 */
export function sortProductsForTable(
  products: ProductDTO[],
  sort: ProductsTableSort | null,
): ProductDTO[] {
  if (!sort) return products;
  const dir = sort.direction === 'asc' ? 1 : -1;
  const primary = (p: ProductDTO): number | string => {
    switch (sort.column) {
      case 'title':
        return p.title.toLowerCase();
      case 'price':
        return p.priceCents;
      case 'stock':
        return p.stockQty;
      case 'sales':
        return p.salesCount;
      case 'created': {
        const t = Date.parse(p.createdAt);
        return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
      }
    }
  };
  return [...products].sort((a, b) => {
    const av = primary(a);
    const bv = primary(b);
    if (av < bv) return -dir;
    if (av > bv) return dir;
    const at = a.title.toLowerCase();
    const bt = b.title.toLowerCase();
    if (at !== bt) return at < bt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * First-click behavior per column: number/stock/sales/title read naturally
 * ascending (cheapest / emptiest first); `created` opens descending because
 * sellers almost always want their newest products on top.
 * Clicking the active column flips direction; clicking another column
 * resets to that column's default.
 */
export function nextSortDirection(
  current: ProductsTableSort | null,
  column: ProductsTableSortColumn,
): ProductsTableSort {
  const defaultDirection: ProductsSortDirection = column === 'created' ? 'desc' : 'asc';
  if (current && current.column === column) {
    return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  }
  return { column, direction: defaultDirection };
}

/**
 * Inline price cell parser: plain digits with an optional 1-2 decimal
 * fraction ("12" / "12.5" / "12.50"), trimmed. Returns cents, or null when
 * the raw text is anything else — negative, comma-grouped, currency
 * symbols, trailing dot, empty, or beyond int4. Rejecting rather than
 * guessing keeps the saved value honest (the API would 400 anyway).
 */
export function parseInlinePriceCents(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > INT4_MAX) return null;
  return cents;
}

/**
 * Inline stock cell parser: plain nonnegative integer digits only — stock
 * is a count, so "2.5" or "-3" is a typo, not a value, and int4 overflow
 * would 400 server-side anyway.
 */
export function parseInlineStockQty(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < 0 || value > INT4_MAX) return null;
  return value;
}

/**
 * Table cell label for the product's added timestamp: the ISO calendar
 * date (UTC) — deterministic, locale-free, and honest about precision.
 * Returns the raw string defensively when it is not long enough to be an
 * ISO date.
 */
export function formatAddedCell(iso: string): string {
  return iso.length >= 10 ? iso.slice(0, 10) : iso;
}
