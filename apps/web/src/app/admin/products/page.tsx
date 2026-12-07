'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { errorMessage, getAdminProducts, updateAdminProduct } from '@/features/commerce/api';
import { formatMoney } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { ProductThumb } from '@/features/commerce/components/cart-parts';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@/features/commerce/components/primitives';

const PAGE_SIZE = 12;

function ProductsView() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, loading, error, reload, setData } = useResource(
    () => getAdminProducts({ page, limit: PAGE_SIZE, q: query || undefined, status: status || undefined }),
    [page, query, status],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  async function act(product: ProductDTO, body: { status?: 'active' | 'suspended'; isFeatured?: boolean }, message: string) {
    setBusyId(product.id);
    setNotice(null);
    try {
      await updateAdminProduct(product.id, body);
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((candidate) =>
                candidate.id === product.id
                  ? { ...candidate, status: body.status ?? candidate.status, isFeatured: body.isFeatured ?? candidate.isFeatured }
                  : candidate,
              ),
            }
          : current,
      );
      setNotice({ text: message, tone: 'info' });
    } catch (err) {
      setNotice({ text: errorMessage(err, 'The product could not be updated.'), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  const products = data?.items ?? [];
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
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products by title" className="pl-9" aria-label="Search products" />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-44" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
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

      {!loading && products.length === 0 ? (
        <EmptyState title="No products found" description="Try another search or status filter." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {products.map((product) => {
            const busy = busyId === product.id;
            const suspended = product.status === 'suspended';
            return (
              <li key={product.id} className="flex gap-4 rounded-lg border border-zinc-200 bg-white p-4">
                <ProductThumb images={product.images} title={product.title} className="h-20 w-20" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="line-clamp-2 font-medium text-stone-950">{product.title}</p>
                    <Badge tone={suspended ? 'danger' : product.status === 'active' ? 'success' : 'neutral'}>{product.status}</Badge>
                    {product.isFeatured ? <Badge tone="brand">Featured</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    {product.storeName ?? 'Store'} · {formatMoney(product.priceCents, product.storeCurrency)} · {product.fulfillmentType}
                    {product.trackInventory ? ` · ${product.stockQty} in stock` : ''}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {product.slug ? (
                      <Link
                        href={`/product/${product.slug}`}
                        className="inline-flex items-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-stone-900 hover:border-stone-500"
                      >
                        View
                      </Link>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          product,
                          { isFeatured: !product.isFeatured },
                          product.isFeatured ? 'Removed from featured.' : 'Product featured.',
                        )
                      }
                    >
                      {product.isFeatured ? 'Unfeature' : 'Feature'}
                    </Button>
                    {suspended ? (
                      <Button size="sm" disabled={busy} onClick={() => void act(product, { status: 'active' }, 'Product restored.')}>
                        Restore
                      </Button>
                    ) : (
                      <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(product, { status: 'suspended' }, 'Product suspended and hidden from shoppers.')}>
                        Suspend
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {meta && meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="text-sm tabular-nums text-stone-600">
            Page {page} of {meta.totalPages}
          </span>
          <Button variant="secondary" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </>
  );
}

export default function AdminProductsPage() {
  return (
    <CommercePage>
      <AdminShell title="Products" description="Feature standout listings and suspend products that should not be sold on the marketplace.">
        <ProductsView />
      </AdminShell>
    </CommercePage>
  );
}
