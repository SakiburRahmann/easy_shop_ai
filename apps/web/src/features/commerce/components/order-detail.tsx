'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Download, ExternalLink, RotateCcw, ShoppingBag, Star, XCircle } from 'lucide-react';
import { canCancelOrder, canRequestReturn, orderListProgress, type OrderDTO } from '@easyshop/shared';
import { useCart } from '@/lib/cart-context';
import { cancelOrder, errorMessage, getOrderDetail, requestOrderReturn, submitStoreReview } from '../api';
import { safeHref } from '../cart-actions';
import { formatAddressLines, type Address } from '../checkout-rules';
import { formatDate, formatDateTime, formatMoney, pluralize } from '../format';
import { useRealtime, useResource } from '../hooks';
import { ORDER_STATUS_META, returnStatusMeta, type TimelineEntry } from '../order-status';
import { summarizeRebuyOutcome, toRebuyServiceSlot } from '../rebuy-helpers';
import { validateStoreReviewDraft } from '../store-review-helpers';
import { OrderStatusBadge, OrderTimeline, OrderTotals, ServiceSlotLine } from './order-parts';
import { ProductThumb } from './cart-parts';
import { Badge, Button, ErrorState, Input, LoadingBlock, Textarea } from './primitives';

export function storeHref(order: OrderDTO): string | null {
  return order.storeSlug ? `/store/${order.storeSlug}` : null;
}

/**
 * Amazon mini order tracker for the list card: dots + labels through the
 * fulfilment steps. Current dot carries the brand accent (3.6:1 on white — the
 * 3:1 UI bar), labels stay zinc so text keeps its 4.5:1 AA bar; no per-step
 * dates because the list endpoint carries no event trail (the detail page has
 * the real one). Rendered only for on-timeline statuses — caller decides.
 */
function OrderProgressStepper({ timeline }: { timeline: TimelineEntry[] }) {
  return (
    <ol className="mt-3 flex items-start" aria-label="Order progress">
      {timeline.map((entry, index) => {
        const dotCls =
          entry.state === 'done' ? 'bg-zinc-950' : entry.state === 'current' ? 'bg-accent' : 'bg-zinc-300';
        const labelCls =
          entry.state === 'current'
            ? 'font-semibold text-zinc-950'
            : entry.state === 'done'
              ? 'text-zinc-700'
              : 'text-zinc-500';
        return (
          <li
            key={entry.key}
            className="flex min-w-0 items-start"
            aria-current={entry.state === 'current' ? 'step' : undefined}
          >
            <div className="flex flex-col items-center gap-1.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotCls}`} aria-hidden="true" />
              <span className={`text-center text-[11px] leading-tight ${labelCls}`}>{entry.label}</span>
            </div>
            {index < timeline.length - 1 ? (
              <span
                className="mx-1.5 mt-1 h-0.5 min-w-2 flex-1 rounded-full bg-zinc-200"
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function OrderCard({ order, onOpen }: { order: OrderDTO; onOpen: (orderId: string) => void }) {
  const href = storeHref(order);
  const meta = ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.pending;
  const progress = orderListProgress(order);
  return (
    <article className="rounded-lg border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500">
            {formatDate(order.createdAt)} · {order.orderNumber}
          </p>
          {href ? (
            <Link href={href} className="mt-0.5 block font-display text-lg text-zinc-950 hover:underline">
              {order.storeName ?? order.storeId}
            </Link>
          ) : (
            <h3 className="mt-0.5 font-display text-lg text-zinc-950">{order.storeName ?? 'Store'}</h3>
          )}
        </div>
        <div className="text-right">
          <OrderStatusBadge status={order.status} />
          <p className="mt-1.5 text-sm font-semibold text-zinc-950 tabular-nums">{formatMoney(order.totalCents, order.storeCurrency)}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <div className="flex -space-x-2">
          {order.items.slice(0, 4).map((item) => (
            <ProductThumb key={item.id} images={item.imageUrl ? [item.imageUrl] : []} title={item.title} className="h-10 w-10 ring-2 ring-white" />
          ))}
        </div>
        <p className="min-w-0 flex-1 truncate text-sm text-zinc-600">
          {order.items.map((item) => item.title).join(', ')} · {pluralize(order.items.reduce((sum, item) => sum + item.quantity, 0), 'item')}
        </p>
        <Button variant="secondary" size="sm" onClick={() => onOpen(order.id)}>
          View order
        </Button>
      </div>
      {progress.length > 0 ? (
        <OrderProgressStepper timeline={progress} />
      ) : (
        <p className="mt-3 text-xs text-zinc-500">{meta.description}</p>
      )}
    </article>
  );
}

export function OrderDetailView({ orderId }: { orderId: string }) {
  const { addItem } = useCart();
  const { data: detail, loading, error, reload, setData } = useResource(() => getOrderDetail(orderId), [orderId]);
  const order = detail?.order ?? null;
  const returns = detail?.returns ?? [];
  const [action, setAction] = useState<'cancel' | 'return' | null>(null);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [buyingAgain, setBuyingAgain] = useState(false);
  const [rebuyBanner, setRebuyBanner] = useState<{ tone: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [storeRating, setStoreRating] = useState(5);
  const [storeReviewTitle, setStoreReviewTitle] = useState('');
  const [storeReviewBody, setStoreReviewBody] = useState('');
  const [storeReviewBusy, setStoreReviewBusy] = useState(false);
  const [storeReviewSent, setStoreReviewSent] = useState(false);
  const [storeReviewError, setStoreReviewError] = useState<string | null>(null);

  // Sellers update order status from their dashboard; the customer's view follows live.
  useRealtime(order ? { table: 'orders', event: 'UPDATE', filter: `id=eq.${order.id}` } : null, () => void reload());

  if (loading && !order) return <LoadingBlock label="Loading order" rows={3} />;
  if (error && !order) return <ErrorState message={error} onRetry={() => void reload()} />;
  if (!order) return null;

  const href = storeHref(order);
  const hasPhysicalItems = order.items.some((item) => item.fulfillmentType === 'physical');
  const cancellable = canCancelOrder(order.status);
  // A rejected request may be replaced by a new one; an open one may not.
  const hasOpenReturn = returns.some((entry) => entry.status === 'requested' || entry.status === 'approved');
  const returnable = canRequestReturn(order.status, { hasPhysicalItems, paymentStatus: order.paymentStatus }) || (order.status === 'refund_requested' && !hasOpenReturn && order.paymentStatus !== 'refunded');
  const address = formatAddressLines(order.shippingAddress as unknown as Address | null);

  async function runAction(work: () => Promise<OrderDTO>) {
    setWorking(true);
    setActionError(null);
    try {
      const updated = await work();
      setData((current) => (current ? { ...current, order: updated } : current));
      setAction(null);
      setReason('');
      void reload();
    } catch (err) {
      setActionError(errorMessage(err, 'The request could not be completed.'));
    } finally {
      setWorking(false);
    }
  }

  async function handleStoreReview(event: React.FormEvent) {
    event.preventDefault();
    if (!order || storeReviewBusy) return;
    const validation = validateStoreReviewDraft({
      rating: storeRating,
      title: storeReviewTitle,
      body: storeReviewBody,
    });
    if (!validation.ok) {
      setStoreReviewError(validation.error);
      return;
    }
    setStoreReviewBusy(true);
    setStoreReviewError(null);
    try {
      await submitStoreReview(order.storeId, {
        rating: validation.rating,
        title: validation.title,
        body: validation.body,
      });
      setStoreReviewSent(true);
    } catch (err) {
      setStoreReviewError(errorMessage(err, 'Could not publish your store review.'));
    } finally {
      setStoreReviewBusy(false);
    }
  }

  async function buyAgain() {
    if (buyingAgain) return;
    setBuyingAgain(true);
    setRebuyBanner(null);
    let addedCount = 0;
    let skippedCount = 0;
    try {
      for (const item of order?.items ?? []) {
        try {
          await addItem({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            serviceSlot: toRebuyServiceSlot(item.serviceSlot),
          });
          addedCount += 1;
        } catch {
          skippedCount += 1;
        }
      }
      setRebuyBanner(summarizeRebuyOutcome(addedCount, skippedCount));
    } finally {
      setBuyingAgain(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-500">
            Order {order.orderNumber} · placed {formatDateTime(order.createdAt)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={order.status} />
            <span className="text-xs text-zinc-500">
              {order.paymentMethod === 'simulated_card' ? 'Card (simulated)' : 'Cash on delivery'} ·{' '}
              {order.paymentStatus === 'paid' ? 'paid' : order.paymentStatus === 'refunded' ? 'refunded' : 'payment pending'}
            </span>
          </div>
          <p className="mt-2 text-sm text-zinc-600">{ORDER_STATUS_META[order.status]?.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {href ? (
            <Link
              href={href}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-900 hover:border-zinc-500"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Visit {order.storeName ?? 'store'}
            </Link>
          ) : null}
          <Button variant="secondary" size="sm" loading={buyingAgain} onClick={() => void buyAgain()}>
            <ShoppingBag className="h-3.5 w-3.5" /> Buy again
          </Button>
          {cancellable ? (
            <Button variant="danger" size="sm" onClick={() => setAction(action === 'cancel' ? null : 'cancel')}>
              <XCircle className="h-3.5 w-3.5" /> Cancel order
            </Button>
          ) : null}
          {returnable ? (
            <Button variant="secondary" size="sm" onClick={() => setAction(action === 'return' ? null : 'return')}>
              <RotateCcw className="h-3.5 w-3.5" /> {returns.length > 0 ? 'Request again' : 'Return or refund'}
            </Button>
          ) : null}
        </div>
      </div>

      {rebuyBanner ? (
        <div
          role="status"
          className={
            rebuyBanner.tone === 'success'
              ? 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900'
              : rebuyBanner.tone === 'warning'
                ? 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900'
                : 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900'
          }
        >
          <span>{rebuyBanner.message}</span>
          <Link href="/cart" className="font-semibold underline">
            View cart
          </Link>
        </div>
      ) : null}

      {action ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          {action === 'cancel' ? (
            <>
              <h3 className="font-display text-lg text-zinc-950">Cancel this order?</h3>
              <p className="mt-1 text-sm text-zinc-600">
                The store has not shipped this order yet. Cancelling stops preparation and returns the reserved items to the store.
                {order.paymentStatus === 'paid' ? ' Because it was paid by card, the payment is refunded immediately.' : ''}
              </p>
              <div className="mt-4 flex gap-2">
                <Button variant="danger" loading={working} onClick={() => void runAction(() => cancelOrder(order.id))}>
                  Yes, cancel order
                </Button>
                <Button variant="secondary" onClick={() => setAction(null)}>
                  Keep order
                </Button>
              </div>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (reason.trim().length < 5) {
                  setActionError('Tell the store briefly why you want a return or refund (at least 5 characters).');
                  return;
                }
                void runAction(() => requestOrderReturn(order.id, reason.trim()));
              }}
              className="space-y-3"
            >
              <h3 className="font-display text-lg text-zinc-950">Request a return or refund</h3>
              <p className="text-sm text-zinc-600">The store reviews your request and replies from its dashboard.</p>
              <Textarea value={reason} maxLength={1000} placeholder="What went wrong?" onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2">
                <Button type="submit" loading={working}>
                  Send request
                </Button>
                <Button type="button" variant="secondary" onClick={() => setAction(null)}>
                  Back
                </Button>
              </div>
            </form>
          )}
          {actionError ? (
            <p className="mt-3 text-sm text-red-700" role="alert">
              {actionError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="mb-4 font-display text-lg text-zinc-950">Items</h2>
            <ul className="divide-y divide-zinc-100">
              {order.items.map((item) => {
                const downloadUrl = item.digitalDownloadUrl ? safeHref(item.digitalDownloadUrl) : null;
                return (
                  <li key={item.id} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                    <ProductThumb images={item.imageUrl ? [item.imageUrl] : []} title={item.title} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link href={`/product/${encodeURIComponent(item.productId)}`} className="font-medium text-zinc-950 hover:underline">
                            {item.title}
                          </Link>
                          {item.variantTitle ? <p className="text-xs text-zinc-500">{item.variantTitle}</p> : null}
                          <ServiceSlotLine slot={item.serviceSlot} />
                        </div>
                        <p className="shrink-0 text-sm font-semibold text-zinc-950 tabular-nums">{formatMoney(item.lineTotalCents, order.storeCurrency)}</p>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                        <span>
                          {formatMoney(item.unitPriceCents, order.storeCurrency)} × {item.quantity}
                        </span>
                        {item.fulfillmentType === 'digital' ? (
                          downloadUrl ? (
                            <a
                              href={downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-white hover:bg-ink-strong"
                            >
                              <Download className="h-3.5 w-3.5" /> Download
                            </a>
                          ) : (
                            <span>Download link appears once payment is confirmed.</span>
                          )
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="mb-4 font-display text-lg text-zinc-950">Progress</h2>
            <OrderTimeline order={order} history={detail?.statusHistory} />
            {order.trackingNumber ? (
              <p className="mt-4 text-sm text-zinc-700">
                Tracking number: <span className="font-medium text-zinc-950">{order.trackingNumber}</span>
              </p>
            ) : null}
          </section>
          {order.status === 'delivered' ? (
            <section className="rounded-lg border border-zinc-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg text-zinc-950">Rate {order.storeName ?? 'this store'}</h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Share feedback on communication, packaging, and fulfillment with other shoppers.
                  </p>
                </div>
                {storeReviewSent ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                    <Check className="h-3.5 w-3.5" aria-hidden /> Review saved
                  </span>
                ) : null}
              </div>
              {storeReviewSent ? (
                <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
                  <p>Thank you — your {storeRating}-star review for {order.storeName ?? 'this store'} is live.</p>
                  <button
                    type="button"
                    onClick={() => setStoreReviewSent(false)}
                    className="text-xs font-medium text-emerald-900 underline underline-offset-4 hover:opacity-80"
                  >
                    Update review
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleStoreReview(e)} className="mt-4 space-y-3">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-zinc-700">Rating</span>
                    <div className="flex items-center gap-1.5" role="group" aria-label="Store rating">
                      {[1, 2, 3, 4, 5].map((value) => {
                        const active = value <= storeRating;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setStoreRating(value)}
                            aria-label={`Rate ${value} ${value === 1 ? 'star' : 'stars'}`}
                            aria-pressed={storeRating === value}
                            className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition ${
                              storeRating === value
                                ? 'border-ink bg-ink text-white'
                                : active
                                  ? 'border-amber-300 bg-amber-50 text-zinc-900'
                                  : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400'
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                storeRating === value
                                  ? 'fill-amber-400 text-amber-400'
                                  : active
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-zinc-500'
                              }`}
                              aria-hidden
                            />
                            <span>{value}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <Input
                    value={storeReviewTitle}
                    maxLength={100}
                    placeholder="Headline (optional)"
                    aria-label="Store review headline"
                    onChange={(e) => setStoreReviewTitle(e.target.value)}
                  />
                  <Textarea
                    value={storeReviewBody}
                    maxLength={1000}
                    rows={3}
                    placeholder="How was shipping speed, item condition, or seller communication?"
                    aria-label="Store review details"
                    onChange={(e) => setStoreReviewBody(e.target.value)}
                  />
                  {storeReviewError ? (
                    <p className="text-xs text-red-700" role="alert">
                      {storeReviewError}
                    </p>
                  ) : null}
                  <Button type="submit" size="sm" loading={storeReviewBusy}>
                    Publish store review
                  </Button>
                </form>
              )}
            </section>
          ) : null}
          {returns.length > 0 ? (
            <section className="rounded-lg border border-zinc-200 bg-white p-5">
              <h2 className="mb-4 font-display text-lg text-zinc-950">Returns and refunds</h2>
              <ul className="space-y-4">
                {returns.map((entry) => {
                  const meta = returnStatusMeta(entry.status);
                  return (
                    <li key={entry.id} className="rounded-xl bg-zinc-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <span className="text-sm font-semibold text-zinc-950 tabular-nums">{formatMoney(entry.refundCents, order.storeCurrency)}</span>
                      </div>
                      <p className="mt-2 text-sm text-zinc-700">{entry.reason}</p>
                      {meta.description ? <p className="mt-1 text-xs text-zinc-500">{meta.description}</p> : null}
                      {entry.sellerNote ? (
                        <p className="mt-2 border-t border-zinc-200 pt-2 text-xs text-zinc-600">
                          <span className="font-medium text-zinc-800">Reply from the store:</span> {entry.sellerNote}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-zinc-500">Requested {formatDateTime(entry.createdAt)}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-6">
          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="mb-4 font-display text-lg text-zinc-950">Summary</h2>
            <OrderTotals order={order} />
            {order.notes ? <p className="mt-4 border-t border-zinc-100 pt-3 text-xs text-zinc-600">Note: {order.notes}</p> : null}
          </section>
          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="mb-3 font-display text-lg text-zinc-950">{hasPhysicalItems ? 'Shipping to' : 'Customer'}</h2>
            {address.length > 0 ? (
              address.map((line) => (
                <p key={line} className="text-sm text-zinc-700">
                  {line}
                </p>
              ))
            ) : (
              <p className="text-sm text-zinc-500">No address was needed for this order.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
