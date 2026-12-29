'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, MessageSquare, Store as StoreIcon, X } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { createDefaultAst, getPageBySlug } from '@easyshop/shared';
import { parseStorePath } from '@/lib/pages-routing';
import { useCart } from '@/lib/cart-context';
import { buildDemoStorefront } from '@/lib/demo-studio-data';
import { ApiClientError } from '@/lib/api-client';
import { fetchStorefront, fetchStorePost, fetchStorePosts, lookupStoreOrder, type StorefrontPayload, type StorePostDTO } from '@/lib/studio-api';
import { trackStorefrontEvent } from '@/lib/storefront-analytics';
import { buildStorefrontAddToCartPlan, extractStorefrontFaqItems, isStoreChatLauncherVisible, resolveStoreAiMeta } from '@/lib/storefront-helpers';
import { buildStoreJsonLd, useSeoHead } from '@/lib/seo-head';
import { CONSENT_CHANGED_EVENT } from '@/lib/consent';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';

/**
 * Blog/news page class (migration 2026): interactive-only, loaded after
 * hydration exactly like the chat widget — none of the blog fetch/render
 * code enters the storefront's First Load bundle, so /store's RFC-004
 * budget does not move for a page most stores have not published yet.
 */
const StoreBlogView = dynamic(
  () => import('@/components/storefront/StoreBlogView').then((m) => ({ default: m.StoreBlogView })),
  { ssr: false },
);

/**
 * Order tracking (2026-12-23): interactive-only, lazy exactly like the blog
 * slot — none of the track form / fulfilment-tracker code enters the
 * storefront's First Load bundle, so /store's RFC-004 budget does not move
 * for a page most visitors never open.
 */
const StoreOrderTrackView = dynamic(
  () => import('@/components/storefront/StoreOrderTrackView').then((m) => ({ default: m.StoreOrderTrackView })),
  { ssr: false },
);

/**
 * Seller-configured WhatsApp / Messenger contact float. Dynamic + ssr:false
 * exactly like the chat widget: none of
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

  const { slug, pageSlug, postSlug } = parseStorePath(
    pathname,
    searchParams.get('slug'),
    searchParams.get('page')
  );
  const demoMode = searchParams.get('demo') === '1';

  const [data, setData] = useState<StorefrontPayload | null>(
    demoMode ? buildDemoStorefront(slug) : null
  );
  const [activePageSlug, setActivePageSlug] = useState(pageSlug);
  const [activePostSlug, setActivePostSlug] = useState<string | null>(postSlug);

  // Blog data (migration 2026). The route owns every fetch so the SEO head
  // stays single-source (one useSeoHead in this file governs the document);
  // StoreBlogView is purely presentational. Demo mode reads the payload's
  // posts synchronously — no network on ?demo=1.
  const [blogPosts, setBlogPosts] = useState<StorePostDTO[]>([]);
  const [blogCursor, setBlogCursor] = useState<string | null>(null);
  const [blogLoading, setBlogLoading] = useState(false);
  const [blogLoadingMore, setBlogLoadingMore] = useState(false);
  const [blogPost, setBlogPost] = useState<StorePostDTO | null>(null);
  const [blogPostNotFound, setBlogPostNotFound] = useState(false);
  const [blogPostLoading, setBlogPostLoading] = useState(false);

  useEffect(() => {
    setActivePageSlug(pageSlug);
  }, [pageSlug]);

  useEffect(() => {
    setActivePostSlug(postSlug);
    // Leaving the post view must not leave stale post data behind.
    if (!postSlug) {
      setBlogPost(null);
      setBlogPostNotFound(false);
    }
  }, [postSlug]);

  const isBlogPage = activePageSlug === 'blog';
  const isTrackPage = activePageSlug === 'track';
  const demoPosts = demoMode ? data?.posts ?? [] : null;

  // Blog listing fetch: live stores hit the public posts feed; demo reads
  // the payload. Runs only while the blog page is active (the lazily-loaded
  // view mounts after hydration, so this never blocks the First Load path).
  useEffect(() => {
    if (!isBlogPage || activePostSlug) return;
    if (demoMode) {
      setBlogPosts(demoPosts ?? []);
      setBlogCursor(null);
      setBlogLoading(false);
      return;
    }
    let active = true;
    setBlogLoading(true);
    fetchStorePosts(slug)
      .then((res) => {
        if (!active) return;
        setBlogPosts(res.items);
        setBlogCursor(res.nextCursor);
      })
      .catch(() => {
        if (!active) return;
        setBlogPosts([]);
        setBlogCursor(null);
      })
      .finally(() => {
        if (active) setBlogLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- demoPosts is derived from data, stable per demo mount
  }, [isBlogPage, activePostSlug, demoMode, slug]);

  // Blog post fetch: an exact published row or the honest not-found state
  // (which also noindexes — drafts must never render, not even soft-404).
  useEffect(() => {
    if (!isBlogPage || !activePostSlug) return;
    if (demoMode) {
      const found = (demoPosts ?? []).find((p) => p.slug === activePostSlug) ?? null;
      setBlogPost(found);
      setBlogPostNotFound(!found);
      setBlogPostLoading(false);
      return;
    }
    let active = true;
    setBlogPostLoading(true);
    setBlogPostNotFound(false);
    setBlogPost(null);
    fetchStorePost(slug, activePostSlug)
      .then((p) => {
        if (!active) return;
        setBlogPost(p);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setBlogPostNotFound(true);
        } else {
          // Transient failure: keep the listing-shaped loading end state but
          // surface it as not-found is WRONG (it would noindex a live post),
          // so transient errors reset to the listing view with an empty feed.
          setBlogPost(null);
          setBlogPostNotFound(false);
        }
      })
      .finally(() => {
        if (active) setBlogPostLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- demoPosts is derived from data, stable per demo mount
  }, [isBlogPage, activePostSlug, demoMode, slug]);

  const handleLoadMorePosts = () => {
    if (!blogCursor || blogLoadingMore || demoMode) return;
    setBlogLoadingMore(true);
    fetchStorePosts(slug, blogCursor)
      .then((res) => {
        setBlogPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
        });
        setBlogCursor(res.nextCursor);
      })
      .catch(() => {
        setBlogCursor(null);
      })
      .finally(() => {
        setBlogLoadingMore(false);
      });
  };

  const handleOpenPost = (nextPostSlug: string) => {
    setActivePostSlug(nextPostSlug);
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        `/store/${encodeURIComponent(slug)}/blog/${encodeURIComponent(nextPostSlug)}${demoMode ? '?demo=1' : ''}`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleClosePost = () => {
    setActivePostSlug(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        `/store/${encodeURIComponent(slug)}/blog${demoMode ? '?demo=1' : ''}`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleChangePage = (nextPage: string) => {
    setActivePageSlug(nextPage);
    if (nextPage !== 'blog') {
      setActivePostSlug(null);
    }
    if (typeof window !== 'undefined') {
      const nextPath = nextPage === 'home' ? `/store/${slug}` : `/store/${slug}/${nextPage}`;
      const qs = demoMode ? '?demo=1' : '';
      window.history.replaceState(null, '', `${nextPath}${qs}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const [chatOpen, setChatOpen] = useState(false);
  // The storefront's floating chat UI must not live inside the page-fade
  // wrapper: its animation leaves a stacking context behind, which traps
  // position:fixed children and lets the consent banner paint over them. The
  // portal mounts them on <body> (same contract as the cart/checkout docks).
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);
  // Height of the cookie banner while it is on screen, so the chat bubble and
  // panel never cover the visitor's Accept / Decline buttons.
  const [consentInset, setConsentInset] = useState(0);
  useEffect(() => {
    const measure = () => {
      const el = document.querySelector('[aria-label="Cookie and analytics consent"]');
      const next = el ? Math.round(el.getBoundingClientRect().height) : 0;
      // Same value = no re-render, so the observer below cannot loop.
      setConsentInset((prev) => (prev === next ? prev : next));
    };
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    measure();
    schedule();
    // The banner mounts after hydration (it reads the stored choice first), and
    // unmounts on Accept/Decline — both are DOM children changes.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    window.addEventListener(CONSENT_CHANGED_EVENT, schedule);
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener(CONSENT_CHANGED_EVENT, schedule);
    };
  }, []);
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

  // Blog SEO (migration 2026): the blog page class owns the document head
  // through the SAME single useSeoHead call — listing gets a Blog canonical
  // + Store graph; an open post gets the post title/excerpt/canonical and
  // the BlogPosting node. Empty listing and not-found posts noindex (the
  // zombie-URL rule: fabricated or vanished content never ships index,follow).
  const blogListing = isBlogPage && !activePostSlug;
  const blogSeoTitle = data?.store
    ? blogListing
      ? `Blog — ${data.store.name} | EasyShop AI`
      : blogPost
        ? `${blogPost.title} — ${data.store.name} | EasyShop AI`
        : blogPostNotFound
          ? `Post not found — ${data.store.name} | EasyShop AI`
          : undefined
    : undefined;
  const blogSeoDescription = data?.store
    ? blogListing
      ? data.store.seoDescription?.trim() || data.store.tagline?.trim() || undefined
      : blogPost?.excerpt?.trim() || data.store.tagline?.trim() || undefined
    : undefined;
  const blogCanonicalPath = data?.store
    ? activePostSlug
      ? `/store/${encodeURIComponent(data.store.slug)}/blog/${encodeURIComponent(activePostSlug)}`
      : `/store/${encodeURIComponent(data.store.slug)}/blog`
    : undefined;
  const blogRobots =
    (blogListing && !blogLoading && blogPosts.length === 0) || blogPostNotFound
      ? 'noindex, follow'
      : undefined;
  const blogJsonLd = data?.store
    ? buildStoreJsonLd({
        slug: data.store.slug,
        name: data.store.name,
        description: blogSeoDescription,
        tagline: data.store.tagline,
        ogImage: data.store.ogImageUrl || data.store.coverUrl,
        coverUrl: data.store.coverUrl,
        ratingAvg: data.store.ratingAvg,
        ratingCount: data.store.ratingCount,
        pageSlug: 'blog',
        pageTitle: blogListing ? 'Blog' : blogPost?.title ?? undefined,
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        faqItems: [],
        phone: data.store.phone,
        addressText: data.store.addressText,
        addressLat: data.store.addressLat,
        addressLng: data.store.addressLng,
        openingHours: data.store.openingHours,
        post:
          blogPost && !blogListing
            ? {
                slug: blogPost.slug,
                title: blogPost.title,
                excerpt: blogPost.excerpt,
                coverUrl: blogPost.coverUrl,
                publishedAt: blogPost.publishedAt,
                updatedAt: blogPost.updatedAt,
              }
            : null,
      })
    : null;

  const isBlogSeo = isBlogPage && Boolean(data?.store);
  // Order tracking SEO (2026-12-23): a utility lookup page — indexed by no
  // engine on any store (noindex, follow), so fabricated or empty lookups can
  // never become indexable pages. Canonical keeps the clean URL stable.
  const isTrackSeo = isTrackPage && Boolean(data?.store);
  const trackCanonicalPath = data?.store
    ? `/store/${encodeURIComponent(data.store.slug)}/track`
    : undefined;
  const seoTitle = isTrackSeo
    ? `Track your order — ${data?.store?.name ?? ''} | EasyShop AI`
    : isBlogSeo ? blogSeoTitle : data?.store
    ? isHomeSubpage
      ? data.store.seoTitle?.trim() || `${data.store.name} — Storefront | EasyShop AI`
      : `${activeAstPage?.title || activePageSlug} — ${data.store.name} | EasyShop AI`
    : !loading && (error || !data)
      ? 'Storefront Unavailable — EasyShop AI'
      : undefined;
  const seoDescription = isTrackSeo
    ? `Check the status of your ${data?.store?.name ?? ''} order with your order number and the email you used at checkout.`
    : isBlogSeo ? blogSeoDescription : data?.store
    ? (isHomeSubpage
        ? data.store.seoDescription?.trim() || data.store.tagline?.trim()
        : activeAstPage?.seo?.description?.trim() || data.store.seoDescription?.trim() || data.store.tagline?.trim()) ||
      'Explore products, live Store AI chat, and curated collections.'
    : undefined;
  const canonicalPath = isTrackSeo
    ? trackCanonicalPath
    : isBlogSeo ? blogCanonicalPath : data?.store
    ? isHomeSubpage
      ? `/store/${encodeURIComponent(data.store.slug)}`
      : `/store/${encodeURIComponent(data.store.slug)}/${encodeURIComponent(activePageSlug)}`
    : undefined;
  const seoRobots = isTrackSeo
    ? 'noindex, follow'
    : isBlogSeo
    ? blogRobots
    : !loading && (error || !data)
      ? 'noindex, follow'
      : undefined;
  const storeFaqItems = isBlogSeo || isTrackSeo ? [] : ast ? extractStorefrontFaqItems(ast, activePageSlug) : [];
  const storeJsonLd = isBlogSeo ? blogJsonLd : data?.store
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
    robots: seoRobots,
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
            className="rounded-lg bg-ink px-5 py-2.5 text-xs font-semibold text-paper hover:bg-ink-strong"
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

  // Single source of truth for the chat FAB (2026-12-20 15:26Z):
  // StoreContactFloat stacks above the launcher only when it renders.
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
        trackSlot={
          isTrackPage ? (
            <StoreOrderTrackView
              store={data.store}
              accentColor={resolvedAst.theme.palette.accent}
              displayFont={resolvedAst.theme.typography.displayFont}
              demoMode={demoMode}
              onLookup={(orderNumber, email) => lookupStoreOrder(slug, orderNumber, email)}
            />
          ) : undefined
        }
        blogSlot={
          isBlogPage ? (
            <StoreBlogView
              store={data.store}
              posts={blogPosts}
              post={blogPost}
              postNotFound={blogPostNotFound}
              postLoading={blogPostLoading}
              loading={blogLoading}
              cursor={blogCursor}
              loadingMore={blogLoadingMore}
              accentColor={resolvedAst.theme.palette.accent}
              displayFont={resolvedAst.theme.typography.displayFont}
              onLoadMore={handleLoadMorePosts}
              onOpenPost={handleOpenPost}
              onClosePost={handleClosePost}
            />
          ) : undefined
        }
      />

      {/* 2026-12-20 15:26Z: exactly ONE chat affordance on the
          storefront — a viewport-fixed icon at the bottom-right that stays put
          while scrolling (the old launcher hid below md when the header carried
          a duplicate "Store AI" button, so mobile users lost chat entirely).
          The editor's "Show Store AI Button" toggle (header.showChat) gates it.
          Mounted on <body> through a portal so the page-fade wrapper cannot
          re-anchor it to the page bottom or paint the consent banner over it. */}
      {portalReady
        ? createPortal(
            <>
              {chatPillVisible ? (
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  className="fixed right-5 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:-translate-y-0.5 cursor-pointer"
                  style={{ backgroundColor: resolvedAst.theme.palette.accent, bottom: consentInset + 20 }}
                  aria-label={`Chat with ${aiMeta.personaName}`}
                >
                  <MessageSquare className="h-5 w-5" />
                </button>
              ) : null}

              {/* Off-platform contact channels: the
                  seller-configured WhatsApp / Messenger deep links float alongside the
                  in-store chat button. The lazy component self-gates — honest absence:
                  nothing renders when the seller configured no channel. */}
              <StoreContactFloat
                store={data.store}
                storeId={data.store.id}
                chatPillVisible={chatPillVisible}
                bottomInset={consentInset}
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
                  bottomInset={consentInset}
                />
              ) : null}
            </>,
            document.body
          )
        : null}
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
