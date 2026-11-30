'use client';

/**
 * All stores: the marketplace's shop directory. Every card is a real storefront
 * (`/s?shop=<slug>`) with its active product count and a product-image mosaic.
 * Directory data comes from GET /shops; nothing is invented client-side.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BUSINESS_TYPE_PRESETS,
  shopDirectoryItemSchema,
  type BusinessType,
  type ShopDirectoryItem,
} from '@easyshop/shared';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { CardSkeletonGrid } from '@/components/ui';
import { SiteFooter, SiteHeader } from '@/components/site/header';

const TYPES = Object.keys(BUSINESS_TYPE_PRESETS) as BusinessType[];

const TINTS: Record<BusinessType, string> = {
  fashion: '#e7eef7',
  electronics: '#eef1f7',
  beauty: '#f8efea',
  groceries: '#eaf2ea',
  home: '#f0ebe3',
  kids: '#f6eaea',
  other: '#f1f2f6',
};

/** "Fashion & apparel" reads better as "Fashion" on a small chip. */
function typeLabel(type: BusinessType): string {
  return BUSINESS_TYPE_PRESETS[type].label.split(' & ')[0] ?? type;
}

export default function StoresPage() {
  const [shops, setShops] = useState<ShopDirectoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [type, setType] = useState<BusinessType | ''>('');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    api<unknown[]>('/shops?limit=50')
      .then((rows) => {
        if (cancelled) return;
        setShops(
          rows.flatMap((row) => {
            const parsed = shopDirectoryItemSchema.safeParse(row);
            return parsed.success ? [parsed.data] : [];
          }),
        );
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    const map = new Map<BusinessType, number>();
    for (const shop of shops ?? [])
      map.set(shop.businessType, (map.get(shop.businessType) ?? 0) + 1);
    return map;
  }, [shops]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (shops ?? [])
      .filter((shop) => (type ? shop.businessType === type : true))
      .filter((shop) =>
        needle
          ? shop.name.toLowerCase().includes(needle) ||
            (shop.description ?? '').toLowerCase().includes(needle)
          : true,
      )
      .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
  }, [shops, type, query]);

  return (
    <div className="flex min-h-full flex-1 flex-col bg-white">
      <SiteHeader />

      <main className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-2 pb-5 pt-8">
          <div>
            <h1 className="text-[clamp(2.1rem,3.6vw,2.6rem)] font-extrabold tracking-[-0.045em] text-ink">
              All stores
            </h1>
            <p className="mt-1.5 max-w-[52ch] text-[13px] leading-relaxed text-muted">
              Every shop on EasyShopAI, each run by a real seller with its own storefront and AI
              assistant.
            </p>
          </div>
          <p className="pb-1.5 text-[12px] text-muted">
            {shops === null
              ? 'Loading…'
              : `${visible.length} store${visible.length === 1 ? '' : 's'}`}
          </p>
        </div>

        {/* filters */}
        <div className="flex flex-col gap-3 border-b border-line pb-4 lg:flex-row lg:items-center">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setQuery(draft);
            }}
            className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line pl-3.5 pr-1 lg:max-w-[380px]"
          >
            <Icon.Search size={15} className="shrink-0 text-muted" />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Search stores"
              aria-label="Search stores"
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted"
            />
            {draft ? (
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  setQuery('');
                }}
                aria-label="Clear store search"
                className="rounded-full p-1 text-muted hover:text-ink"
              >
                <Icon.X size={13} />
              </button>
            ) : null}
            <button
              type="submit"
              className="h-8 shrink-0 rounded-md bg-brand-600 px-4 text-[12.5px] font-semibold text-white transition hover:bg-brand-700"
            >
              Search
            </button>
          </form>

          <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            <Chip active={!type} onClick={() => setType('')} label="All" count={shops?.length} />
            {TYPES.map((entry) => (
              <Chip
                key={entry}
                active={type === entry}
                onClick={() => setType(entry)}
                label={typeLabel(entry)}
                count={counts.get(entry)}
              />
            ))}
          </div>

          <Link
            href="/search"
            className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold text-brand-600 hover:text-brand-700"
          >
            Browse products
            <Icon.ArrowRight size={13} />
          </Link>
        </div>

        <div className="mt-6">
          {failed ? (
            <div className="rounded-xl bg-wash px-4 py-10 text-center">
              <p className="text-[13px] font-semibold text-ink">Stores are unavailable right now</p>
              <p className="mt-1 text-[12px] text-muted">
                The marketplace API did not respond. Check the connection and try again.
              </p>
            </div>
          ) : shops === null ? (
            <CardSkeletonGrid count={8} />
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-16 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-wash text-ink/50">
                <Icon.Store size={19} />
              </div>
              <p className="text-[13px] font-semibold text-ink">No stores matched that filter</p>
              <p className="max-w-sm text-[12px] text-muted">
                Try another category or clear the search.
              </p>
              <button
                type="button"
                onClick={() => {
                  setType('');
                  setDraft('');
                  setQuery('');
                }}
                className="mt-2 h-9 rounded-lg bg-brand-600 px-4 text-[12px] font-semibold text-white"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((shop) => (
                <ShopCard key={shop.id} shop={shop} />
              ))}
            </div>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

function Chip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-semibold transition ${
        active
          ? 'border-brand-600 bg-brand-600 text-white'
          : 'border-line bg-white text-ink/75 hover:border-brand-300'
      }`}
    >
      {label}
      {typeof count === 'number' ? (
        <span className={active ? 'text-white/70' : 'text-muted'}>{count}</span>
      ) : null}
    </button>
  );
}

function ShopCard({ shop }: { shop: ShopDirectoryItem }) {
  const images = shop.topImages.slice(0, 2);
  const tint = TINTS[shop.businessType] ?? TINTS.other;

  return (
    <Link
      href={`/s?shop=${shop.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-line bg-white transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-[0_10px_30px_rgba(16,19,28,.07)]"
    >
      <div className="relative h-[140px] w-full overflow-hidden" style={{ backgroundColor: tint }}>
        {images.length > 0 ? (
          <div className={`grid h-full w-full gap-0.5 ${images.length > 1 ? 'grid-cols-2' : ''}`}>
            {images.map((image, index) => (
              <img
                key={`${image}-${index}`}
                src={image}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              />
            ))}
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <span className="text-[30px] font-extrabold tracking-[-0.04em] text-ink/20">
              {shop.name.slice(0, 1).toUpperCase()}
            </span>
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-ink/70">
          {typeLabel(shop.businessType)}
        </span>
      </div>

      <div className="flex flex-1 flex-col px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <span className="line-clamp-1 text-[14px] font-bold tracking-[-0.01em] text-ink">
            {shop.name}
          </span>
          <span className="shrink-0 text-[11px] text-muted">
            {shop.productCount} item{shop.productCount === 1 ? '' : 's'}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 min-h-[32px] text-[11.5px] leading-[1.5] text-muted">
          {shop.description ||
            'A small shop on EasyShopAI with an AI assistant that knows its catalog.'}
        </p>
        <span className="mt-2 flex items-center gap-1.5 text-[11.5px] font-semibold text-brand-600">
          Visit store
          <Icon.ArrowRight size={12} />
        </span>
      </div>
    </Link>
  );
}
