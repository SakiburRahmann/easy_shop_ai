'use client';

import React, { Suspense, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, MessageSquare, Store as StoreIcon, X } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { createDefaultAst, getPageBySlug } from '@easyshop/shared';
import { parseStorePath } from '@/lib/pages-routing';
import { useCart } from '@/lib/cart-context';
import { buildDemoStorefront } from '@/lib/demo-studio-data';
import { fetchStorefront, type StorefrontPayload } from '@/lib/studio-api';
import { trackStorefrontEvent } from '@/lib/storefront-analytics';
import { buildStorefrontAddToCartPlan, extractStorefrontFaqItems, isStoreChatLauncherVisible, resolveStoreAiMeta } from '@/lib/storefront-helpers';
import { buildStoreJsonLd, useSeoHead } from '@/lib/seo-head';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';

/**
 * Seller-configured WhatsApp / Messenger contact float (owner directive
 * 09:28Z slice). Dynamic + ssr:false exactly like the chat widget: none of
 * the contact-link code (deep-link builders, brand marks) enters the
 * storefront's First Load bundle — /store's RFC-004 budget does not move for
 * a channel most stores have not configured. The component self-gates:
 * nothing renders when the seller configured no channel.
 */
const StoreContactFloat = dynamic(
  () => import('@/components/storefront/StoreContactFloat').then((m) => m.StoreContactFloat),
  { ssr: false },
);

/**
 * Interactive-only chat panel: opened by the floating chat button, so its code
 * (and the motion-runtime it pulls in) loads after hydration instead of
 * blocking the storefront's First Load bundle.
 */
const StoreChatWidget = dynamic(
  () => import('@/components/storefront/StoreChatWidget').then((m) => ({ default: m.StoreChatWidget })),
  { ssr: false },
);

function StorefrontViewInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { totalItems, addItem } = useCart();

  const { slug, pageSlug } = parseStorePath(
    pathname,
    searchParams.get('slug'),
    searchParams.get('page')
  );
  const demoMode = searchParams.get('demo') === '1';

  const [data, setData] = useState<StorefrontPayload | null>(
    demoMode ? buildDemoStorefront(slug) : null
  );
  const [activePageSlug, setActivePageSlug] = useState(pageSlug);

  useEffect(() => {
    setActivePageSlug(pageSlug);
  }, [pageSlug]);

  const handleChangePage = (nextPage: string) => {
    setActivePageSlug(nextPage);
    if (typeof window !== 'undefined') {
      const nextPath = nextPage === 'home' ? `/store/${slug}` : `/store/${slug}/${nextPage}`;
      const qs = demoMode ? '?demo=1' : '';
      window.history.replaceState(null, '', `${nextPath}${qs}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const [chatOpen, setChatOpen] = useState(false);
  const [demoCartCount, setDemoCartCount] = useState(0);
  const [cartNotice, setCartNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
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

  useEffect(() => {
    if (!cartNotice) return;
    const timer = setTimeout(() => setCartNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [cartNotice]);

  const ast = data
    ? data.website?.ast ||
      data.website?.publishedAst ||
      data.website?.draftAst ||
      createDefaultAst({
        storeName: data.store.name,
        tagline: data.store.tagline,
        templateId: data.website?.templateId,
        heroImageUrl: data.store.coverUrl ?? undefined,
      })
    : null;

  const activeAstPage = ast ? getPageBySlug(ast, activePageSlug) : null;
  const isHomeSubpage = !activePageSlug || activePageSlug === 'home';
  const seoTitle = data?.store
    ? isHomeSubpage
      ? data.store.seoTitle?.trim() || `${data.store.name} — Storefront | EasyShop AI`
      : `${activeAstPage?.title || activePageSlug} — ${data.store.name} | EasyShop AI`
    : !loading && (error || !data)
      ? 'Storefront Unavailable — EasyShop AI'
      : undefined;
  const seoDescription = data?.store
    ? (isHomeSubpage
        ? data.store.seoDescription?.trim() || data.store.tagline?.trim()
        : activeAstPage?.seo?.description?.trim() || data.store.seoDescription?.trim() || data.store.tagline?.trim()) ||
      'Explore products, live Store AI chat, and curated collections.'
    : undefined;
  const canonicalPath = data?.store
    ? isHomeSubpage
      ? `/store/${encodeURIComponent(data.store.slug)}`
      : `/store/${encodeURIComponent(data.store.slug)}/${encodeURIComponent(activePageSlug)}`
    : undefined;
  const storeFaqItems = ast ? extractStorefrontFaqItems(ast, activePageSlug) : [];
  const storeJsonLd = data?.store
    ? buildStoreJsonLd({
        slug: data.store.slug,
        name: data.store.name,
        description: seoDescription,
        tagline: data.store.tagline,
        ogImage: data.store.ogImageUrl || data.store.coverUrl,
        coverUrl: data.store.coverUrl,
        ratingAvg: data.store.ratingAvg,
        ratingCount: data.store.ratingCount,
        pageSlug: activePageSlug,
        pageTitle: activeAstPage?.title,
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        faqItems: storeFaqItems,
        // Business info (migrations 2023/2024): telephone / address / geo /
        // opening hours flow into the Store node — only the fields the
        // seller set (unset fields are omitted from the JSON-LD).
        phone: data.store.phone,
        addressText: data.store.addressText,
        addressLat: data.store.addressLat,
        addressLng: data.store.addressLng,
        openingHours: data.store.openingHours,
      })
    : null;

  useSeoHead({
    title: seoTitle,
    description: seoDescription,
    canonicalPath,
    robots: !loading && (error || !data) ? 'noindex, follow' : undefined,
    jsonLd: storeJsonLd,
    jsonLdId: 'easyshop-jsonld',
  });

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
        Loading storefront...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 p-6 text-center space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-zinc-200 text-zinc-700">
          <StoreIcon className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-semibold text-zinc-900">Storefront Unavailable</h1>
        <p className="max-w-md text-sm text-zinc-600">
          {error ?? 'This storefront does not exist or has not been published yet.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/stores"
            className="rounded-lg bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-ink-strong"
          >
            Browse Stores Directory
          </Link>
          <Link
            href="/search"
            className="rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            Search Marketplace
          </Link>
        </div>
      </div>
    );
  }

  const resolvedAst = ast!;

  const aiMeta = resolveStoreAiMeta(data);

  // Single source of truth for the chat FAB (owner directive 2026-12-20
  // 15:26Z): StoreContactFloat stacks above the launcher only when it renders.
  const chatPillVisible = isStoreChatLauncherVisible({
    aiEnabled: aiMeta.enabled,
    showChat: resolvedAst.header.showChat,
    chatOpen,
  });

  const handleAddToCart = async (product: ProductDTO) => {
    if (demoMode) {
      setDemoCartCount((c) => c + 1);
      setCartNotice({ kind: 'ok', text: `Added ${product.title} to demo cart.` });
      return;
    }
    const plan = buildStorefrontAddToCartPlan(product);
    if (plan.kind === 'redirect') {
      router.push(plan.href);
      return;
    }
    try {
      await addItem({
        productId: plan.productId,
        variantId: plan.variantId,
        quantity: 1,
        serviceSlot: plan.serviceSlot,
      });
      setCartNotice({ kind: 'ok', text: `Added ${product.title} to your cart.` });
      void trackStorefrontEvent({
        storeId: data.store.id,
        productId: product.id,
        eventType: 'add_to_cart',
        path: `/store/${data.store.slug}`,
      });
    } catch (err) {
      setCartNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : `Could not add ${product.title} to cart.`,
      });
    }
  };

  return (
    <>
      {cartNotice ? (
        <div
          role="status"
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg ${
            cartNotice.kind === 'err'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {cartNotice.kind === 'ok' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : null}
          <span>{cartNotice.text}</span>
          {cartNotice.kind === 'ok' && !demoMode ? (
            <a href="/cart" className="ml-1 font-semibold underline underline-offset-2">
              View Cart
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => setCartNotice(null)}
            aria-label="Dismiss notification"
            className="ml-1 opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <StorefrontRenderer
        store={data.store}
        ast={resolvedAst}
        products={data.products}
        collections={data.collections}
        reviews={data.reviews}
        contents={data.contents}
        activePageSlug={activePageSlug}
        onChangePage={handleChangePage}
        onOpenChat={aiMeta.enabled ? () => setChatOpen(true) : undefined}
        onAddToCart={handleAddToCart}
        cartCount={demoMode ? demoCartCount : totalItems + demoCartCount}
        demoMode={demoMode}
      />

      {/* Owner directive 2026-12-20 15:26Z: exactly ONE chat affordance on the
          storefront — a viewport-fixed icon at the bottom-right that stays put
          while scrolling (the old launcher hid below md when the header carried
          a duplicate "Store AI" button, so mobile users lost chat entirely).
          The editor's "Show Store AI Button" toggle (header.showChat) gates it. */}
      {chatPillVisible ? (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:-translate-y-0.5 cursor-pointer"
          style={{ backgroundColor: resolvedAst.theme.palette.accent }}
          aria-label={`Chat with ${aiMeta.personaName}`}
        >
          <MessageSquare className="h-5 w-5" />
        </button>
      ) : null}

      {/* Off-platform contact channels (owner directive 09:28Z slice): the
          seller-configured WhatsApp / Messenger deep links float alongside the
          in-store chat button. The lazy component self-gates — honest absence:
          nothing renders when the seller configured no channel. */}
      <StoreContactFloat
        store={data.store}
        storeId={data.store.id}
        chatPillVisible={chatPillVisible}
      />

      {aiMeta.enabled ? (
        <StoreChatWidget
          store={data.store}
          products={data.products}
          personaName={aiMeta.personaName}
          accentColor={resolvedAst.theme.palette.accent}
          isOpen={chatOpen}
          onClose={() => setChatOpen(false)}
          onAddToCart={handleAddToCart}
          demoMode={demoMode}
        />
      ) : null}
    </>
  );
}

export default function StorefrontPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Loading storefront...
        </div>
      }
    >
      <StorefrontViewInner />
    </Suspense>
  );
}
