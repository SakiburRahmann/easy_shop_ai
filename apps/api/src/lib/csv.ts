/**
 * Dependency-free RFC 4180-style CSV parser + serializer.
 *
 * Scope (deliberate): quoted fields, `""` escapes, commas/newlines inside
 * quotes, LF / CRLF / CR line endings, BOM stripping, ragged rows are kept
 * (callers decide whether a ragged row is an error). No comment syntax,
 * no delimiter options — product CSV is comma-only by contract.
 */

export type CsvRow = string[];

/** Strip a leading UTF-8 BOM if present (Excel exports emit one). */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Split a raw CSV document into physical rows of field values. */
export function parseCsv(text: string): CsvRow[] {
  const src = stripBom(text);
  const rows: CsvRow[] = [];
  let row: CsvRow = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;
  let i = 0;

  const endField = () => {
    row.push(fieldWasQuoted ? field : field.trim());
    field = '';
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      // Tolerant-RFC: whitespace between the comma and the opening quote is
      // not part of the field (only when the pending field is all whitespace).
      if (field.trim() === '') field = '';
      inQuotes = true;
      fieldWasQuoted = true;
      i++;
      continue;
    }
    if (ch === ',') {
      endField();
      i++;
      continue;
    }
    if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      endRow();
      i++;
      continue;
    }
    if (ch === '\n') {
      endRow();
      i++;
      continue;
    }
    field += ch;
    i++;
  }

  // A trailing separator/newline leaves an empty final row/field: only emit
  // the pending row when it carries any content at all.
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/**
 * Spreadsheet formula-injection guard (CWE-1236 / OWASP CSV Injection).
 *
 * Excel, LibreOffice and Google Sheets execute cell values that BEGIN with
 * `=`, `+`, `-`, `@` (or a tab/CR) as formulas when a CSV is opened. Exported
 * catalogs get shared with suppliers, accountants and partners, so a hostile
 * or accidental `=HYPERLINK(...)`, `=cmd|'/c calc'!A0` or DDE payload in any
 * product field would execute on THEIR machine. Writing the field with a
 * leading single quote makes every mainstream spreadsheet treat the cell as
 * text. Quoting the field per RFC 4180 alone is NOT sufficient — Excel still
 * evaluates quoted formulas.
 *
 * `stripCsvFormulaGuard` is the import-side counterpart: it removes exactly
 * ONE guard prefix so the export -> import round-trip keeps the original
 * value. This mirrors how spreadsheets themselves treat a leading
 * apostrophe: it is the "this cell is text" marker, not data — a value the
 * user literally typed as `'=...` is stored/read back as `=...`, the same
 * trade Excel makes on every keyboard entry.
 */
const CSV_FORMULA_LEAD = /^[=+\-@\t\r]/;

/** Prefix a formula-lookalike value with the spreadsheet text marker. */
export function guardCsvFormula(value: string): string {
  return CSV_FORMULA_LEAD.test(value) ? `'${value}` : value;
}

/** Remove one formula-guard prefix (import side of {@link guardCsvFormula}). */
export function stripCsvFormulaGuard(value: string): string {
  return value.length >= 2 && value[0] === "'" && CSV_FORMULA_LEAD.test(value.charAt(1))
    ? value.slice(1)
    : value;
}

/** Escape one field per RFC 4180: quote when it contains a special char,
 * and neutralize spreadsheet formula injection (see {@link guardCsvFormula}). */
export function serializeCsvField(value: string): string {
  const guarded = guardCsvFormula(value);
  if (/[",\r\n]/.test(guarded)) return `"${guarded.replace(/"/g, '""')}"`;
  return guarded;
}

/** Serialize rows back to a CSV document with LF line endings. */
export function serializeCsv(rows: CsvRow[]): string {
  return rows.map((row) => row.map(serializeCsvField).join(',')).join('\n') + '\n';
}
