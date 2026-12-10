import test from 'node:test';
import assert from 'node:assert/strict';
import { surfaceToneFor } from './utils';

test('surfaceToneFor returns deterministic flat editorial matte bg classes without gradients', () => {
  const first = surfaceToneFor('atelier-kuro');
  assert.equal(first, surfaceToneFor('atelier-kuro'));
  assert.ok(first.startsWith('bg-'));
  assert.ok(!first.includes('gradient'));
});
