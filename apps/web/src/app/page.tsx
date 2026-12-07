'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Baby,
  Briefcase,
  CalendarCheck,
  Car,
  Coffee,
  Cpu,
  HeartPulse,
  Home,
  Palette,
  PawPrint,
  Shirt,
  ShoppingBag,
  Gem,
  Store,
  type LucideIcon,
} from 'lucide-react';
import { ProductCard } from '@/components/product-card';
import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
import { Reveal } from '@/components/motion/reveal';
import { LazySection } from '@/components/lazy-section';
import { ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel } from '@/lib/marketplace-helpers';
import { SITE_ORIGIN } from '@/lib/site-config';
import { BUSINESS_TAXONOMY, type ProductDTO, type StoreDTO } from '@easyshop/shared';

interface HomePayload {
  featuredStores: StoreWithPreviews[];
  trendingProducts: ProductDTO[];
  bestSellingProducts: ProductDTO[];
  newArrivals: ProductDTO[];
  categoryCounts: Record<string, number>;
}

/** Homepage structured data: Organization + WebSite (with SearchAction) for
 * Google rich results / sitelinks. Static shell — ships in the first HTML.
 * Origin resolved from NEXT_PUBLIC_APP_URL (lib/site-config) so a custom
 * domain flows through without code changes. */
const HOME_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': SITE_ORIGIN + '/#organization',
      name: 'EasyShop AI',
      url: SITE_ORIGIN + '/',
      logo: SITE_ORIGIN + '/icon.svg',
    },
    {
      '@type': 'WebSite',
      '@id': SITE_ORIGIN + '/#website',
      url: SITE_ORIGIN + '/',
      name: 'EasyShop AI',
      publisher: { '@id': SITE_ORIGIN + '/#organization' },
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: SITE_ORIGIN + '/search?q={search_term_string}',
        },
        'query-input': 'required name=search_term_string',
      },
    },
  ],
};

const CATEGORY_META: Record<string, { icon: LucideIcon; tone: string }> = {
  'fashion-apparel': { icon: Shirt, tone: 'bg-zinc-100 text-zinc-700' },
  'beauty-personal-care': { icon: Gem, tone: 'bg-zinc-100 text-zinc-700' },
  'home-living': { icon: Home, tone: 'bg-zinc-100 text-zinc-700' },
  'food-drink': { icon: Coffee, tone: 'bg-zinc-100 text-zinc-700' },
  'electronics-tech': { icon: Cpu, tone: 'bg-zinc-100 text-zinc-700' },
  'health-fitness': { icon: HeartPulse, tone: 'bg-zinc-100 text-zinc-700' },
  'baby-kids-toys': { icon: Baby, tone: 'bg-zinc-100 text-zinc-700' },
  pets: { icon: PawPrint, tone: 'bg-zinc-100 text-zinc-700' },
  'art-crafts-media': { icon: Palette, tone: 'bg-zinc-100 text-zinc-700' },
  'automotive-transport': { icon: Car, tone: 'bg-zinc-100 text-zinc-700' },
  'services-bookings-events': { icon: CalendarCheck, tone: 'bg-zinc-100 text-zinc-700' },
  'digital-products-b2b': { icon: Briefcase, tone: 'bg-zinc-100 text-zinc-700' },
  'other-general': { icon: Store, tone: 'bg-zinc-100 text-zinc-700' },
};

export default function HomePage() {
  const { user } = useAuth();
  const [home, setHome] = useState<HomePayload | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<ProductDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    apiGet<HomePayload>('/marketplace/home')
      .then(({ data }) => {
        if (!cancelled) {
          setHome(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Marketplace is unavailable.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setFollowedIds(new Set());
      setRecentlyViewed([]);
      return;
    }
    let cancelled = false;
    apiGet<{ stores: StoreDTO[] }>('/me/following')
      .then(({ data }) => {
        if (!cancelled) {
          setFollowedIds(new Set((data.stores ?? []).map((s) => s.id)));
        }
      })
      .catch(() => {});
    apiGet<{ products: ProductDTO[] }>('/me/recently-viewed?limit=8')
      .then(({ data }) => {
        if (!cancelled) {
          setRecentlyViewed(data.products ?? []);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <div className="space-y-14 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOME_JSON_LD).replace(/</g, '\u003c'),
        }}
      />
      <section className="rise-in overflow-hidden rounded-2xl bg-ink text-white shadow-sm">
        <div className="grid grid-cols-1 items-center gap-8 px-6 py-10 sm:px-10 lg:grid-cols-12 lg:gap-10 lg:px-12 lg:py-12">
          <div className="lg:col-span-7">
            <Reveal index={0} as="p" className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              Multi-store marketplace &amp; storefront studio
            </Reveal>
            <Reveal index={1} as="h1" className="mt-4 max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-[1.1]">
              Shop everything. Launch your own store in minutes.
            </Reveal>
            <Reveal index={2} as="p" className="mt-4 max-w-xl text-base text-zinc-300 sm:text-lg">
              Discover independent brands, book services, buy wholesale, or build your own storefront
              with AI-guided merchandising and visual editing.
            </Reveal>
            <Reveal index={3} className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/search"
                className="group inline-flex items-center gap-2 rounded-lg bg-accent px-6 py-3 text-sm font-semibold text-white transition hover:bg-accent-strong"
              >
                Start shopping
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
              <Link
                href="/stores"
                className="rounded-lg border border-white/35 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Browse all stores
              </Link>
              <Link
                href="/seller"
                className="rounded-lg border border-white/20 bg-white/10 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Seller Studio
              </Link>
            </Reveal>
          </div>
          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-xl border border-white/15 bg-slate-950/40 shadow-2xl">
              {/* LCP element: prioritize it over the below-fold rail images and
                  pin the intrinsic size so the hero paints without layout shift.
                  hero-zoom is transform-only (GPU) and dies under
                  prefers-reduced-motion (globals.css). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/marketplace-hero.jpg"
                alt="Curated independent marketplace goods from electronics to ceramics and textiles"
                referrerPolicy="no-referrer"
                width={1376}
                height={768}
                fetchPriority="high"
                decoding="async"
                className="hero-zoom aspect-[16/10] w-full object-cover lg:aspect-[4/3]"
              />
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-black/65 px-4 py-2.5 text-xs text-zinc-200 backdrop-blur-sm">
                <span>Physical · Digital · Bookable Services</span>
                <span className="shrink-0 whitespace-nowrap font-semibold text-white tabular-nums">
                  {BUSINESS_TAXONOMY.length} Categories
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="categories-heading">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="categories-heading" className="text-lg font-bold text-zinc-900">
            Shop by category
          </h2>
          <Link href="/search" className="text-sm font-medium text-accent hover:text-accent-strong">
            All categories →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {BUSINESS_TAXONOMY.map((cat, catIndex) => {
            const meta = CATEGORY_META[cat.id];
            const Icon = meta?.icon ?? ShoppingBag;
            const tone = meta?.tone ?? 'bg-zinc-100 text-zinc-700';
            const count = home?.categoryCounts?.[cat.id] ?? 0;
            return (
              <Reveal key={cat.id} index={catIndex} className="h-full">
                <Link
                  href={`/search?categoryId=${cat.id}`}
                  className="card-lift group relative flex h-full flex-col items-center rounded-xl border border-zinc-200 bg-white px-3 py-4 text-center"
                >
                <span className={`flex h-10 w-10 items-center justify-center rounded-lg transition-all duration-200 group-hover:scale-110 group-hover:bg-accent-soft group-hover:text-accent ${tone}`}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="mt-2.5 text-xs font-medium text-zinc-800 group-hover:text-accent">
                  {cat.name}
                </span>
                {count > 0 && (
                  <span className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                    {formatCountLabel(count, 'item')}
                  </span>
                )}
                {/* Hover cue: teal underline draws in from the center. */}
                <span
                  aria-hidden
                  className="absolute bottom-3 left-1/2 h-px w-0 -translate-x-1/2 bg-accent transition-all duration-300 ease-out group-hover:w-8"
                />
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {error && <ErrorState message={error} />}
      {!error && !home && <HomeSkeleton />}

      {home && (
        <>
          <ProductRail id="trending" title="Trending now" products={home.trendingProducts} emptyHint="No trending products yet — check back soon." />
          <ProductRail id="best" title="Best sellers" products={home.bestSellingProducts} emptyHint="No best sellers yet — be the first store to sell here." />
          <ProductRail id="new" title="New arrivals" products={home.newArrivals} emptyHint="Fresh products land here every day." />
          {recentlyViewed.length > 0 && (
            <ProductRail
              id="recent"
              title="Recently viewed"
              products={recentlyViewed}
              emptyHint=""
              seeAllHref="/search"
              seeAllLabel="Browse catalog →"
            />
          )}

          <section aria-labelledby="stores-heading">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="stores-heading" className="text-lg font-bold text-zinc-900">
                Featured stores
              </h2>
              <Link href="/stores" className="text-sm font-medium text-accent hover:text-accent-strong">
                Browse all stores →
              </Link>
            </div>
            {home.featuredStores.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-10 text-center text-sm text-zinc-500">
                No featured stores yet — sellers, claim your spot by creating a store today.
              </div>
            ) : (
              <LazySection minHeight={300}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {home.featuredStores.map((store, storeIndex) => (
                    <Reveal key={store.id} index={storeIndex} className="h-full">
                      <StoreCard
                        store={store}
                        initialFollowing={followedIds.has(store.id)}
                        onFollowChange={(storeId, following) => {
                          setFollowedIds((prev) => {
                            const next = new Set(prev);
                            if (following) next.add(storeId);
                            else next.delete(storeId);
                            return next;
                          });
                        }}
                      />
                    </Reveal>
                  ))}
                </div>
              </LazySection>
            )}
          </section>
        </>
      )}

      <Reveal>
      <section className="rounded-2xl border border-zinc-200 bg-white px-6 py-10 text-center sm:px-12">
        <h2 className="font-display text-2xl font-semibold text-zinc-900">Ready to sell?</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-600">
          Create multiple stores, pick a beautiful template, customize everything visually, and let
          your own AI assistant handle customer chat — all free to start.
        </p>
        <Link
          href="/sell"
          className="btn-motion group mt-6 inline-flex items-center gap-2 rounded-lg bg-ink px-6 py-3 text-sm font-semibold text-white hover:bg-ink-strong"
        >
          Become a seller
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover:translate-x-1"
            aria-hidden
          />
        </Link>
      </section>
      </Reveal>
    </div>
  );
}

function ProductRail({
  id,
  title,
  products,
  emptyHint,
  seeAllHref,
  seeAllLabel,
}: {
  id: string;
  title: string;
  products: ProductDTO[];
  emptyHint: string;
  seeAllHref?: string;
  seeAllLabel?: string;
}) {
  return (
    <section aria-labelledby={`${id}-heading`}>
      <div className="mb-4 flex items-center justify-between">
        <h2 id={`${id}-heading`} className="text-lg font-bold text-zinc-900">
          {title}
        </h2>
        <Link
          href={
            seeAllHref ??
            `/search?sort=${id === 'trending' ? 'relevance' : id === 'new' ? 'newest' : 'best_selling'}`
          }
          className="text-sm font-medium text-accent hover:text-accent-strong"
        >
          {seeAllLabel ?? 'See all →'}
        </Link>
      </div>
      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-10 text-center text-sm text-zinc-500">
          {emptyHint}
        </div>
      ) : (
        <LazySection minHeight={520}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.slice(0, 8).map((product, productIndex) => (
              <Reveal key={product.id} index={productIndex} className="h-full">
                <ProductCard product={product} />
              </Reveal>
            ))}
          </div>
        </LazySection>
      )}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-8">
      {[...Array(3)].map((_, i) => (
        <div key={i}>
          <Skeleton className="mb-4 h-6 w-40" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {[...Array(4)].map((_, j) => (
              <Skeleton key={j} className="h-64 w-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
