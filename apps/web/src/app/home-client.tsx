'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Asterisk, Search } from 'lucide-react';
import { ProductCard } from '@/components/product-card';
import { StoreCard, type StoreWithPreviews } from '@/components/store-card';
import { LazySection } from '@/components/lazy-section';
import { ErrorState, SectionHeading, Skeleton } from '@/components/ui';
import { Reveal } from '@/components/motion/reveal';
import { Marquee } from '@/components/motion/marquee';
import { Counter } from '@/components/motion/counter';
import { apiGet } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel } from '@/lib/marketplace-helpers';
import { cx, formatCents } from '@/lib/utils';
import { SITE_ORIGIN } from '@/lib/site-config';
import { BUSINESS_TAXONOMY, type ProductDTO, type StoreDTO } from '@easyshop/shared';

interface HomePayload {
  featuredStores: StoreWithPreviews[];
  trendingProducts: ProductDTO[];
  bestSellingProducts: ProductDTO[];
  newArrivals: ProductDTO[];
  categoryCounts: Record<string, number>;
}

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

const HERO_WORDS = ['The', 'good', 'shops', 'are', 'here.'];

const RIBBON = [
  'Free delivery over $100',
  '64 storefront designs',
  'Physical goods',
  'Digital downloads',
  'Bookable services',
  'Store AI for every shop',
];

const WAYS_TO_BUY = [
  { n: '01', title: 'Physical goods', body: 'Shipped by the store with clear delivery estimates.' },
  { n: '02', title: 'Digital downloads', body: 'Files unlock right after checkout.' },
  { n: '03', title: 'Bookable services', body: 'Pick a date and time while you order.' },
];

const QUICK_SEARCHES = ['headphones', 'ceramics', 'coffee', 'digital'];

export default function HomeClient() {
  const router = useRouter();
  const { user } = useAuth();
  const [home, setHome] = useState<HomePayload | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<ProductDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [heroQuery, setHeroQuery] = useState('');

  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-7, 7]), {
    stiffness: 120,
    damping: 18,
    mass: 0.6,
  });
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [6, -6]), {
    stiffness: 120,
    damping: 18,
    mass: 0.6,
  });
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const parallaxY = useTransform(scrollYProgress, [0, 1], [0, 64]);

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
        if (!cancelled) setFollowedIds(new Set((data.stores ?? []).map((s) => s.id)));
      })
      .catch(() => {});
    apiGet<{ products: ProductDTO[] }>('/me/recently-viewed?limit=8')
      .then(({ data }) => {
        if (!cancelled) setRecentlyViewed(data.products ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  function submitHeroSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = heroQuery.trim();
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  }

  function handleHeroMove(e: React.MouseEvent<HTMLElement>) {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function handleHeroLeave() {
    pointerX.set(0);
    pointerY.set(0);
  }

  const spotlight = home?.trendingProducts?.[0] ?? null;
  const noMotion = Boolean(prefersReducedMotion);

  return (
    <div className="space-y-14 py-4 sm:space-y-20 sm:py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOME_JSON_LD).replace(/</g, '\\u003c'),
        }}
      />

      <section
        ref={heroRef}
        onMouseMove={handleHeroMove}
        onMouseLeave={handleHeroLeave}
        className="relative overflow-hidden rounded-[36px] bg-ink text-paper"
      >
        <div aria-hidden className="bg-dots-light pointer-events-none absolute inset-0 opacity-50" />
        <div
          aria-hidden
          className="pointer-events-none absolute top-[-180px] right-[-120px] h-[460px] w-[460px] rounded-full bg-ember/30 blur-3xl"
        />

        <div className="relative grid gap-12 px-6 py-12 sm:px-10 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-8 lg:px-14 lg:py-16">
          <div className="lg:col-span-7">
            <motion.p
              initial={noMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-paper/85"
            >
              <Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />
              Independent shops, one checkout
            </motion.p>

            <h1 className="mt-6 font-display text-[50px] leading-[0.94] font-semibold tracking-[-0.035em] text-paper sm:text-[76px] lg:text-[92px]">
              {HERO_WORDS.map((word, i) => (
                <span key={word} className="inline-block overflow-hidden pb-[0.06em] align-bottom">
                  <motion.span
                    className={cx(
                      'inline-block',
                      i === 1 && 'font-normal text-butter italic',
                    )}
                    initial={noMotion ? false : { y: '110%', rotate: 2 }}
                    animate={{ y: '0%', rotate: 0 }}
                    transition={{
                      duration: 0.9,
                      delay: 0.08 + i * 0.075,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    {word}
                    {i < HERO_WORDS.length - 1 ? '\u00A0' : ''}
                  </motion.span>
                </span>
              ))}
            </h1>

            <motion.p
              initial={noMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="mt-6 max-w-lg text-[15px] leading-relaxed text-paper/70 sm:text-base"
            >
              Buy physical goods, digital downloads and bookable services from independent
              makers. Each shop runs its own storefront and answers you directly.
            </motion.p>

            <motion.form
              onSubmit={submitHeroSearch}
              initial={noMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="mt-8 flex max-w-xl items-center gap-2 rounded-full bg-paper p-1.5 pl-5 shadow-float transition-shadow focus-within:ring-2 focus-within:ring-butter/70"
            >
              <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
              <input
                type="search"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="What are you shopping for?"
                aria-label="Search products"
                className="h-11 min-w-0 flex-1 bg-transparent px-1 text-sm text-ink outline-none placeholder:text-muted"
              />
              <button
                type="submit"
                className="btn-motion h-11 shrink-0 rounded-full bg-ember px-6 text-sm font-semibold text-paper hover:bg-ember-strong sm:px-7"
              >
                Search
              </button>
            </motion.form>

            <motion.div
              initial={noMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.58, ease: [0.22, 1, 0.36, 1] }}
              className="mt-4 flex flex-wrap items-center gap-2 text-xs text-paper/60"
            >
              <span className="mr-1">Try</span>
              {QUICK_SEARCHES.map((term) => (
                <Link
                  key={term}
                  href={`/search?q=${encodeURIComponent(term)}`}
                  className="rounded-full border border-white/15 px-3 py-1 font-medium text-paper/80 transition-colors hover:border-butter hover:text-paper"
                >
                  {term}
                </Link>
              ))}
            </motion.div>

            <motion.div
              initial={noMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.66, ease: [0.22, 1, 0.36, 1] }}
              className="mt-9 flex flex-wrap gap-x-10 gap-y-4 border-t border-white/10 pt-6"
            >
              <div>
                <p className="font-display text-[32px] leading-none font-semibold text-paper tabular-nums">
                  <Counter value={BUSINESS_TAXONOMY.length} />
                </p>
                <p className="mt-1.5 text-xs text-paper/55">categories</p>
              </div>
              <div>
                <p className="font-display text-[32px] leading-none font-semibold text-paper tabular-nums">
                  <Counter value={3} />
                </p>
                <p className="mt-1.5 text-xs text-paper/55">ways to buy</p>
              </div>
              <div>
                <p className="font-display text-[32px] leading-none font-semibold text-paper tabular-nums">
                  1
                </p>
                <p className="mt-1.5 text-xs text-paper/55">shared checkout</p>
              </div>
            </motion.div>
          </div>

          <div className="relative lg:col-span-5">
            <motion.div
              initial={noMotion ? false : { opacity: 0, scale: 0.94, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.95, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="relative mx-auto w-full max-w-[420px] lg:max-w-none"
              style={
                noMotion ? undefined : { rotateX, rotateY, transformPerspective: 1200 }
              }
            >
              <motion.div style={noMotion ? undefined : { y: parallaxY }}>
                <div className="relative">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-[30px] border border-white/10">
                    <img
                      src="/images/atelier-hero.jpg"
                      alt="A curated still life of goods from independent shops"
                      width={880}
                      height={1184}
                      referrerPolicy="no-referrer"
                      fetchPriority="high"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>

                  {spotlight && (
                    <motion.div
                      className="absolute -bottom-6 -left-2 w-[255px] sm:w-[290px]"
                      animate={noMotion ? undefined : { y: [0, -9, 0] }}
                      transition={
                        noMotion
                          ? undefined
                          : { duration: 5.5, repeat: Infinity, ease: 'easeInOut' }
                      }
                    >
                      <Link
                        href={`/product/${spotlight.slug}`}
                        className="flex items-center gap-3 rounded-[22px] bg-paper p-3 text-ink shadow-float transition-transform duration-300 hover:-translate-y-0.5"
                      >
                        {spotlight.images[0] ? (
                          <img
                            src={spotlight.images[0]}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-16 w-16 shrink-0 rounded-2xl object-cover"
                          />
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium text-muted">
                            Popular right now
                          </span>
                          <span className="mt-0.5 block truncate text-sm font-semibold">
                            {spotlight.title}
                          </span>
                          <span className="block text-[13px] font-semibold text-ember tabular-nums">
                            {formatCents(spotlight.priceCents, spotlight.storeCurrency || 'USD')}
                          </span>
                        </span>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                          <ArrowUpRight className="h-4 w-4" aria-hidden />
                        </span>
                      </Link>
                    </motion.div>
                  )}

                  <div className="absolute -top-5 -right-3 hidden h-24 w-24 sm:block lg:-right-6">
                    <div className="relative flex h-full w-full items-center justify-center rounded-full bg-butter shadow-float">
                      <svg
                        viewBox="0 0 100 100"
                        className={cx('absolute inset-0 h-full w-full', !noMotion && 'spin-slow')}
                        aria-hidden
                      >
                        <defs>
                          <path
                            id="hero-badge-path"
                            d="M 50,50 m -36,0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0"
                          />
                        </defs>
                        <text className="fill-ink text-[8.6px] font-bold">
                          <textPath href="#hero-badge-path" startOffset="0">
                            INDEPENDENT SHOPS · EASYSHOP AI ·
                          </textPath>
                        </text>
                      </svg>
                      <Asterisk className="relative h-6 w-6 text-ink" aria-hidden />
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      <div className="overflow-hidden rounded-full bg-ember">
        <Marquee
          durationSeconds={30}
          className="py-3"
          items={RIBBON}
          separator={<Asterisk className="h-4 w-4 text-butter" aria-hidden />}
          copyClassName="px-2 text-[13px] font-semibold text-paper"
        />
      </div>

      <section aria-label="What you can buy" className="grid gap-4 sm:grid-cols-3">
        {WAYS_TO_BUY.map((item, i) => (
          <Reveal key={item.n} index={i}>
            <div className="card-lift flex h-full flex-col rounded-[26px] border border-line bg-paper p-6">
              <span className="font-display text-[18px] leading-none text-ember italic">
                {item.n}
              </span>
              <h2 className="mt-8 font-display text-[26px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                {item.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.body}</p>
            </div>
          </Reveal>
        ))}
      </section>

      <section aria-labelledby="categories-heading">
        <SectionHeading
          index="01"
          eyebrow="Browse"
          title="Shop by category"
          id="categories-heading"
          actionHref="/search"
          actionLabel="All products"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Reveal className="col-span-2 sm:col-span-1">
            <Link
              href="/search"
              className="card-lift group flex h-full min-h-[128px] flex-col justify-between overflow-hidden rounded-[26px] bg-ember p-5 text-paper"
            >
              <span className="flex items-start justify-between">
                <Asterisk className="h-6 w-6 text-butter" aria-hidden />
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 transition-transform duration-300 group-hover:rotate-45">
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </span>
              </span>
              <span>
                <span className="block font-display text-[25px] leading-[1.05] font-semibold tracking-[-0.02em]">
                  Everything
                  <br />
                  in one place
                </span>
                <span className="mt-1 block text-xs text-paper/95">Browse the full catalog</span>
              </span>
            </Link>
          </Reveal>
          {BUSINESS_TAXONOMY.map((cat, i) => {
            const count = home?.categoryCounts?.[cat.id] ?? 0;
            return (
              <Reveal key={cat.id} index={i} staggerMs={45}>
                <Link
                  href={`/search?categoryId=${cat.id}`}
                  className="card-lift group flex h-full min-h-[128px] flex-col justify-between rounded-[26px] border border-line bg-paper p-5 hover:border-ink hover:bg-ink"
                >
                  <span className="flex items-center justify-between text-xs text-muted transition-colors group-hover:text-paper/60">
                    {count > 0 ? formatCountLabel(count, 'item') : 'Browse'}
                    <ArrowUpRight
                      className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden
                    />
                  </span>
                  <span className="font-display text-[22px] leading-[1.05] font-semibold tracking-[-0.02em] text-ink transition-colors group-hover:text-paper">
                    {cat.name}
                  </span>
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
          <ProductRail
            id="trending"
            index="02"
            kicker="Popular this week"
            title="Trending now"
            products={home.trendingProducts}
            emptyHint="No trending products yet. Check back soon."
            seeAllHref="/search?sort=relevance"
          />
          <ProductRail
            id="new"
            index="03"
            kicker="Fresh from the shops"
            title="New arrivals"
            products={home.newArrivals}
            emptyHint="New products from independent stores land here."
            seeAllHref="/search?sort=newest"
          />
          <ProductRail
            id="best"
            index="04"
            kicker="Loved by shoppers"
            title="Best sellers"
            products={home.bestSellingProducts}
            emptyHint="Best sellers appear here once stores make their first sales."
            seeAllHref="/search?sort=best_selling"
          />
          {recentlyViewed.length > 0 && (
            <ProductRail
              id="recent"
              index="05"
              kicker="Pick up where you left off"
              title="Recently viewed"
              products={recentlyViewed}
              emptyHint=""
              seeAllHref="/search"
              seeAllLabel="Browse catalog"
            />
          )}

          <section aria-labelledby="stores-heading">
            <SectionHeading
              index="06"
              eyebrow="Independent shops"
              title="Featured stores"
              id="stores-heading"
              actionHref="/stores"
              actionLabel="All stores"
            />
            {home.featuredStores.length === 0 ? (
              <div className="rounded-[26px] border border-dashed border-line-strong bg-paper px-6 py-10 text-center text-sm text-muted">
                No featured stores yet. Sellers can claim a spot by opening a store today.
              </div>
            ) : (
              <LazySection minHeight={420}>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {home.featuredStores.slice(0, 4).map((store, i) => (
                    <Reveal key={store.id} index={i} className="h-full">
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

      <section
        aria-labelledby="seller-cta-heading"
        className="overflow-hidden rounded-[36px] bg-ink text-paper"
      >
        <div className="grid lg:grid-cols-2">
          <div className="relative px-6 py-12 sm:px-12 sm:py-16 lg:py-20">
            <div
              aria-hidden
              className="bg-dots-light pointer-events-none absolute inset-0 opacity-40"
            />
            <div className="relative">
              <p className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-1.5 text-xs font-medium text-paper/80">
                <Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />
                Seller Studio
              </p>
              <h2
                id="seller-cta-heading"
                className="mt-5 max-w-[15ch] font-display text-[38px] leading-[1.0] font-semibold tracking-[-0.03em] text-paper sm:text-[52px] lg:text-[56px]"
              >
                Your shop deserves a storefront that{' '}
                <em className="font-normal text-butter">sells</em> it properly.
              </h2>
              <p className="mt-5 max-w-md text-[15px] leading-relaxed text-paper/70">
                Start from a ready design, change every section in the visual editor, and publish.
                Your store AI answers buyer questions from your real catalog.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/sell"
                  className="btn-motion group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-paper px-6 text-sm font-semibold text-ink hover:bg-butter"
                >
                  Open a store
                  <ArrowUpRight
                    className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden
                  />
                </Link>
                <Link href="/themes" className="link-underline text-sm font-semibold text-paper">
                  See the storefront themes
                </Link>
              </div>
            </div>
          </div>

          <div className="relative min-h-[280px] lg:min-h-[460px]">
            <img
              src="/images/atelier-seller-desk.jpg"
              alt="A seller packing orders at a warm wooden desk"
              width={1248}
              height={832}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <span className="absolute bottom-6 left-6 rounded-full bg-paper/95 px-4 py-2 text-xs font-semibold text-ink shadow-float">
              No listing fees
            </span>
          </div>
        </div>

        <div className="grid gap-px border-t border-white/10 bg-white/10 sm:grid-cols-3">
          {[
            {
              title: '64 ready storefront designs',
              body: 'Ten layout families across thirteen business categories. Preview each one live before you pick.',
            },
            {
              title: 'Edit anything, no code',
              body: 'Sections, photos, wording, palette and pages — all editable from one screen.',
            },
            {
              title: 'A store AI that knows your stock',
              body: 'Answers questions on product pages and in chat, then hands over to you when needed.',
            },
          ].map((feature) => (
            <div key={feature.title} className="bg-ink px-6 py-7 sm:px-8">
              <p className="text-[15px] font-semibold text-paper">{feature.title}</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-paper/60">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ProductRail({
  id,
  index,
  kicker,
  title,
  products,
  emptyHint,
  seeAllHref,
  seeAllLabel,
}: {
  id: string;
  index: string;
  kicker: string;
  title: string;
  products: ProductDTO[];
  emptyHint: string;
  seeAllHref?: string;
  seeAllLabel?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  function nudge(direction: 1 | -1) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  return (
    <section aria-labelledby={`${id}-heading`}>
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="mb-2 flex items-center gap-2.5 text-[13px] font-medium text-muted">
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-2 text-[11px] font-semibold text-paper tabular-nums">
                {index}
              </span>
              {kicker}
            </p>
            <h2
              id={`${id}-heading`}
              className="font-display text-[32px] leading-[1.04] font-semibold tracking-[-0.025em] text-ink sm:text-[44px]"
            >
              {title}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label={`Scroll ${title} left`}
              className="btn-motion hidden h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-paper text-ink hover:border-ink hover:bg-ink hover:text-paper sm:inline-flex"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label={`Scroll ${title} right`}
              className="btn-motion hidden h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-paper text-ink hover:border-ink hover:bg-ink hover:text-paper sm:inline-flex"
            >
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
            <Link
              href={seeAllHref ?? '/search'}
              className="btn-motion group ml-1 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-paper py-2 pr-2.5 pl-4 text-sm font-semibold text-ink hover:border-ink hover:bg-ink hover:text-paper"
            >
              {seeAllLabel ?? 'See all'}
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-paper transition-colors group-hover:bg-ember">
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </span>
            </Link>
          </div>
        </div>
      </Reveal>

      {products.length === 0 ? (
        <div className="rounded-[26px] border border-dashed border-line-strong bg-paper px-6 py-10 text-center text-sm text-muted">
          {emptyHint}
        </div>
      ) : (
        <LazySection minHeight={430}>
          <div
            ref={scrollerRef}
            className="no-scrollbar -mx-2 -my-2 flex snap-x snap-mandatory gap-4 overflow-x-auto px-2 py-3"
          >
            {products.slice(0, 10).map((product) => (
              <div
                key={product.id}
                className="w-[78vw] max-w-[330px] shrink-0 snap-start sm:w-[310px] lg:w-[318px]"
              >
                <ProductCard product={product} />
              </div>
            ))}
          </div>
        </LazySection>
      )}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-10">
      <div className="mb-6 flex items-end justify-between gap-4">
        <Skeleton className="h-11 w-56" />
        <Skeleton className="h-9 w-28 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {[...Array(4)].map((_, j) => (
          <Skeleton key={j} className="aspect-[4/5] w-full" />
        ))}
      </div>
      {[...Array(2)].map((_, i) => (
        <div key={i}>
          <div className="mb-6 flex items-end justify-between gap-4">
            <Skeleton className="h-11 w-56" />
            <Skeleton className="h-9 w-28 rounded-full" />
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {[...Array(4)].map((_, j) => (
              <Skeleton key={j} className="aspect-[4/5] w-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
