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
import { ErrorState, Skeleton } from '@/components/ui';
import { apiGet } from '@/lib/api-client';
import { BUSINESS_TAXONOMY, type ProductDTO } from '@easyshop/shared';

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
  const [home, setHome] = useState<HomePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-14 py-6">
      <section className="rise-in overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 px-6 py-14 text-center text-white sm:px-12">
        <h1 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">
          Shop everything. Launch your own store in minutes.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-indigo-100 sm:text-lg">
          One marketplace, thousands of independent stores, and AI assistants that find exactly
          what you need — or help you sell what you make.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/search"
            className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-indigo-700 shadow hover:bg-indigo-50"
          >
            Start shopping
          </Link>
          <Link
            href="/stores"
            className="rounded-full border border-white/40 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Browse all stores
          </Link>
          <Link
            href="/seller"
            className="rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-white/20"
          >
            Seller Studio
          </Link>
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
            return (
              <Link
                key={cat.id}
                href={`/search?categoryId=${cat.id}`}
                className="card-lift group flex flex-col items-center rounded-xl border border-zinc-200 bg-white px-3 py-5 text-center"
              >
                <span className={`flex h-10 w-10 items-center justify-center rounded-full transition-transform group-hover:scale-110 ${tone}`}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="mt-2.5 text-xs font-medium text-zinc-700 group-hover:text-indigo-700">
                  {cat.name}
                </span>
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
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {home.featuredStores.map((store) => (
                  <StoreCard key={store.id} store={store} />
                ))}
              </div>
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
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {products.slice(0, 8).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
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
