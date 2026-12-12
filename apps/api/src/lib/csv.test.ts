import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, serializeCsv, serializeCsvField, stripBom } from './csv.js';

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
