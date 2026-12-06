'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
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
  Sparkles,
  Store,
  type LucideIcon,
} from 'lucide-react';
import { ProductCard } from '@/components/product-card';
import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
import { LazySection } from '@/components/lazy-section';
import { ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel } from '@/lib/marketplace-helpers';
import { BUSINESS_TAXONOMY, type ProductDTO, type StoreDTO } from '@easyshop/shared';

interface HomePayload {
  featuredStores: StoreWithPreviews[];
  trendingProducts: ProductDTO[];
  bestSellingProducts: ProductDTO[];
  newArrivals: ProductDTO[];
  categoryCounts: Record<string, number>;
}

const CATEGORY_META: Record<string, { icon: LucideIcon; tone: string }> = {
  'fashion-apparel': { icon: Shirt, tone: 'bg-rose-50 text-rose-600' },
  'beauty-personal-care': { icon: Sparkles, tone: 'bg-fuchsia-50 text-fuchsia-600' },
  'home-living': { icon: Home, tone: 'bg-amber-50 text-amber-700' },
  'food-drink': { icon: Coffee, tone: 'bg-orange-50 text-orange-600' },
  'electronics-tech': { icon: Cpu, tone: 'bg-indigo-50 text-indigo-600' },
  'health-fitness': { icon: HeartPulse, tone: 'bg-emerald-50 text-emerald-600' },
  'baby-kids-toys': { icon: Baby, tone: 'bg-sky-50 text-sky-600' },
  pets: { icon: PawPrint, tone: 'bg-teal-50 text-teal-600' },
  'art-crafts-media': { icon: Palette, tone: 'bg-purple-50 text-purple-600' },
  'automotive-transport': { icon: Car, tone: 'bg-slate-100 text-slate-700' },
  'services-bookings-events': { icon: CalendarCheck, tone: 'bg-cyan-50 text-cyan-700' },
  'digital-products-b2b': { icon: Briefcase, tone: 'bg-violet-50 text-violet-600' },
  'other-general': { icon: Store, tone: 'bg-zinc-100 text-zinc-700' },
};

export default function HomePage() {
  const { user } = useAuth();
  const [home, setHome] = useState<HomePayload | null>(null);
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
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <div className="space-y-14 py-6">
      <section className="rise-in overflow-hidden rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 text-white shadow-sm">
        <div className="grid grid-cols-1 items-center gap-8 px-6 py-10 sm:px-10 lg:grid-cols-12 lg:gap-10 lg:px-12 lg:py-12">
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100">
              Multi-store marketplace &amp; storefront studio
            </p>
            <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.1]">
              Shop everything. Launch your own store in minutes.
            </h1>
            <p className="mt-4 max-w-xl text-base text-indigo-100/90 sm:text-lg">
              Discover independent brands, book services, buy wholesale, or build your own storefront
              with AI-guided merchandising and visual editing.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/search"
                className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-indigo-900 shadow-sm transition hover:bg-indigo-50"
              >
                Start shopping
              </Link>
              <Link
                href="/stores"
                className="rounded-full border border-white/35 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Browse all stores
              </Link>
              <Link
                href="/seller"
                className="rounded-full border border-indigo-300/30 bg-indigo-500/25 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500/40"
              >
                Seller Studio
              </Link>
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-xl border border-white/15 bg-slate-950/40 shadow-2xl">
              {/* LCP element: prioritize it over the below-fold rail images and
                  pin the intrinsic size so the hero paints without layout shift. */}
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
              <div className="flex items-center justify-between bg-slate-950/75 px-4 py-2.5 text-xs text-indigo-100 backdrop-blur-sm">
                <span>Physical · Digital · Bookable Services</span>
                <span className="font-semibold text-white">13 Categories</span>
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
          <Link href="/search" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
            All categories →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {BUSINESS_TAXONOMY.map((cat) => {
            const meta = CATEGORY_META[cat.id];
            const Icon = meta?.icon ?? ShoppingBag;
            const tone = meta?.tone ?? 'bg-indigo-50 text-indigo-600';
            const count = home?.categoryCounts?.[cat.id] ?? 0;
            return (
              <Link
                key={cat.id}
                href={`/search?categoryId=${cat.id}`}
                className="card-lift group flex flex-col items-center rounded-xl border border-zinc-200 bg-white px-3 py-4 text-center"
              >
                <span className={`flex h-10 w-10 items-center justify-center rounded-full transition-transform group-hover:scale-110 ${tone}`}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="mt-2.5 text-xs font-medium text-zinc-800 group-hover:text-indigo-700">
                  {cat.name}
                </span>
                {count > 0 && (
                  <span className="mt-1 text-[11px] text-zinc-400">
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
          <ProductRail id="trending" title="Trending now" products={home.trendingProducts} emptyHint="No trending products yet — check back soon." />
          <ProductRail id="best" title="Best sellers" products={home.bestSellingProducts} emptyHint="No best sellers yet — be the first store to sell here." />
          <ProductRail id="new" title="New arrivals" products={home.newArrivals} emptyHint="Fresh products land here every day." />

          <section aria-labelledby="stores-heading">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="stores-heading" className="text-lg font-bold text-zinc-900">
                Featured stores
              </h2>
              <Link href="/stores" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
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
                  {home.featuredStores.map((store) => (
                    <StoreCard
                      key={store.id}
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
                  ))}
                </div>
              </LazySection>
            )}
          </section>
        </>
      )}

      <section className="rounded-2xl border border-indigo-100 bg-indigo-50 px-6 py-10 text-center sm:px-12">
        <h2 className="text-2xl font-bold text-zinc-900">Ready to sell?</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-600">
          Create multiple stores, pick a beautiful template, customize everything visually, and let
          your own AI assistant handle customer chat — all free to start.
        </p>
        <Link
          href="/sell"
          className="mt-6 inline-block rounded-full bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Become a seller
        </Link>
      </section>
    </div>
  );
}

function ProductRail({
  id,
  title,
  products,
  emptyHint,
}: {
  id: string;
  title: string;
  products: ProductDTO[];
  emptyHint: string;
}) {
  return (
    <section aria-labelledby={`${id}-heading`}>
      <div className="mb-4 flex items-center justify-between">
        <h2 id={`${id}-heading`} className="text-lg font-bold text-zinc-900">
          {title}
        </h2>
        <Link
          href={`/search?sort=${id === 'trending' ? 'relevance' : id === 'new' ? 'newest' : 'best_selling'}`}
          className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          See all →
        </Link>
      </div>
      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-10 text-center text-sm text-zinc-500">
          {emptyHint}
        </div>
      ) : (
        <LazySection minHeight={520}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.slice(0, 8).map((product) => (
              <ProductCard key={product.id} product={product} />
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
