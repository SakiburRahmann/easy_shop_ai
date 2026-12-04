/**
 * Pagination: offset-based cursor encoded as base64 (`off:<offset>`).
 * Chosen over keyset cursors because catalog lists sort by many different keys
 * (rating, followers, newest, price...) — offset+count keeps one implementation
 * for every list endpoint and stays correct with `Prefer: count=exact` totals.
 */
import { z } from 'zod';

export const paginationQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(24),
  cursor: z.string().optional(),
}).transform(({ limit, cursor }) => {
  let offset = 0;
  if (cursor) {
    try {
      const decoded = atob(cursor);
      const m = /^off:(\d+)$/.exec(decoded);
      if (m) offset = Number(m[1]);
    } catch {
      // treat malformed cursors as page 0 rather than failing the request
    }
  }
  return { limit, offset, cursor };
});
export type PaginationQuery = z.infer<typeof paginationQuery>;

export function encodeCursor(offset: number): string {
  return btoa(`off:${offset}`);
}

/** Standard PostgREST range params for a page. */
export function rangeParams(p: { limit: number; offset: number }): Record<string, string> {
  return { limit: String(p.limit), offset: String(p.offset) };
}
