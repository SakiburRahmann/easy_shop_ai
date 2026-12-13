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

/** Escape one field per RFC 4180: quote when it contains a special char. */
export function serializeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** Serialize rows back to a CSV document with LF line endings. */
export function serializeCsv(rows: CsvRow[]): string {
  return rows.map((row) => row.map(serializeCsvField).join(',')).join('\n') + '\n';
}
