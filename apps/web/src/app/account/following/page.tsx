'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Star, Store } from 'lucide-react';
import { errorMessage, getFollowing, unfollowStore } from '@/features/commerce/api';
import { pluralize } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

function FollowingView() {
  const { data, loading, error, reload, setData } = useResource(getFollowing, []);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function unfollow(storeId: string) {
    setBusyId(storeId);
    setNotice(null);
    try {
      await unfollowStore(storeId);
      setData((current) => (current ?? []).filter((entry) => entry.storeId !== storeId));
    } catch (err) {
      setNotice(errorMessage(err, 'Could not unfollow the store.'));
    } finally {
      setBusyId(null);
    }
  }

  const entries = data ?? [];
  return (
    <>
      <PageHeader eyebrow="Account" title="Stores you follow" description="New products, announcements and updates from the stores you love." />
      {notice ? (
        <p className="mb-4 rounded-xl bg-stone-100 px-4 py-2 text-sm text-stone-700" role="status">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={3} /> : null}
      {!loading && entries.length === 0 ? (
        <EmptyState
          icon={<Store className="h-5 w-5" />}
          title="You do not follow any stores yet"
          description="Follow a store from its page or the stores directory to see it here."
          action={
            <Link href="/stores" className="rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white">
              Browse stores
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {entries.map((entry) => {
            const store = entry.store;
            const href = store?.slug ? `/store/${store.slug}` : null;
            return (
              <li key={entry.storeId} className="rounded-2xl border border-stone-200 bg-white p-5">
                {store ? (
                  <div className="flex items-start gap-4">
                    {store.logoUrl ? (
                      <img src={store.logoUrl} alt="" className="h-14 w-14 rounded-xl border border-stone-200 object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="grid h-14 w-14 place-items-center rounded-xl bg-stone-100 font-serif text-xl text-stone-500">
                        {store.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      {href ? (
                        <Link href={href} className="font-serif text-lg text-stone-950 hover:underline">
                          {store.name}
                        </Link>
                      ) : (
                        <h3 className="font-serif text-lg text-stone-950">{store.name}</h3>
                      )}
                      {store.tagline ? <p className="mt-0.5 line-clamp-2 text-sm text-stone-600">{store.tagline}</p> : null}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                        {store.ratingCount > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            {store.ratingAvg.toFixed(1)}
                          </span>
                        ) : null}
                        <span>{pluralize(store.followerCount, 'follower')}</span>
                        {store.isFeatured ? <Badge tone="brand">Featured</Badge> : null}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-stone-600">This store is no longer available.</p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {href ? (
                    <Link
                      href={href}
                      className="inline-flex items-center gap-2 rounded-full bg-stone-950 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800"
                    >
                      Visit store
                    </Link>
                  ) : null}
                  <Button size="sm" variant="secondary" disabled={busyId === entry.storeId} onClick={() => void unfollow(entry.storeId)}>
                    Unfollow
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function FollowingPage() {
  return (
    <CommercePage>
      <RequireSignedIn title="Sign in to see the stores you follow">
        <FollowingView />
      </RequireSignedIn>
    </CommercePage>
  );
}
