#!/usr/bin/env node
/**
 * Backfill pgvector embeddings for active products/stores so the semantic
 * search fallback (`match_*_semantic`, wired in apps/api/src/lib/semantic.ts)
 * has data to match against.
 *
 * Free-tier safe: uses the Workers AI REST API (@cf/baai/bge-m3 — no new
 * credentials, the Cloudflare API token already exists in CI secrets) and
 * batches updates through the service key. Rows already carrying an embedding
 * are skipped unless REFRESH=1 (e.g. after a title/description edit sweep).
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SECRET_KEY=... \
 *   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... \
 *   node scripts/embeddings-backfill.mjs
 *
 * The embedding text MUST stay in sync with buildProductEmbeddingText /
 * buildStoreEmbeddingText in apps/api/src/lib/semantic.ts — a mismatch makes
 * query and document vectors incomparable and silently degrades ranking.
 */

import fs from 'node:fs';

const EMBEDDING_MODEL = '@cf/baai/bge-m3';
const BATCH_SIZE = 8;

function loadEnv() {
  const env = { ...process.env };
  for (const candidate of ['scripts/.env.secrets', 'secrets.env', '.env.local']) {
    try {
      for (const line of fs.readFileSync(candidate, 'utf8').split('\n')) {
        const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (match) env[match[1]] ??= match[2];
      }
    } catch {
      // Optional file.
    }
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = (env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const SERVICE_KEY = env.SUPABASE_SECRET_KEY;
const ACCOUNT_ID = env.CLOUDFLARE_ACCOUNT_ID;
const CF_TOKEN = env.CLOUDFLARE_API_TOKEN;
const REFRESH = env.REFRESH === '1';

if (!SUPABASE_URL || !SERVICE_KEY || !ACCOUNT_ID || !CF_TOKEN) {
  console.error('Missing SUPABASE_URL / SUPABASE_SECRET_KEY / CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN');
  process.exit(1);
}

function headers() {
  return { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
}

async function fetchRows(table) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?select=*&status=eq.active&order=created_at.asc`;
  const res = await fetch(url, { headers: { ...headers(), Prefer: 'count=exact' } });
  if (!res.ok) throw new Error(`${table}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

function productText(row) {
  return [
    row.title,
    row.subtitle,
    row.brand,
    row.description,
    row.category_id ? `category: ${row.category_id}` : null,
    row.subcategory_id ? `subcategory: ${row.subcategory_id}` : null,
    typeof row.price_cents === 'number' ? `price: $${(row.price_cents / 100).toFixed(2)}` : null,
  ]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .join(' — ')
    .slice(0, 2000);
}

function storeText(row) {
  return [
    row.name,
    row.tagline,
    row.description,
    row.category_id ? `category: ${row.category_id}` : null,
    row.subcategory_id ? `subcategory: ${row.subcategory_id}` : null,
  ]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .join(' — ')
    .slice(0, 2000);
}

async function embedBatch(texts) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/ai/run/${EMBEDDING_MODEL}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: texts }),
  });
  const payload = await res.json();
  if (!res.ok || !payload.success) {
    throw new Error(`embed: HTTP ${res.status} ${JSON.stringify(payload.errors ?? payload).slice(0, 300)}`);
  }
  const vectors = payload.result?.data;
  if (!Array.isArray(vectors) || vectors.length !== texts.length || vectors[0].length !== 1024) {
    throw new Error(`embed: unexpected shape ${JSON.stringify(payload.result?.shape ?? null)}`);
  }
  return vectors;
}

async function setEmbedding(table, id, vector) {
  const rpc = table === 'products' ? 'set_product_embedding' : 'set_store_embedding';
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
    method: 'POST',
    headers: { ...headers(), Prefer: 'params=single-object' },
    body: JSON.stringify({ p_id: id, p_embedding: JSON.stringify(vector) }),
  });
  if (!res.ok) throw new Error(`${rpc}(${id}): HTTP ${res.status} ${await res.text()}`);
}

async function backfill(table, textFn) {
  const rows = await fetchRows(table);
  const pending = REFRESH ? rows : rows.filter((row) => !row.embedding);
  console.log(`${table}: ${rows.length} active, ${pending.length} to embed${REFRESH ? ' (REFRESH=1)' : ''}`);

  let done = 0;
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const batch = pending.slice(i, i + BATCH_SIZE);
    const vectors = await embedBatch(batch.map(textFn));
    for (let j = 0; j < batch.length; j++) {
      await setEmbedding(table, batch[j].id, vectors[j]);
      done++;
    }
    console.log(`${table}: ${done}/${pending.length}`);
  }
  return { table, total: rows.length, embedded: done };
}

const productStats = await backfill('products', productText);
const storeStats = await backfill('stores', storeText);
console.log('DONE', JSON.stringify({ ...productStats, ...storeStats }));
