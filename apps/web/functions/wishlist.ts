import { resolveStaticAssetCandidates } from '../src/lib/pages-routing';
import { servePrivateAsset } from '../src/lib/serving-seo';

/**
 * Exact-route Pages Function for /wishlist (file-based routing intercepts ONLY
 * /wishlist, never subpaths). Private surface: serves the static export with
 * `robots: noindex, follow` forced in the head — robots.txt deliberately
 * ALLOWS this path now so Google can SEE the noindex (blocked + indexable was
 * the worst combination; 2026-12-08 SEO audit, follows #224's treatment of
 * /order /orders /seller).
 */
export const onRequest = async (context: {
  request: Request;
  env: { ASSETS: { fetch: (request: Request | string) => Promise<Response> } };
  next: () => Promise<Response>;
}): Promise<Response> => {
  return servePrivateAsset(context, resolveStaticAssetCandidates('wishlist'));
};
