import type { MetadataRoute } from 'next';
import { buildSitemapEntries, fetchSitemapCollections } from '@/lib/seo-sitemap';

// Required by static export (output: 'export') for metadata routes; the
// sitemap is frozen at build time (which is when the API enrichment runs).
export const dynamic = 'force-static';

/**
 * Build-time sitemap (replaces the hand-written public/sitemap.xml that
 * shipped only 5 URLs and no product/store pages). Evaluates at build time
 * under output:export and emits /sitemap.xml. Origins resolve from
 * NEXT_PUBLIC_APP_URL (lib/site-config) so a custom domain propagates
 * automatically. API enrichment is best-effort: if the API is unreachable at
 * build time the core routes still ship.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const collections = await fetchSitemapCollections();
  return buildSitemapEntries({
    products: collections?.products ?? [],
    stores: collections?.stores ?? [],
  });
}
