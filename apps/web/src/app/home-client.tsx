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
  LayoutGrid,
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
import { ErrorState, SectionHeading, Skeleton } from '@/components/ui';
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

export default function HomeClient() {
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

  // Live, data-driven hero caption (never filler copy): once the home payload
  // lands, show the real breadth of what a visitor can shop right now.
  const heroCaption = home
    ? `${home.featuredStores.length} stores · ${new Set(
        [...home.trendingProducts, ...home.bestSellingProducts, ...home.newArrivals].map((p) => p.id),
      ).size} products · ${BUSINESS_TAXONOMY.length} categories`
    : `${BUSINESS_TAXONOMY.length} categories`;

  return (
    <div className="space-y-14 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOME_JSON_LD).replace(/</g, '\\u003c'),
        }}
      />
      {/* Hero: the ink band and the LCP image paint from first byte; only the
          TEXT elements play the staggered entrance (data-hero), so Largest
          Contentful Paint is never delayed by motion (DESIGN.md §2.4). The
          old rise-in on the whole section delayed the LCP sample — removed. */}
      <section className="overflow-hidden rounded-2xl bg-ink text-white shadow-sm">
        <div className="grid grid-cols-1 items-center gap-5 px-5 py-6 sm:gap-8 sm:px-10 sm:py-10 lg:grid-cols-12 lg:gap-10 lg:px-12 lg:py-12">
          <div className="lg:col-span-7">
            <p
              data-hero
              style={{ '--motion-delay': '0ms' } as React.CSSProperties}
              className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300"
            >
              Multi-store marketplace &amp; storefront studio
            </p>
            <h1
              data-hero
              style={{ '--motion-delay': '70ms' } as React.CSSProperties}
              className="mt-3 max-w-2xl font-display text-3xl font-semibold tracking-tight sm:mt-4 sm:text-5xl sm:leading-[1.1]"
            >
              Shop everything. Launch your own store in minutes.
            </h1>
            <p
              data-hero
              style={{ '--motion-delay': '140ms' } as React.CSSProperties}
              className="mt-3 max-w-xl text-sm text-zinc-300 sm:mt-4 sm:text-lg"
            >
              Discover independent brands, book services, buy wholesale, or build your own storefront
              with AI-guided merchandising and visual editing.
            </p>
            <div
              data-hero
              style={{ '--motion-delay': '210ms' } as React.CSSProperties}
              className="mt-5 flex flex-wrap gap-2.5 sm:mt-7 sm:gap-3"
            >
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
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-xl border border-white/15 bg-slate-950/40 shadow-2xl">
              {/* LCP element: prioritize it over the below-fold rail images and
                  pin the intrinsic size so the hero paints without layout shift.
                  Deliberately NOT wrapped in any entrance motion. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/marketplace-hero.jpg"
                alt="Curated independent marketplace goods from electronics to ceramics and textiles"
                referrerPolicy="no-referrer"
                width={1376}
                height={768}
                fetchPriority="high"
                decoding="async"
                className="aspect-[16/10] w-full object-cover lg:aspect-[4/3]"
              />
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-black/65 px-4 py-2.5 text-xs text-zinc-200 backdrop-blur-sm">
                <span>Physical · Digital · Bookable Services</span>
                <span className="shrink-0 whitespace-nowrap font-semibold text-white tabular-nums">
                  {heroCaption}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="categories-heading">
        <SectionHeading
          index="01"
          eyebrow="Browse"
          title="Shop by category"
          id="categories-heading"
          actionHref="/search"
          actionLabel="All categories →"
        />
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
                  className="card-lift cat-tile group flex h-full flex-col items-center rounded-xl border border-zinc-200 bg-white px-3 py-4 text-center"
                >
                <span className={`cat-icon flex h-10 w-10 items-center justify-center rounded-lg group-hover:bg-accent-soft group-hover:text-accent ${tone}`}>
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
          {/* 14th balance tile fills the 2x7 desktop grid cleanly with zero orphan hole (DES-08). */}
          <Reveal index={BUSINESS_TAXONOMY.length} className="h-full">
            <Link
              href="/search"
              className="card-lift cat-tile group flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50/70 px-3 py-4 text-center hover:border-accent hover:bg-accent-soft/40"
            >
              <span className="cat-icon flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-200/70 text-zinc-700 group-hover:bg-accent-soft group-hover:text-accent">
                <LayoutGrid className="h-5 w-5" aria-hidden />
              </span>
              <span className="mt-2.5 text-xs font-semibold text-zinc-800 group-hover:text-accent">
                Explore all categories
              </span>
              <span className="mt-1 text-[11px] text-zinc-500">Full catalog</span>
            </Link>
          </Reveal>
        </div>
      </section>

      {error && <ErrorState message={error} />}
      {!error && !home && <HomeSkeleton />}

      {home && (
        <>
          <ProductRail id="trending" index="02" eyebrow="Most shopped" title="Trending now" products={home.trendingProducts} emptyHint="No trending products yet — check back soon." />
          <ProductRail id="best" index="03" eyebrow="Proven favorites" title="Best sellers" products={home.bestSellingProducts} emptyHint="No best sellers yet — be the first store to sell here." />
          <ProductRail id="new" index="04" eyebrow="Just landed" title="New arrivals" products={home.newArrivals} emptyHint="Fresh products land here every day." />
          {recentlyViewed.length > 0 && (
            <ProductRail
              id="recent"
              index="05"
              eyebrow="Pick up where you left off"
              title="Recently viewed"
              products={recentlyViewed}
              emptyHint=""
              seeAllHref="/search"
              seeAllLabel="Browse catalog →"
            />
          )}

          <section aria-labelledby="stores-heading">
            <SectionHeading
              index="06"
              eyebrow="Meet the makers"
              title="Featured stores"
              id="stores-heading"
              actionHref="/stores"
              actionLabel="Browse all stores →"
            />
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
  index,
  eyebrow,
  title,
  products,
  emptyHint,
  seeAllHref,
  seeAllLabel,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
  products: ProductDTO[];
  emptyHint: string;
  seeAllHref?: string;
  seeAllLabel?: string;
}) {
  return (
    <section aria-labelledby={`${id}-heading`}>
      <SectionHeading
        index={index}
        eyebrow={eyebrow}
        title={title}
        id={`${id}-heading`}
        meta={products.length > 0 ? `${products.length} curated` : undefined}
        actionHref={
          seeAllHref ??
          `/search?sort=${id === 'trending' ? 'relevance' : id === 'new' ? 'newest' : 'best_selling'}`
        }
        actionLabel={seeAllLabel ?? 'See all →'}
      />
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
