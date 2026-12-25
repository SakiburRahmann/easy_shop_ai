import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAst } from '@easyshop/shared';
import { resolveAiDraftAst } from './seller-ai-editor-helpers';

test('resolveAiDraftAst accepts a valid AST and returns it for the canvas', () => {
  const ast = createDefaultAst({ storeName: 'Ink & Teal', tagline: 'Goods that last' });
  const res = resolveAiDraftAst(ast);
  assert.equal(res.ok, true);
  assert.ok(res.ok); // narrows the union for the assertions below
  assert.equal(res.ast.version, ast.version);
  assert.equal(res.ast.pages.length, ast.pages.length);
  assert.equal(res.ast.pages[0]?.slug, ast.pages[0]?.slug);
});

test('resolveAiDraftAst rejects garbage from the AI path instead of corrupting the canvas', () => {
  const res = resolveAiDraftAst({ nonsense: true });
  assert.equal(res.ok, false);
  assert.ok(!res.ok);
  assert.equal(typeof res.error, 'string');
});

test('resolveAiDraftAst rejects null/undefined AST payloads', () => {
  assert.equal(resolveAiDraftAst(null).ok, false);
  assert.equal(resolveAiDraftAst(undefined).ok, false);
});

test('resolveAiDraftAst rejects a structurally broken AST (pages not an array)', () => {
  const broken = { version: 1, pages: 'nope' };
  assert.equal(resolveAiDraftAst(broken).ok, false);
});

test('resolveAiDraftAst passes a manual-edit-shaped AST unchanged (parity with human edits)', () => {
  const ast = createDefaultAst({ storeName: 'S', tagline: 'T' });
  const roundTrip = JSON.parse(JSON.stringify(ast)) as unknown;
  const res = resolveAiDraftAst(roundTrip);
  assert.equal(res.ok, true);
});
