import { canonicalProductRoutePath } from '../../src/lib/pages-routing';

/**
 * Redirect compatibility: the API-style plural path `/products/:slug` has no static-export
 * route — the canonical web route is singular `/product/[slug]`. Until this
 * function existed, plural URLs (external links, crawls, integrations that
 * mirror `/api/v1/products`) landed on a Pages 404. Serve a permanent 308
 * redirect to the canonical path, preserving slug segments, trailing slash,
 * and query string. 308 is method- and body-preserving, so even non-GET hits
 * redirect safely, and no duplicate content is ever rendered, so there is no
 * SEO canonicalization split.
 */
export const onRequest = async (context: {
  request: Request;
  params: { slug?: string | string[] };
}): Promise<Response> => {
  const url = new URL(context.request.url);
  const target = canonicalProductRoutePath(url.pathname) ?? '/product';
  const location = new URL(target, url.origin);
  location.search = url.search;
  return Response.redirect(location.toString(), 308);
};
