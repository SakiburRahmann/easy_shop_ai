'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Store } from 'lucide-react';
import { Card, StarRating } from '@/components/ui';
import { apiDelete, apiPost } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel, getCategoryName } from '@/lib/marketplace-helpers';
import { thumbnailUrl } from '@/lib/img-variants';
import { cx, formatCents, gradientFor, initialsFor } from '@/lib/utils';
import type { StoreDTO } from '@easyshop/shared';

interface StorePreviewProduct {
  id: string;
  slug: string;
  title: string;
  image: string | null;
  priceCents: number;
}

export type StoreWithPreviews = StoreDTO & {
  previewProducts?: StorePreviewProduct[];
};

export function StoreCard({
  store,
  initialFollowing = false,
  onFollowChange,
  className,
}: {
  store: StoreWithPreviews;
  initialFollowing?: boolean;
  onFollowChange?: (storeId: string, following: boolean) => void;
  className?: string;
}) {
  const previews = store.previewProducts ?? [];
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [logoLoaded, setLogoLoaded] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const coverRef = useRef<HTMLImageElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setCoverFailed(false);
    const el = coverRef.current;
    setCoverLoaded(Boolean(el && el.complete && el.naturalWidth > 0));
  }, [store.coverUrl]);

  useEffect(() => {
    setLogoFailed(false);
    const el = logoRef.current;
    setLogoLoaded(Boolean(el && el.complete && el.naturalWidth > 0));
  }, [store.logoUrl]);

  const categoryLabel = getCategoryName(store.categoryId);

  return (
    <Card className={cx('card-lift group flex h-full flex-col overflow-hidden', className)}>
      <Link href={`/store/${store.slug}`} className="relative block h-28 bg-zinc-100">
        {store.coverUrl && !coverFailed ? (
          <>
            {!coverLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={coverRef}
              src={thumbnailUrl(store.coverUrl, 640)}
              alt={`${store.name} cover`}
              referrerPolicy="no-referrer"
              onLoad={() => setCoverLoaded(true)}
              onError={() => {
                setCoverFailed(true);
                setCoverLoaded(true);
              }}
              className={cx(
                'h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
                coverLoaded ? 'opacity-100' : 'opacity-0',
              )}
              decoding="async"
            />
          </>
        ) : (
          <div className={cx('h-full w-full bg-gradient-to-br', gradientFor(store.id))} />
        )}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent"
        />
        <div className="absolute -bottom-5 left-4 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border-2 border-white bg-white shadow-sm">
          {store.logoUrl && !logoFailed ? (
            <>
              {!logoLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={logoRef}
                src={thumbnailUrl(store.logoUrl, 160)}
                alt={`${store.name} logo`}
                referrerPolicy="no-referrer"
                onLoad={() => setLogoLoaded(true)}
                onError={() => {
                  setLogoFailed(true);
                  setLogoLoaded(true);
                }}
                className={cx('h-full w-full object-cover transition-opacity duration-200', logoLoaded ? 'opacity-100' : 'opacity-0')}
                decoding="async"
              />
            </>
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center bg-gradient-to-br text-sm font-bold text-white',
                gradientFor(store.name),
              )}
            >
              {initialsFor(store.name) || <Store className="h-4 w-4" aria-hidden />}
            </div>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col px-4 pt-7 pb-4">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-500">
          <span className="truncate">
            {store.isFeatured ? (
              <>
                <span className="text-accent font-semibold">Featured</span>
                <span aria-hidden> · </span>
              </>
            ) : null}
            {categoryLabel}
          </span>
          <StarRating rating={store.ratingAvg} />
        </div>

        <Link
          href={`/store/${store.slug}`}
          className="mt-1 truncate text-base font-semibold tracking-tight text-zinc-950 transition-colors hover:text-accent"
        >
          {store.name}
        </Link>

        <p className="mt-1 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-zinc-500">
          {store.tagline}
        </p>

        {previews.length > 0 && (
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {previews.slice(0, 4).map((item) => (
              <StorePreviewTile key={item.id} item={item} currency={store.currency} />
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
          <span>{formatCountLabel(store.productCount, 'product')}</span>
          <span aria-hidden>·</span>
          <span>{formatCountLabel(store.followerCount, 'follower')}</span>
        </div>

        <div className="mt-auto flex gap-2 pt-3">
          <Link
            href={`/store/${store.slug}`}
            className="btn-motion group/cta flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-sm font-medium text-white hover:bg-ink-strong"
          >
            <span>Visit Store</span>
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover/cta:translate-x-0.5"
              aria-hidden
            />
          </Link>
          <FollowButton
            storeId={store.id}
            storeName={store.name}
            initialFollowing={initialFollowing}
            onFollowChange={onFollowChange}
          />
        </div>
      </div>
    </Card>
  );
}

function StorePreviewTile({ item, currency }: { item: StorePreviewProduct; currency?: string | null }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFailed(false);
    const el = ref.current;
    setLoaded(Boolean(el && el.complete && el.naturalWidth > 0));
  }, [item.image]);

  return (
    <Link
      href={`/product/${item.slug}`}
      title={`${item.title} (${formatCents(item.priceCents, currency || 'USD')})`}
      className="group/prev relative block aspect-square overflow-hidden rounded-md border border-zinc-200 bg-zinc-100"
    >
      {item.image && !failed ? (
        <>
          {!loaded && <div className="skeleton absolute inset-0" aria-hidden />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={ref}
            src={thumbnailUrl(item.image, 160)}
            alt={item.title}
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => {
              setFailed(true);
              setLoaded(true);
            }}
            className={cx(
              'h-full w-full object-cover transition-all duration-300 group-hover/prev:scale-105',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
            decoding="async"
          />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center px-1 text-[10px] font-semibold text-zinc-600 tabular-nums">
          {formatCents(item.priceCents, currency || 'USD')}
        </div>
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-center text-[10px] font-medium text-white opacity-0 transition-opacity duration-150 tabular-nums group-hover/prev:opacity-100"
      >
        {formatCents(item.priceCents, currency || 'USD')}
      </span>
    </Link>
  );
}

function FollowButton({
  storeId,
  storeName,
  initialFollowing,
  onFollowChange,
}: {
  storeId: string;
  storeName: string;
  initialFollowing: boolean;
  onFollowChange?: (storeId: string, following: boolean) => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFollowing(initialFollowing);
  }, [initialFollowing]);

  async function toggle() {
    if (!user) {
      router.push('/login?next=/stores');
      return;
    }
    if (busy) return;
    setBusy(true);
    const next = !following;
    setFollowing(next);
    try {
      if (next) {
        await apiPost(`/stores/${storeId}/follow`);
      } else {
        await apiDelete(`/stores/${storeId}/follow`);
      }
      onFollowChange?.(storeId, next);
    } catch {
      setFollowing(!next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void toggle()}
      aria-pressed={following}
      aria-label={following ? `Unfollow ${storeName}` : `Follow ${storeName}`}
      className={cx(
        'btn-motion press inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-medium whitespace-nowrap',
        following
          ? 'border-accent-border bg-accent-soft text-accent hover:bg-accent-border/40'
          : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50',
      )}
      title={following ? 'Unfollow store' : 'Follow store'}
    >
      {following && <Check className="h-3.5 w-3.5" aria-hidden />}
      <span>{following ? 'Following' : 'Follow'}</span>
    </button>
  );
}
