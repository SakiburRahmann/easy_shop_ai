import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlatformAiHistory,
  clearPlatformAiTurns,
  PLATFORM_AI_MAX_STORED_TURNS,
  PLATFORM_AI_STORAGE_KEY,
  readPlatformAiTurns,
  writePlatformAiTurns,
  type PlatformAiTurn,
} from './platform-ai-storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear() { store.clear(); },
    getItem(k: string) { return store.get(k) ?? null; },
    key(i: number) { return [...store.keys()][i] ?? null; },
    removeItem(k: string) { store.delete(k); },
    setItem(k: string, v: string) { store.set(k, v); },
  };
}

test('writePlatformAiTurns and readPlatformAiTurns persist turns, strip data: image URLs, and enforce cap', () => {
  const storage = createMemoryStorage();
  const turns: PlatformAiTurn[] = Array.from({ length: 25 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${i}`,
    imageUrl: i === 24 ? 'data:image/png;base64,AAAA' : undefined,
  }));
  writePlatformAiTurns(turns, storage);

  const loaded = readPlatformAiTurns(storage);
  assert.equal(loaded.length, PLATFORM_AI_MAX_STORED_TURNS);
  assert.equal(loaded[0]?.content, 'Turn 5');
  assert.equal(loaded[loaded.length - 1]?.imageUrl, undefined);

  writePlatformAiTurns([{ role: 'user', content: 'Look', imageUrl: 'data:image/jpeg;base64,XYZ' }], storage);
  assert.equal(readPlatformAiTurns(storage)[0]?.imageUrl, undefined);

  clearPlatformAiTurns(storage);
  assert.equal(storage.getItem(PLATFORM_AI_STORAGE_KEY), null);
  assert.deepEqual(readPlatformAiTurns(storage), []);
});

test('readPlatformAiTurns handles corrupt storage and preserves valid pendingAdd state', () => {
  const storage = createMemoryStorage();
  storage.setItem(PLATFORM_AI_STORAGE_KEY, '{not-json');
  assert.deepEqual(readPlatformAiTurns(storage), []);

  writePlatformAiTurns(
    [
      {
        role: 'assistant',
        content: 'Added option ready',
        actedOn: 'add_to_cart',
        pendingAdd: { type: 'add_to_cart', productId: 'prod-1', quantity: 2, requiresConfirmation: true },
        addedConfirmed: false,
      },
    ],
    storage,
  );
  const restored = readPlatformAiTurns(storage);
  assert.equal(restored.length, 1);
  assert.equal(restored[0]?.pendingAdd?.productId, 'prod-1');
  assert.equal(restored[0]?.addedConfirmed, false);

  writePlatformAiTurns([], storage);
  assert.equal(storage.getItem(PLATFORM_AI_STORAGE_KEY), null);
});

test('buildPlatformAiHistory caps turns to schema-safe max and trims/caps content', () => {
  const many = Array.from({ length: 18 }, (_, i) => ({
    role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `  msg-${i}  `,
  }));
  const history = buildPlatformAiHistory(many, 12);
  assert.equal(history.length, 12);
  assert.equal(history[0]?.content, 'msg-6');
  assert.equal(history[11]?.content, 'msg-17');
});
