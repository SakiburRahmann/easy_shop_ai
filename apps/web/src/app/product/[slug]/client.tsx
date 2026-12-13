'use client';

/**
 * Product Detail Page client (PRD 3.1): full payload from
 * GET /products/:idOrSlug — product + store + variants + reviews + Q&A +
 * crossSellProducts. Works both under `next dev` (real dynamic param) and the
 * static-export SPA rewrite (slug parsed from the URL path or `?slug=`).
 */

import { ProductCard } from '@/components/product-card';
import { ProductDetail, type PdpPayload } from '@/components/product-detail';
import { Reveal } from '@/components/motion/reveal';
import { ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { trackStorefrontEvent } from '@/lib/storefront-analytics';
import { resolveProductSlug } from '@/lib/marketplace-helpers';
import { buildProductJsonLd, useSeoHead } from '@/lib/seo-head';
import type { PdpPayloadDTO, ProductDTO } from '@easyshop/shared';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';

/** GET /products/:idOrSlug -> product + store + variants + reviews + Q&A +
 *  crossSellProducts. The wire contract is @easyshop/shared's PdpPayloadDTO
 *  (promoted from this file's local copy in baseline F3, maintainer); the local
 *  PdpPayload in product-detail.tsx is the presentational view-model. */

export function ProductPageClient() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 gap-8 py-8 lg:grid-cols-2">
          <Skeleton className="aspect-square w-full" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      }
    >
      <ProductPageInner />
    </Suspense>
  );
}

function ProductPageInner() {
  const params = useParams<{ slug: string }>();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchSlug = searchParams.get('slug');
  const [data, setData] = useState<{ product: ProductDTO; payload: PdpPayload } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slug = useMemo(
    () =>
      resolveProductSlug(
        params?.slug,
        typeof window !== 'undefined' ? window.location.pathname : pathname,
        searchSlug,
      ),
    [params?.slug, pathname, searchSlug],
  );

  const product = data?.product ?? null;
  // Store currency rides on the PDP store payload when present; the seed
  // default is USD, so keep the JSON-LD Offer safe if it is missing.
  const currency = (data?.payload.store as { currency?: string } | undefined)?.currency;
  const isRealProduct = Boolean(product && slug && slug !== 'index');
  useSeoHead({
    title: isRealProduct
      ? `${product!.title}${product!.storeName ? ` — ${product!.storeName}` : ''} | EasyShop AI`
      : undefined,
    description: isRealProduct
      ? (product!.subtitle || product!.description || '').slice(0, 155)
      : undefined,
    canonicalPath: isRealProduct ? `/product/${slug}` : undefined,
    jsonLd: isRealProduct
      ? buildProductJsonLd(product!, { urlPath: `/product/${slug}`, currency })
      : null,
  });

  useEffect(() => {
    if (slug === 'index' || !slug) return;
    let cancelled = false;
    setError(null);
    setNotFound(false);
    apiGet<PdpPayloadDTO>(`/products/${slug}`)
      .then(async ({ data }) => {
        if (cancelled) return;
        const baseCross = data.crossSellProducts ?? [];
        let crossSell = baseCross.slice(0, 4);
        if (crossSell.length < 4) {
          try {
            const rel = await apiGet<{ products: ProductDTO[] }>(
              `/products/${encodeURIComponent(slug)}/related?limit=4`,
            );
            const seen = new Set(crossSell.map((p) => p.id));
            const merged = [...crossSell];
            for (const p of rel.data.products ?? []) {
              if (!seen.has(p.id) && p.id !== data.product.id) {
                seen.add(p.id);
                merged.push(p);
              }
              if (merged.length >= 4) break;
            }
            crossSell = merged;
          } catch {
            // Keep server cross-sell when related recommendations fail
          }
        }
        if (cancelled) return;
        setData({
          product: data.product,
          payload: {
            store: data.store,
            variants: data.variants ?? [],
            reviews: (data.reviews ?? []).map((r) => ({
              ...r,
              customerName: r.authorName,
            })),
            questions: (data.qna ?? []).map((q) => ({
              id: q.id,
              question: q.question,
              answer: q.answer,
              // 'store_ai' is the DB CHECK value the Store AI answerer writes;
              // comparing against 'ai' (an older version) never matched, so
              // the "Store AI" badge could not render (baseline F3, maintainer).
              answeredByAi: q.answeredBy === 'store_ai',
              createdAt: q.createdAt,
            })),
            crossSell,
            // RFC 006 (additive): pass the store's shipping estimate through to
            // the buy box. Absent on older API responses — the UI renders nothing.
            shippingEstimate: data.shippingEstimate ?? null,
          },
        });
        // Funnel analytics (G0-2): a real product_view lands exactly once per
        // successful PDP load, after the payload exists. Fire-and-forget, never
        // blocks the page.
        if (data.store) {
          void trackStorefrontEvent({
            storeId: data.store.id,
            productId: data.product.id,
            eventType: 'product_view',
            path: `/product/${slug}`,
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { status?: number }).status;
        if (status === 404) setNotFound(true);
        else setError(err instanceof Error ? err.message : 'Could not load this product.');
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (notFound) {
    return (
      <div className="py-16 text-center">
        <p className="text-4xl font-black text-ink">404</p>
        <h1 className="mt-3 text-xl font-bold text-zinc-900">Product not found</h1>
        <p className="mt-2 text-sm text-zinc-500">It may have been removed or the link is wrong.</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="py-10">
        <ErrorState message={error} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-8 py-8 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full" />
        <div className="space-y-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-12 py-6">
      <ProductDetail product={data.product} payload={data.payload} />

      {/* Cross-sell / upsell — "Frequently Bought Together" (PRD 3.1 PDP) */}
      {data.payload.crossSell.length > 0 && (
        <Reveal as="section" aria-labelledby="related-heading">
          <h2 id="related-heading" className="text-lg font-bold text-zinc-900">
            Frequently bought together &amp; you may also like
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.payload.crossSell.slice(0, 4).map((p, i) => (
              <Reveal key={p.id} index={i} className="h-full">
                <ProductCard product={p} />
              </Reveal>
            ))}
          </div>
        </Reveal>
      )}
    </div>
  );
}
