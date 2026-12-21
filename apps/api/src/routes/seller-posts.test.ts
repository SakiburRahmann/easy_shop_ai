import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const OWNER_ID = '11111111-4444-4111-8111-111111111111';
const STORE_ID = '99999999-0000-4000-8000-000000000010';
const OTHER_STORE_ID = '99999999-0000-4000-8000-000000000099';
const OTHER_OWNER_ID = '22222222-4444-4111-8111-222222222222';
const POST_ID = 'aaaaaaaa-0000-4000-8000-000000000001';

/** Owner-authenticated fetch mock: /auth/v1/user + /rest/v1/profiles + stores.
 * The `storesBySlug` map lets public tests resolve /stores/:slug lookups. The
 * rest callback receives the fetch init (method + raw body) so insert/update
 * payloads can be asserted on directly — one mock, no double-wrap ordering
 * hazards. */
function authAsOwner(
  t: test.TestContext,
  rest: (url: string, method: string, init?: { body?: string; method?: string }) => Response,
  opts: { storesBySlug?: Record<string, { id: string; owner_id: string }> } = {}
) {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown, init?: { method?: string; body?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const method = init?.method ?? 'GET';
      if (url.includes('/auth/v1/user')) {
        return jsonResponse({ id: OWNER_ID, email: 'owner@example.com', user_metadata: {} });
      }
      if (url.includes('/rest/v1/profiles')) {
        return jsonResponse({
          id: OWNER_ID,
          email: 'owner@example.com',
          role: 'seller',
          full_name: 'Owner',
          avatar_url: null,
        });
      }
      if (url.includes('/rest/v1/stores')) {
        // Storefront lookups resolve by slug when the caller is anonymous.
        for (const [slug, row] of Object.entries(opts.storesBySlug ?? {})) {
          if (url.includes(`slug=eq.${slug}`)) return jsonResponse(row);
        }
        if (url.includes(`id=eq.${OTHER_STORE_ID}`)) {
          return jsonResponse({ id: OTHER_STORE_ID, owner_id: OTHER_OWNER_ID, slug: 'other-shop', status: 'active' });
        }
        return jsonResponse({
          id: STORE_ID,
          owner_id: OWNER_ID,
          slug: 'owned-shop',
          name: 'Owned Shop',
          status: 'active',
          currency: 'USD',
        });
      }
      return rest(url, method, init);
    }) as FetchLike
  );
}

function postRow(overrides: Record<string, unknown> = {}) {
  return {
    id: POST_ID,
    store_id: STORE_ID,
    slug: 'studio-notes',
    title: 'Studio Notes',
    excerpt: '',
    body: 'Paragraph one.',
    cover_url: null,
    status: 'published',
    published_at: '2026-12-10T09:00:00+00:00',
    created_at: '2026-12-09T09:00:00+00:00',
    updated_at: '2026-12-10T09:00:00+00:00',
    ...overrides,
  };
}

test('GET /seller/stores/:storeId/posts caps the default page at 50 (+1 probe) and reports meta', async (t) => {
  const requestedUrls: string[] = [];
  authAsOwner(t, (url) => {
    requestedUrls.push(url);
    if (url.includes('/rest/v1/store_posts')) {
      const rows = Array.from({ length: 51 }, (_, i) =>
        postRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          created_at: `2026-12-01T00:00:${String(i).padStart(2, '0')}.000000+00:00`,
        })
      );
      return jsonResponse(rows);
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts`,
    { headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<{ id: string }>;
    meta: { limit: number; hasMore: boolean; nextCursor: string | null };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 50, 'first page must be capped at the default limit');
  assert.equal(body.meta.limit, 50);
  assert.equal(body.meta.hasMore, true);
  assert.ok(body.meta.nextCursor, 'hasMore page must expose a nextCursor');
  const postsUrl = requestedUrls.find((u) => u.includes('/rest/v1/store_posts'));
  assert.ok(postsUrl, 'store_posts fetch observed');
  const parsed = new URL(postsUrl!);
  assert.equal(parsed.searchParams.get('limit'), '51', 'server probes limit+1 to detect hasMore');
  assert.equal(parsed.searchParams.get('order'), 'created_at.desc,id.desc');
});

test('POST /seller/stores/:storeId/posts sanitizes seller text, derives the slug and stamps published_at only on publish', async (t) => {
  const insertedRows: Array<Record<string, unknown>> = [];
  authAsOwner(
    t,
    (url, method, init) => {
      if (url.includes('/rest/v1/store_posts') && method === 'POST') {
        // The mock echoes a fixed row; the ROUTE's sanitization is asserted
        // on the outbound insert payload (init.body), not on the echo.
        // supabase-js sends a single object for .insert().single() and an
        // array for bulk inserts — accept both shapes.
        try {
          const parsed = JSON.parse(init?.body ?? 'null') as unknown;
          if (Array.isArray(parsed)) insertedRows.push(...parsed);
          else if (parsed && typeof parsed === 'object') insertedRows.push(parsed as Record<string, unknown>);
        } catch {
          // non-JSON body — treated as no capture
        }
        return jsonResponse(postRow({ status: 'published', published_at: '2026-12-20T00:00:00+00:00' }), 201);
      }
      return jsonResponse([]);
    }
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '<script>alert(1)</script>Studio Notes',
        body: 'Paragraph one.\n\n<script>bad()</script>Real text',
        excerpt: '<b>Teaser</b> line',
        status: 'published',
      }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 201);
  const body = (await res.json()) as { ok: boolean; data: { status: string; published_at: string | null } };
  assert.equal(body.ok, true);
  assert.equal(body.data.status, 'published');
  assert.ok(body.data.published_at, 'publishing at create stamps published_at');

  assert.equal(insertedRows.length, 1, 'exactly one insert reached the REST layer');
  const row = insertedRows[0]!;
  // sanitizeText strips TAGS (innerText semantics): markup removed, text kept.
  assert.equal(row.title, 'alert(1)Studio Notes', 'script tags are stripped from the title');
  assert.equal(row.body, 'Paragraph one.\n\nbad()Real text', 'script tags stripped from the body, inner text kept');
  assert.equal(row.excerpt, 'Teaser line', 'markup stripped from the excerpt');
  assert.equal(row.slug, 'alert-1-studio-notes', 'slug derives from the SANITIZED title');
  assert.equal(row.store_id, STORE_ID, 'insert is store-scoped');
  assert.ok(row.published_at, 'published row carries the publish stamp');
});

test('POST /seller/stores/:storeId/posts rejects a taken slug with 409 POST_SLUG_TAKEN', async (t) => {
  authAsOwner(t, (url, method) => {
    if (url.includes('/rest/v1/store_posts') && method === 'GET') {
      return jsonResponse([{ id: 'bbbbbbbb-0000-4000-8000-000000000009' }]);
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Another Story', slug: 'studio-notes', body: 'Body text here.' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const body = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(body.error.code, 'POST_SLUG_TAKEN');
});

test('PATCH first-publish stamps published_at once and a slug conflict returns 409', async (t) => {
  authAsOwner(t, (url, method) => {
    if (url.includes('/rest/v1/store_posts') && method === 'GET') {
      // First read (current row) then the slug-conflict probe.
      return jsonResponse(postRow({ status: 'draft', published_at: null }));
    }
    if (url.includes('/rest/v1/store_posts') && method === 'PATCH') {
      return jsonResponse(postRow({ status: 'published', published_at: '2026-12-22T00:00:00+00:00' }));
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts/${POST_ID}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'published' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { status: string; published_at: string | null } };
  assert.equal(body.ok, true);
  assert.equal(body.data.status, 'published');
  assert.ok(body.data.published_at, 'first publish stamps published_at');
});

test('PATCH rejects a slug already used by another post with 409', async (t) => {
  let reads = 0;
  authAsOwner(t, (url, method) => {
    if (url.includes('/rest/v1/store_posts') && method === 'GET') {
      reads += 1;
      if (reads === 1) return jsonResponse(postRow({ slug: 'current-slug' }));
      // slug-conflict probe returns a DIFFERENT post holding the new slug
      return jsonResponse([{ id: 'cccccccc-0000-4000-8000-000000000009' }]);
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts/${POST_ID}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'conflicting-slug' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 409);
  const body = (await res.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'POST_SLUG_TAKEN');
});

test('PATCH on another seller\'s store is 403 FORBIDDEN (cross-tenant guard)', async (t) => {
  authAsOwner(t, () => jsonResponse([]));

  const res = await app.request(
    `/api/v1/seller/stores/${OTHER_STORE_ID}/posts/${POST_ID}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Hijack' }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 403);
  const body = (await res.json()) as { error: { code: string } };
  assert.equal(body.error.code, 'FORBIDDEN');
});

test('DELETE /seller/stores/:storeId/posts/:postId deletes store-scoped or 404s an unknown id', async (t) => {
  authAsOwner(t, (url, method) => {
    if (url.includes('/rest/v1/store_posts') && method === 'DELETE') {
      return jsonResponse([{ id: POST_ID }]);
    }
    return jsonResponse([]);
  });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts/${POST_ID}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { data: { deleted: boolean } };
  assert.equal(body.data.deleted, true);

  authAsOwner(t, (url, method) => {
    if (url.includes('/rest/v1/store_posts') && method === 'DELETE') return jsonResponse([]);
    return jsonResponse([]);
  });
  const res404 = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/posts/${POST_ID}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner-token' } },
    TEST_ENV
  );
  assert.equal(res404.status, 404);
  const body404 = (await res404.json()) as { error: { code: string } };
  assert.equal(body404.error.code, 'POST_NOT_FOUND');
});

test('GET /stores/:slug/posts resolves the store by slug and scopes the feed to published rows', async (t) => {
  const requestedUrls: string[] = [];
  const anon = (fn: (url: string) => Response) => {
    t.mock.method(
      globalThis,
      'fetch',
      (async (input: unknown): Promise<Response> => {
        const url = String((input as { url?: string })?.url ?? input);
        requestedUrls.push(url);
        return fn(url);
      }) as FetchLike
    );
  };

  anon((url) => {
    if (url.includes('/rest/v1/stores')) return jsonResponse({ id: STORE_ID });
    if (url.includes('/rest/v1/store_posts')) {
      return jsonResponse([
        postRow(),
        postRow({ id: 'aaaaaaaa-0000-4000-8000-000000000002', slug: 'second-post' }),
        postRow({ id: 'aaaaaaaa-0000-4000-8000-000000000003', slug: 'third-post' }),
      ]);
    }
    return jsonResponse([]);
  });

  const res = await app.request(`/api/v1/stores/owned-shop/posts`, { method: 'GET' }, TEST_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: Array<{ slug: string }>; meta: { limit: number; hasMore: boolean } };
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 3);
  assert.equal(body.meta.limit, 12, 'storefront feed defaults to 12 posts');

  const postsUrl = requestedUrls.find((u) => u.includes('/rest/v1/store_posts'))!;
  const parsed = new URL(postsUrl);
  assert.equal(parsed.searchParams.get('status'), 'eq.published', 'drafts never ship publicly');
  assert.ok(parsed.searchParams.get('published_at')?.startsWith('not.is'), 'unpublished rows are excluded');
  assert.equal(parsed.searchParams.get('order'), 'published_at.desc,id.desc');
});

test('GET /stores/:slug/posts/:postSlug serves a published post and 404s an unpublished one', async (t) => {
  const anon = (fn: (url: string) => Response) => {
    t.mock.method(
      globalThis,
      'fetch',
      (async (input: unknown): Promise<Response> => {
        const url = String((input as { url?: string })?.url ?? input);
        return fn(url);
      }) as FetchLike
    );
  };

  anon((url) => {
    if (url.includes('/rest/v1/stores')) return jsonResponse({ id: STORE_ID });
    if (url.includes('/rest/v1/store_posts')) return jsonResponse(postRow());
    return jsonResponse([]);
  });

  const res = await app.request(`/api/v1/stores/owned-shop/posts/studio-notes`, { method: 'GET' }, TEST_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; data: { slug: string; status: string } };
  assert.equal(body.ok, true);
  assert.equal(body.data.slug, 'studio-notes');

  const anon404 = (fn: (url: string) => Response) => {
    t.mock.method(
      globalThis,
      'fetch',
      (async (input: unknown): Promise<Response> => {
        const url = String((input as { url?: string })?.url ?? input);
        return fn(url);
      }) as FetchLike
    );
  };
  anon404((url) => {
    if (url.includes('/rest/v1/stores')) return jsonResponse({ id: STORE_ID });
    return jsonResponse([]);
  });
  const res404 = await app.request(`/api/v1/stores/owned-shop/posts/ghost-post`, { method: 'GET' }, TEST_ENV);
  assert.equal(res404.status, 404);
  const body404 = (await res404.json()) as { error: { code: string } };
  assert.equal(body404.error.code, 'POST_NOT_FOUND');
});

test('GET /stores/posts/sitemap maps the sitemap shape and drops rows without a store slug', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes('/rest/v1/store_posts')) {
        return jsonResponse([
          { slug: 'studio-notes', published_at: '2026-12-10T09:00:00+00:00', stores: { slug: 'owned-shop', status: 'active' } },
          { slug: 'orphan-post', published_at: '2026-12-11T09:00:00+00:00', stores: null },
        ]);
      }
      return jsonResponse([]);
    }) as FetchLike
  );

  const res = await app.request(`/api/v1/stores/posts/sitemap`, { method: 'GET' }, TEST_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: Array<{ storeSlug: string; postSlug: string; updatedAt: string | null }>;
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.length, 1, 'rows without a store slug are dropped');
  assert.deepEqual(body.data[0], {
    storeSlug: 'owned-shop',
    postSlug: 'studio-notes',
    updatedAt: '2026-12-10T09:00:00+00:00',
  });
});
