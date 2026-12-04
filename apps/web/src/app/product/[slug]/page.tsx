import { ProductPageClient } from './client';

/**
 * Static-export wrapper.
 *
 * - `generateStaticParams` pre-renders every known product slug (fetched from
 *   the live Worker API at build/dev time) AND the `index` placeholder used by
 *   the Cloudflare Pages SPA rewrite (/product/* → /product/index.html) for
 *   slugs created after the last build.
 * - The client component below resolves the real slug from the dynamic param
 *   or the URL path, so both entry paths work identically.
 */

interface StaticParam {
  slug: string;
}

export async function generateStaticParams(): Promise<StaticParam[]> {
  const placeholder: StaticParam = { slug: 'index' };
  try {
    const base = (process.env.NEXT_PUBLIC_API_URL ?? 'https://easyshop-api.easyshop-api.workers.dev').replace(/\/$/, '');
    const res = await fetch(`${base}/api/v1/products?limit=100`, { cache: 'no-store' });
    if (!res.ok) return [placeholder];
    const json = (await res.json()) as { data?: { slug: string }[] };
    const slugs = (json.data ?? [])
      .map((p) => p.slug)
      .filter((s): s is string => Boolean(s))
      .map((slug) => ({ slug }));
    return [placeholder, ...slugs];
  } catch {
    // API unreachable at build time — the SPA placeholder still covers all slugs.
    return [placeholder];
  }
}

export default function ProductPage() {
  return <ProductPageClient />;
}
