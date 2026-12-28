'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Store } from 'lucide-react';
import { Card, StarRating } from '@/components/ui';
import { apiDelete, apiPost } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel, getCategoryName } from '@/lib/marketplace-helpers';
import { thumbnailUrl } from '@/lib/img-variants';
import { cx, formatCents, initialsFor, surfaceToneFor } from '@/lib/utils';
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
    <Card
      className={cx(
        'card-lift group flex h-full flex-col overflow-hidden rounded-[28px] p-2',
        className,
      )}
    >
      <Link
        href={`/store/${store.slug}`}
        className="relative block h-36 overflow-hidden rounded-[22px] bg-mist"
      >
        {store.coverUrl && !coverFailed ? (
          <>
            {!coverLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
            <img
              ref={coverRef}
              src={thumbnailUrl(store.coverUrl, 640)}
              alt={`${store.name} cover`}
              referrerPolicy="no-referrer"
              loading="lazy"
              onLoad={() => setCoverLoaded(true)}
              onError={() => {
                setCoverFailed(true);
                setCoverLoaded(true);
              }}
              className={cx(
                'h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]',
                coverLoaded ? 'opacity-100' : 'opacity-0',
              )}
              decoding="async"
            />
          </>
        ) : (
          <div className={cx('h-full w-full', surfaceToneFor(store.id))} />
        )}
        <div className="absolute -bottom-5 left-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-[3px] border-paper bg-paper shadow-lift">
          {store.logoUrl && !logoFailed ? (
            <>
              {!logoLoaded && <div className="skeleton absolute inset-0" aria-hidden />}
              <img
                ref={logoRef}
                src={thumbnailUrl(store.logoUrl, 160)}
                alt={`${store.name} logo`}
                referrerPolicy="no-referrer"
                loading="lazy"
                onLoad={() => setLogoLoaded(true)}
                onError={() => {
                  setLogoFailed(true);
                  setLogoLoaded(true);
                }}
                className={cx('h-full w-full object-cover', logoLoaded ? 'opacity-100' : 'opacity-0')}
                decoding="async"
              />
            </>
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center text-sm font-semibold text-paper',
                surfaceToneFor(store.name),
              )}
            >
              {initialsFor(store.name) || <Store className="h-4 w-4" aria-hidden />}
            </div>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col px-3 pt-8 pb-3">
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">
            {store.isFeatured ? <span className="font-semibold text-ember">Featured</span> : null}
            {store.isFeatured ? ' · ' : null}
            {categoryLabel}
          </span>
          {store.ratingCount > 0 && <StarRating rating={store.ratingAvg} />}
        </div>

        <Link
          href={`/store/${store.slug}`}
          className="mt-1.5 truncate font-display text-[23px] leading-tight font-semibold tracking-[-0.02em] text-ink transition-colors hover:text-ember"
        >
          {store.name}
        </Link>

        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-muted">
          {store.tagline}
        </p>

        {previews.length > 0 && (
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {previews.slice(0, 4).map((item) => (
              <StorePreviewTile key={item.id} item={item} currency={store.currency} />
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center gap-2 text-xs text-muted tabular-nums">
          <span>{formatCountLabel(store.productCount, 'product')}</span>
          <span aria-hidden>·</span>
          <span>{formatCountLabel(store.followerCount, 'follower')}</span>
        </div>

        <div className="mt-auto flex gap-2 pt-4">
          <Link
            href={`/store/${store.slug}`}
            className="btn-motion flex h-10 flex-1 items-center justify-center rounded-full bg-ink px-3 text-[13px] font-semibold text-paper hover:bg-ember"
          >
            Visit store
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
      className="relative block aspect-square overflow-hidden rounded-xl border border-line bg-mist"
    >
      {item.image && !failed ? (
        <>
          {!loaded && <div className="skeleton absolute inset-0" aria-hidden />}
          <img
            ref={ref}
            src={thumbnailUrl(item.image, 160)}
            alt={item.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onError={() => {
              setFailed(true);
              setLoaded(true);
            }}
            className={cx(
              'h-full w-full object-cover transition-transform duration-500 group-hover:scale-105',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
            decoding="async"
          />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center px-1 text-[10px] font-medium text-muted tabular-nums">
          {formatCents(item.priceCents, currency || 'USD')}
        </div>
      )}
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
        'btn-motion press inline-flex h-10 items-center gap-1 rounded-full border px-4 text-[13px] font-semibold whitespace-nowrap',
        following
          ? 'border-ink bg-ink text-paper hover:bg-ember'
          : 'border-line-strong bg-paper text-ink hover:border-ink',
      )}
    >
      {following && <Check className="h-3.5 w-3.5" aria-hidden />}
      <span>{following ? 'Following' : 'Follow'}</span>
    </button>
  );
}
