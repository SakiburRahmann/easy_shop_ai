'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Download, PartyPopper } from 'lucide-react';
import type { OrderDTO } from '@easyshop/shared';
import { errorMessage, getOrder } from '@/features/commerce/api';
import { safeHref } from '@/features/commerce/cart-actions';
import { useBrowserLocation } from '@/features/commerce/hooks';
import { OrderStatusBadge } from '@/features/commerce/components/order-parts';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { ErrorState, LoadingBlock, Money } from '@/features/commerce/components/primitives';

interface Loaded {
  id: string;
  order: OrderDTO | null;
  error: string | null;
}

export default function CheckoutConfirmationPage() {
  return (
    <CommercePage>
      <ConfirmationView />
    </CommercePage>
  );
}

function ConfirmationView() {
  const { query } = useBrowserLocation();
  const [loaded, setLoaded] = useState<Loaded[] | null>(null);
  const ids = (query?.get('orders') ?? '').split(',').map((id) => id.trim()).filter(Boolean);

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    const list = (query.get('orders') ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    void Promise.all(
      list.map<Promise<Loaded>>(async (id) => {
        try {
          return { id, order: await getOrder(id), error: null };
        } catch (err) {
          return { id, order: null, error: errorMessage(err, 'This order could not be loaded.') };
        }
      }),
    ).then((results) => {
      if (!cancelled) setLoaded(results);
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  if (!query || (loaded === null && ids.length > 0)) return <LoadingBlock label="Loading your orders" rows={2} />;

  // Currencies can differ between stores, so each order shows its own total.
  const orders = (loaded ?? []).filter((entry) => entry.order).map((entry) => entry.order as OrderDTO);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <PartyPopper className="mx-auto h-10 w-10 text-emerald-600" />
        <h1 className="mt-4 font-serif text-3xl tracking-tight text-stone-950 sm:text-4xl">Thank you. Your order is placed.</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-stone-600">
          {orders.length === 0
            ? 'We could not find the orders for this confirmation.'
            : `${orders.length === 1 ? 'One order was' : `${orders.length} orders were`} created, one per store. You will be notified here and in your account when each store updates its status.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/orders" className="inline-flex items-center gap-2 rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800">
            View my orders <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/" className="inline-flex items-center gap-2 rounded-full border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-900 hover:border-stone-500">
            Continue shopping
          </Link>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {(loaded ?? []).map((entry) =>
          entry.order ? (
            <article key={entry.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-stone-500">Order {entry.order.orderNumber}</p>
                  <h2 className="mt-0.5 font-serif text-lg text-stone-950">{entry.order.storeName ?? 'Store'}</h2>
                </div>
                <div className="text-right">
                  <OrderStatusBadge status={entry.order.status} />
                  <p className="mt-1.5 text-sm font-semibold text-stone-950 tabular-nums">
                    <Money cents={entry.order.totalCents} currency={entry.order.storeCurrency} />
                  </p>
                </div>
              </div>
              <ul className="mt-4 space-y-2">
                {entry.order.items.map((item) => {
                  const downloadUrl = item.digitalDownloadUrl ? safeHref(item.digitalDownloadUrl) : null;
                  return (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-stone-700">
                        {item.title} <span className="text-stone-500">× {item.quantity}</span>
                      </span>
                      {item.fulfillmentType === 'digital' ? (
                        downloadUrl ? (
                          <a
                            href={downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full bg-stone-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
                          </a>
                        ) : (
                          <span className="text-xs text-stone-500">Unlocks when the store confirms payment</span>
                        )
                      ) : (
                        <span className="tabular-nums text-stone-900">
                          <Money cents={item.lineTotalCents} currency={entry.order?.storeCurrency} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/order/${entry.order.id}`} className="text-xs text-stone-600 underline-offset-4 hover:underline">
                  Track this order
                </Link>
                {entry.order.storeSlug ? (
                  <Link href={`/store/${entry.order.storeSlug}`} className="text-xs text-stone-600 underline-offset-4 hover:underline">
                    Visit {entry.order.storeName ?? 'store'}
                  </Link>
                ) : null}
              </div>
            </article>
          ) : (
            <ErrorState key={entry.id} message={entry.error ?? 'This order could not be loaded.'} />
          ),
        )}
      </div>
    </div>
  );
}
