'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { PageBuilderAST, ProductDTO, StoreDTO } from '@easyshop/shared';
import { createDefaultAst } from '@easyshop/shared';
import { useAuth } from '@/lib/auth-context';
import { buildDemoSellerBundle, DEMO_STORES } from '@/lib/demo-studio-data';
import { sellerApi, type CollectionDTO } from '@/lib/studio-api';
import { VisualWebsiteEditor } from '@/components/editor/VisualWebsiteEditor';

function EditorPageInner() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const storeIdParam = searchParams.get('storeId') ?? '';
  const demoMode = searchParams.get('demo') === '1';

  const [store, setStore] = useState<StoreDTO | null>(null);
  const [ast, setAst] = useState<PageBuilderAST | null>(null);
  const [templateId, setTemplateId] = useState('minimal-editorial');
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [collections, setCollections] = useState<CollectionDTO[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (demoMode && !user) {
      const targetId = storeIdParam || DEMO_STORES[0]!.id;
      const demoStore = DEMO_STORES.find((s) => s.id === targetId) ?? DEMO_STORES[0]!;
      const bundle = buildDemoSellerBundle(demoStore.id);
      setStore(demoStore);
      setAst(bundle.website.draftAst);
      setTemplateId(bundle.website.templateId);
      setPublishedAt(bundle.website.publishedAt);
      setProducts(bundle.products);
      setCollections(bundle.collections);
      return;
    }

    if (authLoading) return;
    if (!user) {
      setError('Please sign in through Seller Studio to open the Visual Website Editor.');
      return;
    }

    sellerApi
      .listStores()
      .then(async (list) => {
        const chosen = list.find((s) => s.id === storeIdParam) ?? list[0];
        if (!chosen) {
          setError('Create a store first in Seller Studio before customizing its theme.');
          return;
        }
        const [website, prods, cols] = await Promise.all([
          sellerApi.getWebsite(chosen.id),
          sellerApi.listProducts(chosen.id),
          sellerApi.listCollections(chosen.id),
        ]);
        setStore(chosen);
        setAst(
          website.draftAst ||
            website.publishedAst ||
            createDefaultAst({ storeName: chosen.name, tagline: chosen.tagline })
        );
        setTemplateId(website.templateId);
        setPublishedAt(website.publishedAt);
        setProducts(prods);
        setCollections(cols);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load website editor');
      });
  }, [demoMode, user, authLoading, storeIdParam]);

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 p-6 text-center space-y-4">
        <h1 className="text-xl font-semibold text-zinc-900">Visual Website Editor</h1>
        <p className="max-w-md text-sm text-zinc-600">{error}</p>
        <div className="flex gap-3">
          <a href="/seller" className="rounded-lg bg-ink px-5 py-2.5 text-xs font-semibold text-white">
            Open Seller Studio
          </a>
          <a
            href="/seller/editor?demo=1"
            className="rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-xs font-semibold text-zinc-800"
          >
            Preview Demo Editor
          </a>
        </div>
      </div>
    );
  }

  if (!store || !ast) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-100 text-xs text-zinc-500">
        Loading EasyShop Storefront Studio...
      </div>
    );
  }

  return (
    <VisualWebsiteEditor
      store={store}
      initialAst={ast}
      initialTemplateId={templateId}
      publishedAt={publishedAt}
      products={products}
      collections={collections}
      demoMode={demoMode && !user}
      onProductUpsertFromAi={(product, created) =>
        setProducts((prev) =>
          created
            ? prev.some((p) => p.id === product.id)
              ? prev
              : [product, ...prev]
            : prev.map((p) => (p.id === product.id ? product : p))
        )
      }
    />
  );
}

export default function VisualEditorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-100 text-xs text-zinc-500">
          Initializing Visual Editor...
        </div>
      }
    >
      <EditorPageInner />
    </Suspense>
  );
}
