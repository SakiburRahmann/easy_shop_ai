'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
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
    <div className="space-y-11 py-5">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOME_JSON_LD).replace(/</g, '\\u003c'),
        }}
      />
      {/* Hero: bright, editorial storefront hero (owner reference pack:
          Shopify home + Clothing_Store template) — white canvas, oversized
          Playfair headline, ink CTA, image led. The ink text and the LCP
          image paint from first byte; only the TEXT elements play the
          staggered entrance (data-hero), so Largest Contentful Paint is
          never delayed by motion (DESIGN.md §2.4). */}
      <section className="pt-2">
        <div className="grid grid-cols-1 items-center gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-6">
            <p
              data-hero
              style={{ '--motion-delay': '0ms' } as React.CSSProperties}
              className="text-xs font-semibold uppercase tracking-[0.16em] text-accent"
            >
              Multi-store marketplace &amp; storefront studio
            </p>
            <h1
              data-hero
              style={{ '--motion-delay': '70ms' } as React.CSSProperties}
              className="mt-3 font-display text-4xl leading-[1.08] font-semibold tracking-tight text-zinc-950 sm:mt-4 sm:text-6xl"
            >
              Shop everything.
              <br />
              Launch your own store.
            </h1>
            <p
              data-hero
              style={{ '--motion-delay': '140ms' } as React.CSSProperties}
              className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-600 sm:text-base"
            >
              Discover independent brands, book services, buy wholesale, or build your own
              storefront with AI-guided merchandising and visual editing.
            </p>
            <div
              data-hero
              style={{ '--motion-delay': '210ms' } as React.CSSProperties}
              className="mt-6 flex flex-wrap items-center gap-3"
            >
              <Link
                href="/search"
                className="btn-motion group inline-flex items-center gap-2 rounded-lg bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-ink-strong"
              >
                Start shopping
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
              <Link
                href="/stores"
                className="btn-motion rounded-lg border border-zinc-300 bg-white px-5 py-3 text-sm font-semibold text-zinc-900 transition hover:border-ink"
              >
                Browse stores
              </Link>
              <Link
                href="/sell"
                className="link-underline inline-flex items-center gap-1 px-2 py-2 text-sm font-medium text-zinc-700 hover:text-accent-strong"
              >
                Launch your store
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            <p
              data-hero
              style={{ '--motion-delay': '280ms' } as React.CSSProperties}
              className="mt-5 text-xs text-zinc-500 tabular-nums"
            >
              Physical · Digital · Bookable Services — {heroCaption}
            </p>
          </div>
          <div className="lg:col-span-6">
            <div className="relative">
              {/* Offset accent frame behind the image — the reference
                  template's editorial framing device. Decorative only. */}
              <div
                aria-hidden
                className="absolute -bottom-3 -right-3 hidden h-full w-full rounded-xl border-2 border-accent-border sm:block"
              />
              {/* LCP element: prioritize it over the below-fold rail images and
                  pin the intrinsic size so the hero paints without layout shift.
                  Deliberately NOT wrapped in any entrance motion. */}
              <img
                src="/images/marketplace-hero.jpg"
                alt="Curated independent marketplace goods from electronics to ceramics and textiles"
                referrerPolicy="no-referrer"
                width={1376}
                height={768}
                fetchPriority="high"
                decoding="async"
                className="relative aspect-[16/10] w-full rounded-xl border border-zinc-200 object-cover shadow-[0_18px_40px_-24px_rgb(24_24_27/0.35)] lg:aspect-[4/3]"
              />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="categories-heading">
        <SectionHeading
          eyebrow="Browse"
          title="Shop by category"
          id="categories-heading"
          actionHref="/search"
          actionLabel="All categories →"
        />
        {/* Dense text chips (reference template's category bar): scan-friendly,
            honest live counts, no icon-tile filler. */}
        <div className="flex flex-wrap gap-2">
          {BUSINESS_TAXONOMY.map((cat) => {
            const count = home?.categoryCounts?.[cat.id] ?? 0;
            return (
              <Link
                key={cat.id}
                href={`/search?categoryId=${cat.id}`}
                className="group inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:border-accent hover:bg-accent-soft hover:text-accent-strong"
              >
                <span>{cat.name}</span>
                {count > 0 && (
                  <span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-500 tabular-nums group-hover:bg-white group-hover:text-accent-strong">
                    {formatCountLabel(count, 'item')}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {error && <ErrorState message={error} />}
      {!error && !home && <HomeSkeleton />}

      {home && (
        <>
          <ProductRail id="trending" eyebrow="Most shopped" title="Trending now" products={home.trendingProducts} emptyHint="No trending products yet — check back soon." />
          <ProductRail id="best" eyebrow="Proven favorites" title="Best sellers" products={home.bestSellingProducts} emptyHint="No best sellers yet — be the first store to sell here." />
          <ProductRail id="new" eyebrow="Just landed" title="New arrivals" products={home.newArrivals} emptyHint="Fresh products land here every day." />
          {recentlyViewed.length > 0 && (
            <ProductRail
              id="recent"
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
      <section
        aria-labelledby="seller-cta-heading"
        className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10"
      >
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
              For independent brands
            </p>
            <h2
              id="seller-cta-heading"
              className="mt-2 max-w-md font-display text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl"
            >
              Launch your storefront without hiring a studio
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-600">
              Start free with an agency-grade template, customize sections visually, and let your
              store AI answer buyer questions directly from your live catalog.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/sell"
                className="btn-motion group inline-flex items-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink-strong"
              >
                Become a seller
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
              <Link
                href="/themes"
                className="link-underline inline-flex items-center gap-1 px-2 py-2 text-sm font-medium text-accent hover:text-accent-strong"
              >
                Browse 39 live themes
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </div>
          <ol className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-zinc-50/70 lg:col-span-6">
            {[
              {
                step: '01',
                title: 'Pick a curated storefront theme',
                detail: 'Responsive typography, palettes, and category-tuned sections built in.',
              },
              {
                step: '02',
                title: 'Customize visually in minutes',
                detail: 'Reorder blocks, edit photos and copy live — zero code required.',
              },
              {
                step: '03',
                title: 'Sell with grounded Store AI',
                detail: 'Answers shopper questions with real stock, variants, and policies.',
              },
            ].map((item) => (
              <li key={item.step} className="flex items-start gap-4 px-5 py-4">
                <span className="font-mono text-xs font-semibold tabular-nums text-accent pt-0.5">
                  {item.step}
                </span>
                <div>
                  <p className="text-sm font-semibold text-zinc-900">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-600">{item.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      </Reveal>
    </div>
  );
}

function ProductRail({
  id,
  eyebrow,
  title,
  products,
  emptyHint,
  seeAllHref,
  seeAllLabel,
}: {
  id: string;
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
