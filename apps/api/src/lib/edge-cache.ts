import type { Context } from 'hono';

export interface EdgeCacheOptions {
  /** Seconds the cached response stays fresh at the edge. Default 30. */
  ttl?: number;
  /** Seconds a stale response may be served while revalidating. Default 60. */
  staleWhileRevalidate?: number;
}

const DEFAULT_TTL = 30;
const DEFAULT_SWR = 60;

interface CacheLike {
  match: (request: Request) => Promise<Response | undefined>;
  put: (request: Request, response: Response) => Promise<void>;
}

function getEdgeCache(): CacheLike | null {
  // Workers expose `caches.default`; Node tests do not.
  const caches = (globalThis as { caches?: { default?: CacheLike } }).caches;
  return caches?.default ?? null;
}

/**
 * Edge-cache a public GET handler with the Workers Cache API.
 *
 * Why: the Worker executes at the visitor's edge colo while Supabase lives
 * in a distant region (HKG -> eu-west-2 in our case). Public catalog pages
 * pay 2-3 sequential DB roundtrips (~200ms each) per view. Caching the JSON
 * response at the edge makes repeat views ~instant and removes the DB load.
 *
 * Scope: only anonymous GET/HEAD requests are cached (no Authorization /
 * X-Guest-Token headers). Non-200 responses are never cached. The response
 * gains `X-Edge-Cache: HIT|MISS` so live verification is trivial.
 */
export async function withEdgeCache(
  c: Context,
  handler: () => Promise<Response>,
  options: EdgeCacheOptions = {}
): Promise<Response> {
  const ttl = options.ttl ?? DEFAULT_TTL;
  const swr = options.staleWhileRevalidate ?? DEFAULT_SWR;
  const cache = getEdgeCache();

  const authed =
    c.req.header('Authorization') !== undefined || c.req.header('X-Guest-Token') !== undefined;
  const cacheableMethod = c.req.method === 'GET' || c.req.method === 'HEAD';

  if (!cache || !cacheableMethod || authed) {
    return handler();
  }

  const cacheKey = new Request(c.req.url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const out = new Response(hit.body, hit);
      out.headers.set('X-Edge-Cache', 'HIT');
      return out;
    }
  } catch {
    // Cache API hiccup: serve from the handler instead.
  }

  const response = await handler();

  const out = new Response(response.body, response);
  out.headers.set('Cache-Control', `public, max-age=${ttl}, stale-while-revalidate=${swr}`);
  out.headers.set('X-Edge-Cache', 'MISS');

  if (out.status === 200) {
    try {
      // clone() tees the stream, so the cached copy and the live response
      // can both be read independently.
      await cache.put(cacheKey, out.clone());
    } catch {
      // Best effort only — never fail the request because of caching.
    }
  }

  return out;
}
