'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import type { StoreDTO } from '@easyshop/shared';
import { errorMessage, getAdminStores, updateAdminStore } from '@/features/commerce/api';
import { pluralize } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@/features/commerce/components/primitives';

const PAGE_SIZE = 12;

function StoresView() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, loading, error, reload, setData } = useResource(
    () => getAdminStores({ page, limit: PAGE_SIZE, q: query || undefined, status: status || undefined }),
    [page, query, status],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  async function act(store: StoreDTO, body: { status?: 'active' | 'suspended'; isFeatured?: boolean }, message: string) {
    setBusyId(store.id);
    setNotice(null);
    try {
      await updateAdminStore(store.id, body);
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((candidate) =>
                candidate.id === store.id
                  ? { ...candidate, status: body.status ?? candidate.status, isFeatured: body.isFeatured ?? candidate.isFeatured }
                  : candidate,
              ),
            }
          : current,
      );
      setNotice({ text: message, tone: 'info' });
    } catch (err) {
      setNotice({ text: errorMessage(err, 'The store could not be updated.'), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  const stores = data?.items ?? [];
  const meta = data?.meta;

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
          setPage(1);
        }}
        className="mb-6 flex flex-wrap items-center gap-3"
      >
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search stores by name" className="pl-9" aria-label="Search stores" />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-44" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="suspended">Suspended</option>
        </Select>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {notice ? (
        <p
          className={`mb-4 rounded-xl px-4 py-2 text-sm ${
            notice.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-stone-100 text-stone-700'
          }`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={3} /> : null}

      {!loading && stores.length === 0 ? (
        <EmptyState title="No stores found" description="Try another search or status filter." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
          <ul className="divide-y divide-stone-100">
            {stores.map((store) => {
              const busy = busyId === store.id;
              const suspended = store.status === 'suspended';
              return (
                <li key={store.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  {store.logoUrl ? (
                    <img src={store.logoUrl} alt="" className="h-12 w-12 rounded-xl border border-stone-200 object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="grid h-12 w-12 place-items-center rounded-xl bg-stone-100 font-serif text-lg text-stone-500">
                      {store.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-stone-950">{store.name}</p>
                      <Badge tone={suspended ? 'danger' : store.status === 'active' ? 'success' : 'neutral'}>{store.status}</Badge>
                      {store.isFeatured ? <Badge tone="brand">Featured</Badge> : null}
                    </div>
                    <p className="text-xs text-stone-500">
                      /{store.slug} · {pluralize(store.productCount, 'product')} · {pluralize(store.salesCount, 'sale')} ·{' '}
                      {store.ratingCount > 0 ? `${store.ratingAvg.toFixed(1)} / 5 (${store.ratingCount})` : 'no ratings yet'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/store/${store.slug}`} className="inline-flex items-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-stone-900 hover:border-stone-500">
                      Visit
                    </Link>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          store,
                          { isFeatured: !store.isFeatured },
                          store.isFeatured ? 'Removed from featured.' : 'Store featured.',
                        )
                      }
                    >
                      {store.isFeatured ? 'Unfeature' : 'Feature'}
                    </Button>
                    {suspended ? (
                      <Button size="sm" disabled={busy} onClick={() => void act(store, { status: 'active' }, 'Store restored.')}>
                        Restore
                      </Button>
                    ) : (
                      <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(store, { status: 'suspended' }, 'Store suspended. Its storefront and products are hidden from shoppers.')}>
                        Suspend
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Pager page={page} meta={meta} onChange={setPage} />
    </>
  );
}

function Pager({ page, meta, onChange }: { page: number; meta: { totalPages: number } | undefined; onChange: (page: number) => void }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="text-sm tabular-nums text-stone-600">
        Page {page} of {meta.totalPages}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= meta.totalPages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </div>
  );
}

export default function AdminStoresPage() {
  return (
    <CommercePage>
      <AdminShell title="Stores" description="Curate featured stores and suspend or restore storefronts that break the marketplace rules.">
        <StoresView />
      </AdminShell>
    </CommercePage>
  );
}
