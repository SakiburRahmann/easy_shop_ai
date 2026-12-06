'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Card, StarRating } from '@/components/ui';
import { apiDelete, apiPost } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { formatCountLabel } from '@/lib/marketplace-helpers';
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
  const [coverFailed, setCoverFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <Card className={cx('card-lift overflow-hidden', className)}>
      <div className="relative h-24 bg-zinc-100">
        {store.coverUrl && !coverFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl(store.coverUrl, 640)}
            alt={`${store.name} cover`}
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className={cx('h-full w-full bg-gradient-to-br', gradientFor(store.id))} />
        )}
        <div className="absolute -bottom-5 left-4 flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-white shadow">
          {store.logoUrl && !logoFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnailUrl(store.logoUrl, 160)}
              alt={`${store.name} logo`}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="h-full w-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center bg-gradient-to-br text-sm font-bold text-white',
                gradientFor(store.name),
              )}
            >
              {initialsFor(store.name)}
            </div>
          )}
        </div>
        {store.isFeatured && (
          <Badge tone="amber" className="absolute top-2 right-2">
            Featured
          </Badge>
        )}
      </div>

      <div className="px-4 pt-7 pb-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/store/${store.slug}`}
            className="text-sm font-semibold text-zinc-900 hover:text-accent"
          >
            {store.name}
          </Link>
          <StarRating rating={store.ratingAvg} />
        </div>
        <p className="mt-1 line-clamp-2 min-h-[2rem] text-xs text-zinc-500">{store.tagline}</p>

        {previews.length > 0 && (
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {previews.slice(0, 4).map((item) => (
              <Link
                key={item.id}
                href={`/product/${item.slug}`}
                title={`${item.title} (${formatCents(item.priceCents)})`}
                className="group/prev block overflow-hidden rounded-md border border-zinc-200 bg-zinc-50"
              >
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumbnailUrl(item.image, 320)}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="aspect-square w-full object-cover transition group-hover/prev:scale-105"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className="flex aspect-square items-center justify-center text-[10px] font-medium text-zinc-400">
                    {formatCents(item.priceCents)}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}

        <div className="mt-2.5 flex items-center gap-3 text-xs text-zinc-500">
          <span>{formatCountLabel(store.productCount, 'product')}</span>
          <span aria-hidden>·</span>
          <span>{formatCountLabel(store.followerCount, 'follower')}</span>
        </div>

        <div className="mt-3 flex gap-2">
          <Link
            href={`/store/${store.slug}`}
            className="flex-1 rounded-lg bg-ink px-3 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-ink-strong"
          >
            Visit Store
          </Link>
          <FollowButton
            storeId={store.id}
            initialFollowing={initialFollowing}
            onFollowChange={onFollowChange}
          />
        </div>
      </div>
    </Card>
  );
}

function FollowButton({
  storeId,
  initialFollowing,
  onFollowChange,
}: {
  storeId: string;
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
      className={cx(
        'rounded-lg border px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap',
        following
          ? 'border-accent-border bg-accent-soft text-accent hover:bg-accent-border/40'
          : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50',
      )}
      title={following ? 'Unfollow store' : 'Follow store'}
    >
      {following ? 'Following' : 'Follow'}
    </button>
  );
}
