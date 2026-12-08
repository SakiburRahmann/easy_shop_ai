/**
 * Serving-layer SEO helpers shared by the Pages Functions (Cloudflare
 * Workers runtime — HTMLRewriter). Kept OUT of pages-routing.ts because that
 * module is also imported by client bundles; this one is functions-only.
 *
 * HTMLRewriter is typed here with a minimal module-scoped declaration (the
 * global exists only in the Workers runtime; the real @cloudflare/workers-types
 * package intentionally conflicts with the DOM lib in the web tsconfig).
 * The declaration is erased at runtime — `wrangler pages build` compiles the
 * functions with esbuild and binds the real global.
 */

type SeoRewriterElement = {
  remove(): void;
  append(content: string, options?: { html?: boolean }): void;
};

type SeoRewriter = {
  on(selector: string, handlers: { element(el: SeoRewriterElement): void }): SeoRewriter;
  transform(response: Response): Response;
};

declare const HTMLRewriter: new () => SeoRewriter;

/**
 * Asset fetch with the uniform fallback chain (extensionless -> /index.html
 * -> .html -> shell) shared by the private-route Pages Functions. Lives here
 * so the five one-route functions stay ~25 lines each.
 */
export async function fetchFirstAsset(
  env: { ASSETS: { fetch: (request: Request | string) => Promise<Response> } },
  origin: string,
  paths: string[]
): Promise<Response> {
  for (const p of paths) {
    const res = await env.ASSETS.fetch(new Request(new URL(p, origin)));
    if (res.status >= 200 && res.status < 300) {
      return res;
    }
  }
  return env.ASSETS.fetch(new Request(new URL('/index.html', origin)));
}

/**
 * Standard GET/HEAD handler for a private static route: serve the asset with
 * `noindex, follow` forced into the head (robots.txt deliberately ALLOWS
 * these paths so Google can SEE the noindex — 2026-12-08 SEO audit).
 */
export async function servePrivateAsset(context: {
  request: Request;
  env: { ASSETS: { fetch: (request: Request | string) => Promise<Response> } };
  next: () => Promise<Response>;
}, candidates: string[]): Promise<Response> {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return context.next();
  }
  const origin = new URL(request.url).origin;
  const assetRes = await fetchFirstAsset(env, origin, candidates);
  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  if (method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }
  return withNoindexRobots(new Response(assetRes.body, { status: 200, headers }));
}

/** Private/authenticated surfaces ship this so crawlers never index them. */
export const NOINDEX_ROBOTS_META = '<meta name="robots" content="noindex, follow" />';

/**
 * Force `noindex, follow` on an HTML response: every `meta[name="robots"]`
 * already in the shell is removed and exactly one noindex meta is appended
 * (remove-then-append — the established pattern in functions/product and
 * functions/store — guarantees a single tag regardless of what the shell had).
 */
export function withNoindexRobots(response: Response): Response {
  return new HTMLRewriter()
    .on('meta[name="robots"]', {
      element(el) {
        el.remove();
      },
    })
    .on('head', {
      element(el) {
        el.append(NOINDEX_ROBOTS_META, { html: true });
      },
    })
    .transform(response);
}

/** Attribute-safe HTML escaping for meta content (same rules as product/[[slug]].ts). */
export function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface RouteSocialMeta {
  title: string;
  description: string;
  ogImage: string;
  ogUrl: string;
}

/**
 * Replace the root-layout homepage og and twitter meta bleed with per-route social
 * metadata on a static shell (2026-12-08 SEO audit, maintainer cycle 8): every
 * `meta[property^="og:"]` and `meta[name^="twitter:"]` in the shell is removed
 * and exactly one fresh set is appended — remove-then-append, the established
 * pattern in functions/product (same escaping rules, same tag set minus the
 * per-product bits). The shells' `<title>` and `<meta name="description">`
 * are already per-route correct (baked by Next static metadata) and stay
 * untouched. twitter:card is re-appended as summary_large_image so the tag
 * ORDER after rewrite matches the PDP's (card first).
 */
export function withRouteSocialMeta(response: Response, meta: RouteSocialMeta): Response {
  const t = escapeHtmlAttr(meta.title);
  const d = escapeHtmlAttr(meta.description);
  const i = escapeHtmlAttr(meta.ogImage);
  const u = escapeHtmlAttr(meta.ogUrl);
  return new HTMLRewriter()
    .on('meta[property^="og:"]', {
      element(el) {
        el.remove();
      },
    })
    .on('meta[name^="twitter:"]', {
      element(el) {
        el.remove();
      },
    })
    .on('head', {
      element(el) {
        el.append(`<meta property="og:title" content="${t}" />`, { html: true });
        el.append(`<meta property="og:description" content="${d}" />`, { html: true });
        el.append(`<meta property="og:image" content="${i}" />`, { html: true });
        el.append(`<meta property="og:url" content="${u}" />`, { html: true });
        el.append(`<meta property="og:type" content="website" />`, { html: true });
        el.append(`<meta name="twitter:card" content="summary_large_image" />`, { html: true });
        el.append(`<meta name="twitter:title" content="${t}" />`, { html: true });
        el.append(`<meta name="twitter:description" content="${d}" />`, { html: true });
        el.append(`<meta name="twitter:image" content="${i}" />`, { html: true });
      },
    })
    .transform(response);
}
