import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeProductSlug,
  normalizeAiDiscountInput,
  normalizeAiQuotes,
  parseAiAstOps,
  parseStructuredAiJson,
  isUsableStoreAiReply,
  looksLikeAiContextEcho,
  looksLikeRawJsonFragment,
  sanitizePlainTextAiReply,
  unwrapSchemaEchoReply,
  SELLER_AI_EMPTY_REPLY_FALLBACK,
  STORE_AI_EMPTY_REPLY_FALLBACK,
  STORE_AI_ERROR_REPLY,
} from './ai-route-helpers.js';

test('parseStructuredAiJson handles plain, fenced, and prose-wrapped JSON objects', () => {
  assert.deepEqual(parseStructuredAiJson('{"reply":"hi","escalated":false}'), {
    reply: 'hi',
    escalated: false,
  });

  assert.deepEqual(parseStructuredAiJson('```json\n{"reply":"ok"}\n```'), {
    reply: 'ok',
  });

  assert.deepEqual(parseStructuredAiJson('Here is the result: {"reply":"done"} thanks!'), {
    reply: 'done',
  });

  assert.equal(parseStructuredAiJson('[1, 2, 3]'), null);
  assert.equal(parseStructuredAiJson('not json at all'), null);
  assert.equal(parseStructuredAiJson(''), null);
});

test('buildSafeProductSlug falls back safely for non-ASCII or punctuation titles', () => {
  assert.equal(buildSafeProductSlug('Ceramic Matcha Bowl!', '4321'), 'ceramic-matcha-bowl-4321');
  assert.equal(buildSafeProductSlug('!!!', '9999'), 'item-9999');
  assert.equal(buildSafeProductSlug('日本語商品', 'ab12'), 'item-ab12');
});

test('normalizeAiDiscountInput clamps percentage bounds and sanitizes code', () => {
  assert.deepEqual(
    normalizeAiDiscountInput({
      code: 'summer 25!',
      type: 'percentage',
      value: 150,
      minOrderCents: -50,
    }),
    {
      code: 'SUMMER25',
      description: 'Created by Seller AI',
      type: 'percentage',
      value: 100,
      minOrderCents: 0,
    }
  );

  assert.deepEqual(
    normalizeAiDiscountInput({
      code: 'save500',
      type: 'fixed',
      value: 500,
      minOrderCents: 2500,
      description: '$5 off orders over $25',
    }),
    {
      code: 'SAVE500',
      description: '$5 off orders over $25',
      type: 'fixed',
      value: 500,
      minOrderCents: 2500,
    }
  );

  assert.equal(normalizeAiDiscountInput({ code: 'X', value: 10 }), null);
});

test('parseStructuredAiJson recovers single-quoted pseudo-JSON from small models', () => {
  // Live-verified Llama 3.3 output shape (Workers AI, 2026-12-06).
  assert.deepEqual(
    parseStructuredAiJson(
      "{'reply': 'Here are some gift ideas for a friend who loves cooking', 'searchQuery': 'cooking gift'}"
    ),
    { reply: 'Here are some gift ideas for a friend who loves cooking', searchQuery: 'cooking gift' }
  );

  assert.deepEqual(
    parseStructuredAiJson("Sure! ```json\n{'reply': 'ok', 'escalated': false}\n```"),
    { reply: 'ok', escalated: false }
  );

  // Raw newlines inside single-quoted strings must survive as escaped \n.
  assert.deepEqual(parseStructuredAiJson("{'reply': 'line one\nline two'}"), { reply: 'line one\nline two' });
});

test('normalizeAiQuotes stays balanced or gives up cleanly', () => {
  assert.equal(normalizeAiQuotes("{'a': 'b'}"), '{"a": "b"}');
  // Already-strict JSON passes through untouched.
  assert.equal(normalizeAiQuotes('{"a": "b"}'), '{"a": "b"}');
  // Unbalanced input returns null instead of corrupting the payload.
  assert.equal(normalizeAiQuotes("{'a': 'b"), null);
  // Apostrophes inside double-quoted spans are left alone.
  assert.equal(normalizeAiQuotes(`{"reply": "the seller's shop"}`), `{"reply": "the seller's shop"}`);
});


test('parseAiAstOps handles arrays, JSON strings, fenced blocks, and single-quoted Llama output', () => {
  assert.deepEqual(
    parseAiAstOps([{ op: 'update_theme', patch: { animationPreset: 'bold' } }]),
    [{ op: 'update_theme', patch: { animationPreset: 'bold' } }]
  );
  assert.deepEqual(
    parseAiAstOps("[{'op':'update_theme','patch':{'palette':{'primary':'#111111'}}}]"),
    [{ op: 'update_theme', patch: { palette: { primary: '#111111' } } }]
  );
  assert.deepEqual(
    parseAiAstOps('```json\n[{"op":"remove_section","pageSlug":"home","sectionId":"sec-1"}]\n```'),
    [{ op: 'remove_section', pageSlug: 'home', sectionId: 'sec-1' }]
  );
  assert.deepEqual(parseAiAstOps([{ notAnOp: true }]), []);
  assert.deepEqual(parseAiAstOps('invalid json'), []);
  assert.deepEqual(parseAiAstOps(null), []);
});


test('isUsableStoreAiReply accepts only non-blank string replies', () => {
  assert.equal(isUsableStoreAiReply('Here is the price'), true);
  assert.equal(isUsableStoreAiReply('  padded  '), true);
  // schema-legal but useless shapes must be rejected
  assert.equal(isUsableStoreAiReply(''), false);
  assert.equal(isUsableStoreAiReply('   '), false);
  assert.equal(isUsableStoreAiReply(undefined), false);
  assert.equal(isUsableStoreAiReply(null), false);
  assert.equal(isUsableStoreAiReply(42), false);
});

// Anti-slop regression guard (requirement + Store AI rule 4): neither
// fallback may claim a handoff/forwarding that does not happen, and the
// empty-reply fallback must not claim a seller notification either (none is
// sent on that path).
test('Store AI fallback copy is honest — never claims forwarding or a handoff', () => {
  for (const copy of [STORE_AI_EMPTY_REPLY_FALLBACK, STORE_AI_ERROR_REPLY]) {
    assert.ok(!/forward/i.test(copy), `fallback must not claim forwarding: ${copy}`);
    assert.ok(!/hand(ing|off)/i.test(copy), `fallback must not claim handoff: ${copy}`);
    assert.ok(!/esc.lat/i.test(copy), `fallback must not claim escalation: ${copy}`);
    assert.ok(copy.trim().length > 0);
  }
  // EMPTY_REPLY path has NO side effects, so it must not claim the owner was
  // notified; ERROR_REPLY path DOES insert a notification, so it may.
  assert.ok(!/notified/i.test(STORE_AI_EMPTY_REPLY_FALLBACK),
    'empty-reply fallback must not claim a notification that is never sent');
  assert.ok(/notified/i.test(STORE_AI_ERROR_REPLY),
    'error fallback may truthfully reference the inserted seller notification');
});


test('looksLikeAiContextEcho rejects live-context dumps regardless of shape', () => {
  // the exact degenerate generation observed on production 2026-12-11
  assert.equal(looksLikeAiContextEcho('[{"id":"2222","slug":"x"}]\n\nACTIVE DISCOUNTS:\n[{"code":"SOUND10"}]'), true);
  assert.equal(looksLikeAiContextEcho('STORE CATALOG:\n[{"id":"p1"}]'), true);
  assert.equal(looksLikeAiContextEcho('CUSTOMER ORDERS IN THIS STORE:\n[]'), true);
  // marker hidden deep inside an otherwise plausible reply is still an echo
  assert.equal(looksLikeAiContextEcho('Sure! Here you go: "wholesale_tiers" ...'), true);
  // normal conversational replies are fine
  assert.equal(looksLikeAiContextEcho('Our SonicPro ANC Wireless Headphones cost $48.00.'), false);
  assert.equal(looksLikeAiContextEcho('I could not put an answer together just now.'), false);
  assert.equal(looksLikeAiContextEcho(''), false);
  assert.equal(looksLikeAiContextEcho(undefined), false);
  assert.equal(looksLikeAiContextEcho(42), false);
});


test('looksLikeRawJsonFragment and sanitizePlainTextAiReply reject truncated JSON and context echoes', () => {
  assert.equal(looksLikeRawJsonFragment('{"reply": "Our SonicPro headphones'), true);
  assert.equal(looksLikeRawJsonFragment('```json\n{"reply": "half'), true);
  assert.equal(looksLikeRawJsonFragment('[{"astOpsJson": "[]"}]'), true);
  assert.equal(looksLikeRawJsonFragment('SonicPro costs $48.00 and ships worldwide.'), false);

  assert.equal(sanitizePlainTextAiReply('{"reply": "truncated'), null);
  assert.equal(sanitizePlainTextAiReply('<untrusted_data name="store_catalog">...'), null);
  assert.equal(sanitizePlainTextAiReply('CURRENT DRAFT AST:\n{}'), null);
  assert.equal(sanitizePlainTextAiReply('  SonicPro costs $48.00.  '), 'SonicPro costs $48.00.');
  assert.ok(SELLER_AI_EMPTY_REPLY_FALLBACK.trim().length > 0);
});

test('unwrapSchemaEchoReply recovers the grounded reply from a schema-echo generation', () => {
  // EXACT degenerate shape captured on production (maintainer RCA 2026-12-10,
  // soniclabs-audio [price-grounding]): the model fills the schema TEMPLATE —
  // the grounded content is real, the wrapper defeats reply extraction.
  const echoed = unwrapSchemaEchoReply({
    type: 'OBJECT',
    properties: {
      reply: 'The SonicPro ANC Wireless Headphones cost $48.00.',
      escalated: false,
      escalationReason: '',
      citedProductIds: ['22222222-2222-4222-8222-222222222201'],
      suggestedActionProductId: '',
      suggestedActionLabel: '',
    },
    required: ['reply', 'escalated'],
  });
  assert.ok(echoed, 'schema-echo with a usable inner reply must unwrap');
  assert.equal(echoed.reply, 'The SonicPro ANC Wireless Headphones cost $48.00.');
  assert.equal(echoed.escalated, false);
  assert.deepEqual(echoed.citedProductIds, ['22222222-2222-4222-8222-222222222201']);

  // A normal structured answer is returned untouched (null = no change needed)
  assert.equal(
    unwrapSchemaEchoReply({ reply: 'The SonicPro ANC Wireless Headphones cost $48.00.', escalated: false }),
    null
  );
  // A schema-echo whose inner reply is empty stays unusable (caller retries/falls back)
  assert.equal(unwrapSchemaEchoReply({ type: 'OBJECT', properties: { reply: '' }, required: ['reply'] }), null);
  // A legit payload that merely carries a `properties` field is never mangled
  assert.equal(
    unwrapSchemaEchoReply({ reply: 'Config saved.', properties: { reply: 'ignored nested text' } }),
    null
  );
  // No schema-template markers (no string `type`, no `required` array) -> no unwrap
  assert.equal(unwrapSchemaEchoReply({ properties: { reply: 'ambiguous shape' } }), null);
  // Garbage inputs are null, not crashes
  assert.equal(unwrapSchemaEchoReply(null), null);
  assert.equal(unwrapSchemaEchoReply(undefined), null);
  // Deliberately wrong-shaped garbage input (an array) must be rejected, not crash.
  assert.equal(unwrapSchemaEchoReply([1, 2] as unknown as Record<string, unknown>), null);
  assert.equal(unwrapSchemaEchoReply({ type: 'OBJECT', properties: 'not-an-object' }), null);
});
