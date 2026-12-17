'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, Download } from 'lucide-react';
import type { OrderDTO } from '@easyshop/shared';
import { errorMessage, getOrder } from '@/features/commerce/api';
import { safeHref } from '@/features/commerce/cart-actions';
import { formatAddressLines, type Address } from '@/features/commerce/checkout-rules';
import { formatConfirmationHeadline, formatConfirmationSubtext } from '@/features/commerce/checkout-presentation';
import { formatDateTime } from '@/features/commerce/format';
import { useBrowserLocation } from '@/features/commerce/hooks';
import { OrderStatusBadge, OrderTotals } from '@/features/commerce/components/order-parts';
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
  const prefersReducedMotion = useReducedMotion();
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
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-lg border border-zinc-200 bg-white p-8 text-center"
      >
        <motion.div
          initial={prefersReducedMotion ? false : { scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 22 }}
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"
        >
          <CheckCircle2 className="h-6 w-6" aria-hidden />
        </motion.div>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-zinc-900">
          {formatConfirmationHeadline(orders.length)}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-zinc-600">
          {formatConfirmationSubtext(orders.length)}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link
            href="/orders"
            className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 items-center gap-2 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-white hover:bg-ink-strong"
          >
            View my orders <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link
            href="/"
            className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-2 text-sm font-medium text-zinc-900 hover:border-zinc-400 hover:bg-zinc-50"
          >
            Continue shopping
          </Link>
        </div>
      </motion.div>

      <div className="mt-6 space-y-4">
        {(loaded ?? []).map((entry, idx) =>
          entry.order ? (
            <ReceiptCard key={entry.id} order={entry.order} index={idx} prefersReducedMotion={prefersReducedMotion} />
          ) : (
            <ErrorState key={entry.id} message={entry.error ?? 'This order could not be loaded.'} />
          ),
        )}
      </div>
    </div>
  );
}

/** One per-store receipt card. The receipt facts come straight off the order
 *  the API returned — breakdown via the shared OrderTotals, address via the
 *  shared address formatter, payment in the order-detail page's exact
 *  wording. Nothing here is invented or estimated. */
function ReceiptCard({
  order,
  index,
  prefersReducedMotion,
}: {
  order: OrderDTO;
  index: number;
  prefersReducedMotion: boolean | null;
}) {
  const hasPhysicalItems = order.items.some((item) => item.fulfillmentType === 'physical');
  const addressLines = formatAddressLines(order.shippingAddress as unknown as Address | null);
  return (
    <motion.article
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: 0.06 * Math.min(index + 1, 6), ease: [0.16, 1, 0.3, 1] }}
      className="card-lift rounded-lg border border-zinc-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 tabular-nums">
            Order {order.orderNumber} · placed {formatDateTime(order.createdAt)}
          </p>
          <h2 className="mt-0.5 font-display text-lg font-semibold tracking-tight text-zinc-900">{order.storeName ?? 'Store'}</h2>
        </div>
        <div className="text-right">
          <OrderStatusBadge status={order.status} />
          <p className="mt-1.5 text-sm font-semibold text-zinc-900 tabular-nums">
            <Money cents={order.totalCents} currency={order.storeCurrency} />
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {order.paymentMethod === 'simulated_card' ? 'Card (simulated)' : 'Cash on delivery'} ·{' '}
            {order.paymentStatus === 'paid' ? 'paid' : order.paymentStatus === 'refunded' ? 'refunded' : 'payment pending'}
          </p>
        </div>
      </div>
      <ul className="mt-4 space-y-2">
        {order.items.map((item) => {
          const downloadUrl = item.digitalDownloadUrl ? safeHref(item.digitalDownloadUrl) : null;
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-zinc-700">
                {item.title} <span className="text-zinc-500 tabular-nums">× {item.quantity}</span>
              </span>
              {item.fulfillmentType === 'digital' ? (
                downloadUrl ? (
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-white hover:bg-ink-strong"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden /> Download
                  </a>
                ) : (
                  <span className="text-xs text-zinc-500">Unlocks when the store confirms payment</span>
                )
              ) : (
                <span className="tabular-nums text-zinc-900">
                  <Money cents={item.lineTotalCents} currency={order.storeCurrency} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 grid gap-5 border-t border-zinc-100 pt-4 sm:grid-cols-2">
        <div>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
            {hasPhysicalItems ? 'Shipping to' : 'Customer'}
          </h3>
          {addressLines.length > 0 ? (
            addressLines.map((line) => (
              <p key={line} className="text-sm text-zinc-700">
                {line}
              </p>
            ))
          ) : (
            <p className="text-sm text-zinc-500">No address was needed for this order.</p>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Summary</h3>
          <OrderTotals order={order} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`/order/${order.id}`} className="link-underline text-xs font-medium text-accent hover:text-accent-strong">
          Track this order
        </Link>
        {order.storeSlug ? (
          <Link href={`/store/${order.storeSlug}`} className="link-underline text-xs font-medium text-accent hover:text-accent-strong">
            Visit {order.storeName ?? 'store'}
          </Link>
        ) : null}
      </div>
    </motion.article>
  );
}
