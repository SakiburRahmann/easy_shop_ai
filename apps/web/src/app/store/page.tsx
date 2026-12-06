'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { MessageSquare, Store as StoreIcon } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { createDefaultAst } from '@easyshop/shared';
import { parseStorePath } from '@/lib/pages-routing';
import { useCart } from '@/lib/cart-context';
import { buildDemoStorefront } from '@/lib/demo-studio-data';
import {
  fetchStorefront,
  trackStorefrontEvent,
  type StorefrontPayload,
} from '@/lib/studio-api';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';
import { StoreChatWidget } from '@/components/storefront/StoreChatWidget';

function StorefrontViewInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { totalItems, addItem } = useCart();

  const pathMatch = pathname?.match(/^\/store\/([^/?#]+)/);
  const slug = pathMatch?.[1] || searchParams.get('slug') || 'atelier-kuro';
  const demoMode = searchParams.get('demo') === '1';

  const [data, setData] = useState<StorefrontPayload | null>(
    demoMode ? buildDemoStorefront(slug) : null
  );
  const [activePageSlug, setActivePageSlug] = useState('home');
  const [chatOpen, setChatOpen] = useState(false);
  const [demoCartCount, setDemoCartCount] = useState(0);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (demoMode) {
      setData(buildDemoStorefront(slug));
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    fetchStorefront(slug)
      .then((res) => {
        if (!active) return;
        setData(res);
        void trackStorefrontEvent({
          storeId: res.store.id,
          eventType: 'page_view',
          path: `/store/${res.store.slug}`,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Storefront could not be loaded');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, demoMode]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
        Loading storefront...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 p-6 text-center space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-200 text-stone-700">
          <StoreIcon className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-semibold text-stone-900">Storefront Unavailable</h1>
        <p className="max-w-md text-sm text-stone-600">
          {error ?? 'This storefront does not exist or has not been published yet.'}
        </p>
        <div className="flex gap-3">
          <a
            href="/stores"
            className="rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white"
          >
            Browse Stores Directory
          </a>
          <a
            href={`/store/${slug}?demo=1`}
            className="rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-xs font-semibold text-stone-800"
          >
            Preview Demo Storefront
          </a>
        </div>
      </div>
    );
  }

  const ast =
    data.website?.ast ||
    data.website?.publishedAst ||
    data.website?.draftAst ||
    createDefaultAst({
      storeName: data.store.name,
      tagline: data.store.tagline,
      templateId: data.website?.templateId,
      heroImageUrl: data.store.coverUrl ?? undefined,
    });

  const handleAddToCart = async (product: ProductDTO) => {
    if (demoMode) {
      setDemoCartCount((c) => c + 1);
      return;
    }
    try {
      await addItem({
        productId: product.id,
        quantity: 1,
        serviceSlot: product.serviceSlots?.[0] ?? null,
      });
      void trackStorefrontEvent({
        storeId: data.store.id,
        productId: product.id,
        eventType: 'add_to_cart',
        path: `/store/${data.store.slug}`,
      });
    } catch {
      // Fallback gracefully if API offline
      setDemoCartCount((c) => c + 1);
    }
  };

  return (
    <>
      <StorefrontRenderer
        store={data.store}
        ast={ast}
        products={data.products}
        collections={data.collections}
        reviews={data.reviews}
        activePageSlug={activePageSlug}
        onChangePage={setActivePageSlug}
        onOpenChat={() => setChatOpen(true)}
        onAddToCart={handleAddToCart}
        cartCount={demoMode ? demoCartCount : totalItems + demoCartCount}
        demoMode={demoMode}
      />

      {!chatOpen ? (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold text-white shadow-xl transition-transform hover:-translate-y-0.5 cursor-pointer"
          style={{ backgroundColor: ast.theme.palette.accent }}
        >
          <MessageSquare className="h-4 w-4" />
          <span>Chat with {data.ai?.personaName || `${data.store.name} AI`}</span>
        </button>
      ) : null}

      <StoreChatWidget
        store={data.store}
        products={data.products}
        personaName={data.ai?.personaName || `${data.store.name} Concierge`}
        accentColor={ast.theme.palette.accent}
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        onAddToCart={handleAddToCart}
        demoMode={demoMode}
      />
    </>
  );
}

export default function StorefrontPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
          Loading storefront...
        </div>
      }
    >
      <StorefrontViewInner />
    </Suspense>
  );
}
