'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Package } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { getOrders } from '@/features/commerce/api';
import { ORDER_STATUS_FILTERS } from '@/features/commerce/order-status';
import { lastPathSegment, useBrowserLocation, useRealtime, useResource } from '@/features/commerce/hooks';
import { OrderCard, OrderDetailView } from '@/features/commerce/components/order-detail';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Reveal } from '@/components/motion/reveal';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

const PAGE_SIZE = 12;
/** Grouped tabs ("In progress", "Returns") span several statuses; the API filters one status at a time. */
const SCAN_LIMIT = 100;

export default function OrdersPage() {
  return (
    <CommercePage>
      <OrdersRouter />
    </CommercePage>
  );
}

/** `/orders` lists orders; `/orders/<uuid>` (static-rewrite) shows one order. */
function OrdersRouter() {
  const { path, query } = useBrowserLocation();
  const { loading } = useAuth();
  if (loading || path === '') return <LoadingBlock label="Loading orders" rows={3} />;
  const segment = lastPathSegment(path);
  const orderId = segment && segment !== 'orders' ? segment : query?.get('id') ?? null;
  if (orderId) {
    return (
      <RequireSignedIn title="Sign in to view your order">
        <OrderDetailView orderId={orderId} />
      </RequireSignedIn>
    );
  }
  return (
    <RequireSignedIn title="Sign in to view your orders" description="Track order status, digital downloads, and return requests across stores.">
      <OrdersList />
    </RequireSignedIn>
  );
}

function OrdersList() {
  const { user } = useAuth();
  const [filterKey, setFilterKey] = useState('all');
  const [page, setPage] = useState(1);
  const filter = ORDER_STATUS_FILTERS.find((entry) => entry.key === filterKey) ?? ORDER_STATUS_FILTERS[0]!;
  const grouped = filter.statuses.length > 1;
  // Grouped tabs fetch the newest orders once and paginate here; single-status
  // tabs (and "All") paginate on the server.
  const serverStatus = filter.statuses.length === 1 ? filter.statuses[0] : undefined;

  const loader = useCallback(
    () => getOrders({ page: grouped ? 1 : page, limit: grouped ? SCAN_LIMIT : PAGE_SIZE, status: serverStatus }),
    [grouped, page, serverStatus],
  );
  const { data, loading, error, reload } = useResource(loader, [loader]);

  const userId = user?.id ?? null;
  const realtime = useRealtime(userId ? { table: 'orders', filter: `customer_id=eq.${userId}` } : null, () => void reload());

  useEffect(() => {
    setPage(1);
  }, [filterKey]);

  const matching = (data?.items ?? []).filter((order) => filter.statuses.length === 0 || filter.statuses.includes(order.status));
  const pageCount = grouped ? Math.max(1, Math.ceil(matching.length / PAGE_SIZE)) : (data?.meta.totalPages ?? 1);
  const orders = grouped ? matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : matching;
  const isEmpty = !loading && orders.length === 0;

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Your orders"
        description="Every order, grouped per store. Status updates arrive live while this page is open."
        actions={
          <span className="inline-flex items-center gap-2 text-xs text-stone-500">
            <span className={`h-2 w-2 rounded-full ${realtime ? 'bg-emerald-500' : 'bg-stone-300'}`} />
            {realtime ? 'Live updates on' : 'Live updates reconnecting'}
          </span>
        }
      />
      <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Filter orders">
        {ORDER_STATUS_FILTERS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={filterKey === entry.key}
            onClick={() => setFilterKey(entry.key)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition ${
              filterKey === entry.key ? 'bg-stone-950 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:ring-stone-400'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? (
        <LoadingBlock label="Loading orders" rows={3} />
      ) : isEmpty ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title={filterKey === 'all' ? 'No orders yet' : `Nothing in “${filter.label}”`}
          description="When you place an order it appears here with live status, tracking and downloads."
          action={
            <Link href="/" className="rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white">
              Start shopping
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order, i) => (
            <Reveal key={order.id} index={i}>
              <OrderCard order={order} onOpen={(id) => (window.location.href = `/order/${id}`)} />
            </Reveal>
          ))}
          {pageCount > 1 || page > 1 ? (
            <div className="flex items-center justify-between pt-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <span className="text-sm text-stone-600">
                Page {page} of {pageCount}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pageCount}
                onClick={() => setPage((current) => current + 1)}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
