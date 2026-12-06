/**
 * Normalizes a user-supplied directory search term for PostgREST `.or()` + `.ilike`:
 * strips PostgREST filter delimiters (`,`, `(`, `)`, `\\`), collapses whitespace,
 * caps length, and escapes SQL ILIKE wildcards (`%`, `_`).
 * Returns `null` when nothing searchable remains (e.g. `"   "` or `",,,"`).
 */
export function sanitizeIlikeSearchTerm(
  raw: string | undefined | null,
  maxLen = 100
): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[,()\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen)
    .trim();
  if (!cleaned) return null;
  return cleaned.replace(/[%_]/g, (m) => `\\${m}`);
}
