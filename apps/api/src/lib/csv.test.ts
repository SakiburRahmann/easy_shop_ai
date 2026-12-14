import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, serializeCsv, serializeCsvField, stripCsvFormulaGuard, stripBom } from './csv.js';

test('parseCsv: quoted fields keep commas, escaped quotes and newlines', () => {
  const csv = 'a,"b,c","say ""hi""","line\nbreak"';
  const rows = parseCsv(csv);
  assert.deepEqual(rows, [['a', 'b,c', 'say "hi"', 'line\nbreak']]);
});

test('parseCsv: strips UTF-8 BOM and handles CRLF + LF endings', () => {
  const withBom = '\uFEFFx,y\r\na,b\n"m,n",2\r\n';
  const rows = parseCsv(withBom);
  assert.deepEqual(rows, [
    ['x', 'y'],
    ['a', 'b'],
    ['m,n', '2'],
  ]);
});

test('parseCsv: trailing separator yields a trailing empty field, blank line is a single-empty-field record', () => {
  const rows = parseCsv('a,b,\n\nc,d');
  assert.deepEqual(rows, [
    ['a', 'b', ''],
    [''],
    ['c', 'd'],
  ]);
});

test('parseCsv: unquoted fields are trimmed, quoted fields preserved verbatim', () => {
  const rows = parseCsv('  spaced  , " keep ",plain');
  assert.deepEqual(rows, [['spaced', ' keep ', 'plain']]);
});

test('stripBom: only strips a leading BOM', () => {
  assert.equal(stripBom('\uFEFFabc'), 'abc');
  assert.equal(stripBom('abc'), 'abc');
  assert.equal(stripBom('a\uFEFFb'), 'a\uFEFFb');
});

test('serializeCsvField: quotes only when needed, escapes inner quotes', () => {
  assert.equal(serializeCsvField('plain'), 'plain');
  assert.equal(serializeCsvField('a,b'), '"a,b"');
  assert.equal(serializeCsvField('say "x"'), '"say ""x"""');
  assert.equal(serializeCsvField('multi\nline'), '"multi\nline"');
});

test('serializeCsv -> parseCsv round-trips arbitrary rows', () => {
  const rows = [
    ['sku-1', 'Tea, green', '2" bag', 'note\nwith newline', ''],
    ['', 'x|y|z', 'true', 'active', 'last'],
  ];
  const round = parseCsv(serializeCsv(rows));
  assert.deepEqual(round, rows);
});

test('serializeCsvField: neutralizes spreadsheet formula injection (CWE-1236)', () => {
  // Every OWASP dangerous lead character gets the spreadsheet text marker.
  assert.equal(serializeCsvField('=1+1'), "'=1+1");
  assert.equal(serializeCsvField('+1'), "'+1");
  assert.equal(serializeCsvField('-50% off'), "'-50% off");
  assert.equal(serializeCsvField('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(serializeCsvField('=cmd|\'/c calc\'!A0'), "'=cmd|'/c calc'!A0");
  assert.equal(serializeCsvField('\t=2+2'), "'\t=2+2");
  // Quoting still applies on top of the guard for special chars.
  assert.equal(serializeCsvField('=a,b'), '"\'=a,b"');
  // Safe values are untouched.
  assert.equal(serializeCsvField('plain'), 'plain');
  assert.equal(serializeCsvField('50% off'), '50% off');
  assert.equal(serializeCsvField(''), '');
  assert.equal(serializeCsvField("'"), "'");
});

test('stripCsvFormulaGuard: removes exactly one guard prefix, keeps literal data', () => {
  assert.equal(stripCsvFormulaGuard("'=1+1"), '=1+1');
  assert.equal(stripCsvFormulaGuard("'-50% off"), '-50% off');
  // Quote NOT followed by a dangerous char is literal data, kept verbatim.
  assert.equal(stripCsvFormulaGuard("'plain"), "'plain");
  assert.equal(stripCsvFormulaGuard("'quoted text"), "'quoted text");
  // Edge cases: bare quote, quote in the middle, empty string.
  assert.equal(stripCsvFormulaGuard("'"), "'");
  assert.equal(stripCsvFormulaGuard("x'y"), "x'y");
  assert.equal(stripCsvFormulaGuard(''), '');
});

test('guard + strip round-trip: formula-lookalike values survive write and read', () => {
  const rows = [['=cmd', '+1', '-50% off', '@SUM(A1)', 'plain', '', "'literal"]];
  const guarded = parseCsv(serializeCsv(rows)).map((r) => r.map(stripCsvFormulaGuard));
  assert.deepEqual(guarded, rows);
});
