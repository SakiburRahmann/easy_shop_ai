'use client';

/**
 * Storefront client (PRD 3.1 "Visit Store", PRD 3.6 shareable URL): renders the
 * published PageBuilderAST via the shared-AST renderer. Same dev/export routing
 * pattern as the PDP client.
 */

import { StorefrontRenderer } from '@/components/storefront-renderer';
import { ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { getPageBySlug, type PageBuilderAST, type StoreDTO } from '@easyshop/shared';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

interface StorefrontProduct {
  id: string;
  slug: string;
  title: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  images: string[];
  ratingAvg: number;
  ratingCount: number;
  stockQty: number;
  wholesaleTiers: { minQty: number; unitPriceCents: number }[];
  fulfillmentType: 'physical' | 'digital' | 'service';
}

interface StoreDetailPayload {
  store: StoreDTO;
  website: {
    publishedAst: PageBuilderAST | null;
    draftAst: PageBuilderAST;
    templateId: string;
  } | null;
  products: StorefrontProduct[];
}

function resolveSlug(param: string | undefined): string {
  if (param && param !== 'index') return param;
  if (typeof window === 'undefined') return 'index';
  const parts = window.location.pathname.split('/').filter(Boolean);
  const i = parts.indexOf('storefront');
  return i >= 0 ? (parts[i + 1] ?? 'index') : 'index';
}

export function StorefrontClient() {
  const params = useParams<{ slug: string }>();
  const [data, setData] = useState<StoreDetailPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const slug = resolveSlug(params?.slug);
    if (slug === 'index' || !slug) return;
    let cancelled = false;
    apiGet<StoreDetailPayload>(`/stores/${slug}`)
      .then(({ data }) => !cancelled && setData(data))
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { status?: number }).status;
        if (status === 404) setNotFound(true);
        else setError(err instanceof Error ? err.message : 'Could not load this storefront.');
      });
    return () => {
      cancelled = true;
    };
  }, [params?.slug]);

  if (notFound) {
    return (
      <div className="py-16 text-center">
        <p className="text-4xl font-black text-indigo-600">404</p>
        <h1 className="mt-3 text-xl font-bold text-zinc-900">Storefront not found</h1>
        <p className="mt-2 text-sm text-zinc-500">This store may have been suspended or renamed.</p>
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
      <div className="py-6">
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  const ast = data.website?.publishedAst ?? data.website?.draftAst ?? null;
  const homePage = ast ? getPageBySlug(ast, 'home') : null;

  return (
    <StorefrontRenderer
      store={data.store}
      ast={ast}
      page={homePage}
      products={data.products ?? []}
    />
  );
}
