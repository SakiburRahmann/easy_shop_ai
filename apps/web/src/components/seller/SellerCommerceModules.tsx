'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  History,
  Pencil,
  Plus,
  Power,
  Printer,
  RotateCcw,
  Search,
  Send,
  Tag,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import {
  BUSINESS_TAXONOMY,
  type FulfillmentType,
  type OrderDTO,
  type ProductDTO,
  SELLER_LEAD_STATUSES,
  type SellerLeadStatus,
  type StoreDTO,
} from '@easyshop/shared';
import { slugifyText } from '@/lib/editor-history';
import {
  buildStoreSettingsPatch,
  countStoreSettingsChanges,
  STORE_SETTINGS_LIMITS,
  storeSettingsDraftFromStore,
  validateStoreSettingsDraft,
  type StoreSettingsDraft,
  type StoreSettingsErrors,
} from '@/lib/seller-studio-helpers';
import { clampShippingProfile, formatTaxBpsPercent } from '@/lib/seller-studio-helpers';
import {
  emptySizeGuideDraft,
  parseSizeGuideDraft,
  serializeSizeGuideForSnapshot,
  sizeGuideDraftFromGuide,
  type SizeGuideDraft,
} from '@/lib/size-guide-helpers';
import {
  filterOrders,
  filterProducts,
  findLowStockEditTarget,
  getOrderStatusBadgeTone,
  LOW_STOCK_THRESHOLD,
  lowStockBadgeTone,
  type OrderStatusFilter,
} from '@/lib/seller-dashboard-helpers';
import {
  centsToDollarInput,
  parseDollarsToCents,
  parseServiceSlotsDraft,
  parseVariantsDraft,
  parseWholesaleTiersDraft,
  upcomingDateIso,
  type ProductVariantDraft,
  type ServiceSlotDraft,
  type WholesaleTierDraft,
} from '@/lib/seller-catalog-helpers';
import {
  formatAbandonedAge,
  isQuoteRespondLocked,
  summarizeAbandonedItems,
} from '@/lib/seller-recovery-view';
import {
  formatMoneyCents,
  sellerApi,
  uploadMediaAsset,
  type AbandonedCartDTO,
  type CollectionDTO,
  type DiscountDTO,
  type LeadSubmissionDTO,
  type LoadMoreHandle,
  type LowStockResponse,
  type QuoteRequestDTO,
  type ReturnRequestDTO,
  type ShippingProfileDTO,
  type StoreCustomerDTO,
} from '@/lib/studio-api';
import { ProductDataExchange } from '@/components/seller/ProductDataExchange';
import { ProductsTable } from '@/components/seller/ProductsTable';
import { LoadMoreButton } from '@/components/seller/LoadMoreButton';
import { getOrderDetail } from '@/features/commerce/api';
import { formatDateTime } from '@/features/commerce/format';
import { buildTrackedTimeline, type OrderStatusEvent } from '@/features/commerce/order-status';
import {
  productFormIsDirty,
  snapshotProductForm,
  type ProductFormSnapshot,
} from '@/lib/unsaved-guard';
import { buildPackingSlipModel, openPackingSlipPrintWindow } from '@/lib/packing-slip';
// ============================================================================
// 1. ORDERS, RETURNS, QUOTES & ABANDONED CARTS MODULE
// ============================================================================
export function OrdersModule({
  store,
  orders,
  returns,
  quotes,
  abandonedCarts,
  demoMode,
  onOrdersChange,
  onReturnsChange,
  onQuotesChange,
  ordersLoadMore,
  quotesLoadMore,
  abandonedLoadMore,
}: {
  store: StoreDTO;
  orders: OrderDTO[];
  returns: ReturnRequestDTO[];
  quotes: QuoteRequestDTO[];
  abandonedCarts: AbandonedCartDTO[];
  demoMode: boolean;
  onOrdersChange: (next: OrderDTO[]) => void;
  onReturnsChange: (next: ReturnRequestDTO[]) => void;
  onQuotesChange: (next: QuoteRequestDTO[]) => void;
  ordersLoadMore?: LoadMoreHandle;
  quotesLoadMore?: LoadMoreHandle;
  abandonedLoadMore?: LoadMoreHandle;
}) {
  const [subtab, setSubtab] = useState<'orders' | 'returns' | 'quotes' | 'abandoned'>('orders');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('all');
  const [trackingInputs, setTrackingInputs] = useState<Record<string, string>>({});
  const filteredOrders = filterOrders(orders, { query: orderQuery, status: orderStatusFilter });
  const [quoteRates, setQuoteRates] = useState<Record<string, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Session-local record of nudges actually sent this session. The API
  // records nothing reliable about past nudges (no nudged_at column), so
  // this stays honest local state instead of a fabricated DTO timestamp.
  const [nudgedIds, setNudgedIds] = useState<Record<string, boolean>>({});

  // Lazily-fetched status trail for the expanded order card. The seller writes
  // the statuses, so they see exactly what the customer sees: the real
  // transition times and notes from the same GET /orders/:id trail (owner-
  // authorized), fetched on expand — never a per-row waterfall.
  const [trailState, setTrailState] = useState<{
    orderId: string;
    events: OrderStatusEvent[] | null;
    demo: boolean;
    loading: boolean;
    error: boolean;
  } | null>(null);
  const trailRequestId = useRef(0);

  const loadTrail = (orderId: string) => {
    const requestId = ++trailRequestId.current;
    setTrailState((prev) => ({
      orderId,
      events: prev?.orderId === orderId ? prev.events : null,
      demo: false,
      loading: true,
      error: false,
    }));
    getOrderDetail(orderId)
      .then((detail) => {
        if (trailRequestId.current !== requestId) return;
        setTrailState({ orderId, events: detail.statusHistory, demo: false, loading: false, error: false });
      })
      .catch(() => {
        if (trailRequestId.current !== requestId) return;
        setTrailState({ orderId, events: null, demo: false, loading: false, error: true });
      });
  };

  const toggleTrail = (order: OrderDTO) => {
    if (trailState?.orderId === order.id) {
      setTrailState(null);
      return;
    }
    if (demoMode) {
      // Demo orders have no server trail — render the static tracker from the
      // current status instead of calling the API.
      setTrailState({ orderId: order.id, events: null, demo: true, loading: false, error: false });
      return;
    }
    loadTrail(order.id);
  };

  const handlePrintSlip = (order: OrderDTO) => {
    const opened = openPackingSlipPrintWindow(buildPackingSlipModel(order, store.name));
    if (!opened) {
      setActionError('The browser blocked the print window. Allow pop-ups for this site to print packing slips.');
    }
  };

  const handleOrderStatus = async (orderId: string, nextStatus: OrderDTO['status']) => {
    const tracking = trackingInputs[orderId]?.trim();
    setBusyId(orderId);
    setActionError(null);
    try {
      if (demoMode) {
        onOrdersChange(
          orders.map((o) =>
            o.id === orderId
              ? { ...o, status: nextStatus, trackingNumber: tracking || o.trackingNumber }
              : o
          )
        );
      } else {
        const updated = await sellerApi.updateOrderStatus(store.id, orderId, {
          status: nextStatus,
          trackingNumber: tracking || undefined,
        });
        onOrdersChange(orders.map((o) => (o.id === orderId ? updated : o)));
        // The open trail is now stale — refetch so the seller sees the
        // transition they just wrote.
        if (trailState?.orderId === orderId) loadTrail(orderId);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReturn = async (
    returnId: string,
    status: 'approved' | 'rejected' | 'refunded'
  ) => {
    setBusyId(returnId);
    setActionError(null);
    try {
      if (demoMode) {
        onReturnsChange(returns.map((r) => (r.id === returnId ? { ...r, status } : r)));
      } else {
        const updated = await sellerApi.resolveReturn(store.id, returnId, { status });
        onReturnsChange(returns.map((r) => (r.id === returnId ? updated : r)));
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to resolve return request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondQuote = async (quoteId: string, status: 'quoted' | 'declined') => {
    const unitCents = Math.round((Number(quoteRates[quoteId] || 0) || 0) * 100);
    setBusyId(quoteId);
    setActionError(null);
    try {
      if (demoMode) {
        onQuotesChange(
          quotes.map((q) =>
            q.id === quoteId
              ? {
                  ...q,
                  status,
                  quotedUnitCents: unitCents || q.quotedUnitCents,
                  sellerResponse: quoteNotes[quoteId] ?? q.sellerResponse,
                }
              : q
          )
        );
      } else {
        const updated = await sellerApi.respondQuote(store.id, quoteId, {
          status,
          quotedUnitCents: status === 'quoted' && unitCents > 0 ? unitCents : undefined,
          sellerResponse: quoteNotes[quoteId] || undefined,
        });
        onQuotesChange(quotes.map((q) => (q.id === quoteId ? updated : q)));
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to send quote response.');
    } finally {
      setBusyId(null);
    }
  };

  const handleNudge = async (cartId: string) => {
    setBusyId(cartId);
    setActionError(null);
    try {
      if (!demoMode) {
        await sellerApi.nudgeAbandonedCart(store.id, cartId);
      }
      setNudgedIds((prev) => ({ ...prev, [cartId]: true }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to send recovery nudge.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900">Orders & Fulfillment</h2>
          <p className="text-xs text-zinc-500">
            Manage shipments, return approvals, custom B2B quotes, and abandoned cart nudges.
          </p>
        </div>
        <div className="flex rounded-xl border border-zinc-200 bg-white p-1 text-xs font-medium">
          {(
            [
              ['orders', `Orders (${orders.length})`],
              ['returns', `Returns (${returns.length})`],
              ['quotes', `B2B Quotes (${quotes.length})`],
              ['abandoned', `Abandoned (${abandonedCarts.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubtab(id)}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                subtab === id ? 'bg-ink text-white' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="text-rose-600 hover:text-rose-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {subtab === 'orders' ? (
        <div className="space-y-3.5">
          {orders.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
                <input
                  type="search"
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  placeholder="Search order #, item, tracking #…"
                  aria-label="Search orders"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-accent focus:bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['active', 'In Flight'],
                    ['pending', 'Pending'],
                    ['processing', 'Processing'],
                    ['shipped', 'Shipped'],
                    ['delivered', 'Delivered'],
                  ] as const
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      orderStatusFilter === st
                        ? 'bg-zinc-900 text-white'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {orders.length === 0 ? (
            <EmptyBox text="No orders for this store yet." />
          ) : filteredOrders.length === 0 ? (
            <EmptyBox text="No orders match your current search or status filter." />
          ) : (
            filteredOrders.map((order) => {
              const badge = getOrderStatusBadgeTone(order.status);
              const trailOpen = trailState?.orderId === order.id;
              const trailEntries = trailOpen
                ? buildTrackedTimeline(
                    order.status,
                    order.createdAt,
                    trailState && !trailState.demo ? trailState.events : null,
                    order.items.some((item) => item.fulfillmentType === 'physical')
                  )
                : [];
              return (
              <div
                key={order.id}
                className="card-lift rounded-xl border border-zinc-200 bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold text-zinc-900">
                        {order.orderNumber}
                      </span>
                      <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                        {badge.label}
                      </span>
                      <span className="text-xs text-zinc-500 uppercase">
                        {order.paymentMethod} • {order.paymentStatus}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      {new Date(order.createdAt).toLocaleString()} • {order.items.length} line item(s)
                      {order.trackingNumber ? ` • Tracking: ${order.trackingNumber}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-semibold tabular-nums">
                      {formatMoneyCents(order.totalCents, store.currency)}
                    </div>
                    {order.discountCode ? (
                      <div className="text-[11px] text-emerald-700">Code: {order.discountCode}</div>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3 text-xs space-y-1">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex justify-between">
                      <span>
                        {item.quantity}× {item.title}{' '}
                        {item.variantTitle ? `(${item.variantTitle})` : ''}
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatMoneyCents(item.lineTotalCents, store.currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    value={trackingInputs[order.id] ?? order.trackingNumber ?? ''}
                    onChange={(e) =>
                      setTrackingInputs((prev) => ({ ...prev, [order.id]: e.target.value }))
                    }
                    placeholder="Tracking # (e.g. UPS-1Z...)"
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs outline-none"
                  />
                  {(['processing', 'shipped', 'delivered', 'cancelled'] as const).map((st) => {
                    const isTerminalOrder =
                      order.status === 'cancelled' || order.status === 'refunded';
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={busyId === order.id || order.status === st || isTerminalOrder}
                        onClick={() => void handleOrderStatus(order.id, st)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                          order.status === st
                            ? 'border-ink bg-ink text-white'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                        }`}
                      >
                        Mark {st}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => toggleTrail(order)}
                    aria-expanded={trailOpen}
                    aria-controls={`order-trail-${order.id}`}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                      trailOpen
                        ? 'border-ink bg-ink text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" aria-hidden />
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintSlip(order)}
                    title="Print the packing slip for this order"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden />
                    Packing slip
                  </button>
                </div>

                {trailState && trailState.orderId === order.id ? (
                  <div
                    id={`order-trail-${order.id}`}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-4"
                  >
                    {trailState.loading ? (
                      <p className="text-xs text-zinc-500" role="status">
                        Loading status trail…
                      </p>
                    ) : trailState.error ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs text-red-600">Could not load the status trail.</p>
                        <button
                          type="button"
                          onClick={() => loadTrail(order.id)}
                          className="text-xs font-medium text-zinc-900 underline underline-offset-2 cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : trailEntries.length === 0 ? (
                      <p className="text-xs text-zinc-500">No status trail recorded for this order.</p>
                    ) : (
                      <>
                        {trailState.demo ? (
                          <p className="mb-3 text-[11px] text-zinc-500">
                            Demo order — trail estimated from the current status.
                          </p>
                        ) : null}
                        <ol className="space-y-0">
                          {trailEntries.map((entry, index) => {
                            const isLast = index === trailEntries.length - 1;
                            const dotState =
                              entry.state === 'done'
                                ? 'bg-ink text-white'
                                : entry.state === 'current'
                                  ? 'bg-white text-zinc-900 ring-2 ring-ink'
                                  : 'bg-white text-zinc-500 ring-1 ring-zinc-300';
                            return (
                              <li
                                key={`${entry.key}-${index}`}
                                className="relative flex gap-3 pb-4 last:pb-0"
                              >
                                {!isLast ? (
                                  <span className="absolute left-2.5 top-6 h-full w-px bg-zinc-200" aria-hidden />
                                ) : null}
                                <span
                                  className={`relative z-10 mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${dotState}`}
                                >
                                  {index + 1}
                                </span>
                                <div className="min-w-0">
                                  <p
                                    className={`text-xs font-medium ${
                                      entry.state === 'todo' ? 'text-zinc-500' : 'text-zinc-900'
                                    }`}
                                  >
                                    {entry.label}
                                  </p>
                                  {entry.at ? (
                                    <p className="text-[11px] text-zinc-500">{formatDateTime(entry.at)}</p>
                                  ) : entry.state === 'current' ? (
                                    <p className="text-[11px] text-zinc-500">Current status</p>
                                  ) : null}
                                  {entry.note ? (
                                    <p className="mt-0.5 text-[11px] text-zinc-600">{entry.note}</p>
                                  ) : null}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
              );
            })
          )}
          {ordersLoadMore ? <LoadMoreButton handle={ordersLoadMore} label="orders" /> : null}
        </div>
      ) : null}

      {subtab === 'returns' ? (
        <div className="space-y-3">
          {returns.length === 0 ? (
            <EmptyBox text="No return or refund requests." />
          ) : (
            returns.map((ret) => (
              <div key={ret.id} className="rounded-lg border border-zinc-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span>Order {ret.orderNumber ?? ret.orderId.slice(0, 8)}</span>
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs capitalize">
                      {ret.status}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600">{ret.reason}</p>
                  <p className="text-xs font-medium tabular-nums text-zinc-800">
                    Refund requested: {formatMoneyCents(ret.refundCents, store.currency)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {(() => {
                    const isFinalReturn =
                      ret.status === 'refunded' || ret.status === 'rejected';
                    return (
                      <>
                        <button
                          type="button"
                          disabled={
                            busyId === ret.id || isFinalReturn || ret.status === 'approved'
                          }
                          onClick={() => void handleResolveReturn(ret.id, 'approved')}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ret.id || isFinalReturn}
                          onClick={() => void handleResolveReturn(ret.id, 'refunded')}
                          className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white hover:bg-ink-strong disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Issue Refund
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ret.id || isFinalReturn}
                          onClick={() => void handleResolveReturn(ret.id, 'rejected')}
                          className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {subtab === 'quotes' ? (
        <div className="space-y-3">
          {quotes.length === 0 ? (
            <EmptyBox text="No custom B2B quote requests yet." />
          ) : (
            quotes.map((q) => {
              const askedAge = formatAbandonedAge(q.createdAt);
              const locked = isQuoteRespondLocked(q.status);
              const hasSentQuote = (q.quotedUnitCents ?? 0) > 0 || Boolean(q.sellerResponse);
              return (
              <div key={q.id} className="rounded-lg border border-zinc-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">
                      {q.customerName} — {q.quantity} units ({q.productTitle ?? 'Catalog Item'})
                    </div>
                    <div className="text-xs text-zinc-500">
                      {q.customerEmail} • Target:{' '}
                      {q.targetPriceCents ? formatMoneyCents(q.targetPriceCents, store.currency) : 'Open'}
                      {askedAge ? <> • Asked {askedAge}</> : null}
                    </div>
                  </div>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium capitalize">
                    {q.status}
                  </span>
                </div>
                {q.notes ? <p className="text-xs text-zinc-700">{q.notes}</p> : null}
                {hasSentQuote ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs space-y-1">
                    {(q.quotedUnitCents ?? 0) > 0 ? (
                      <div className="font-semibold text-zinc-800">
                        Sent quote: {formatMoneyCents(q.quotedUnitCents ?? 0, store.currency)}/unit
                      </div>
                    ) : null}
                    {q.sellerResponse ? <div className="text-zinc-600">{q.sellerResponse}</div> : null}
                  </div>
                ) : null}
                {locked ? (
                  <p className="text-xs text-zinc-500">
                    {q.status === 'converted'
                      ? 'Converted — the buyer placed the order at your quoted price. Respond controls are closed.'
                      : 'Accepted — quote locked so the recorded price and response stay exactly as sent.'}
                  </p>
                ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Quoted unit $ (e.g. 175.00)"
                    value={quoteRates[q.id] ?? ''}
                    onChange={(e) => setQuoteRates((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    className="w-44 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs"
                  />
                  <input
                    placeholder="Seller response message..."
                    value={quoteNotes[q.id] ?? ''}
                    onChange={(e) => setQuoteNotes((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    className="flex-1 min-w-[200px] rounded-lg border border-zinc-200 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === q.id}
                    onClick={() => void handleRespondQuote(q.id, 'quoted')}
                    className="rounded-lg bg-ink px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Send Quote
                  </button>
                  <button
                    type="button"
                    disabled={busyId === q.id}
                    onClick={() => void handleRespondQuote(q.id, 'declined')}
                    className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
                )}
              </div>
              );
            })
          )}
          {quotesLoadMore ? <LoadMoreButton handle={quotesLoadMore} label="B2B quotes" /> : null}
        </div>
      ) : null}

      {subtab === 'abandoned' ? (
        <div className="space-y-3">
          {abandonedCarts.length === 0 ? (
            <EmptyBox text="No abandoned carts needing recovery." />
          ) : (
            abandonedCarts.map((ac) => {
              const age = formatAbandonedAge(ac.updatedAt);
              const itemsLine = summarizeAbandonedItems(ac.items);
              const nudged = Boolean(nudgedIds[ac.id]);
              return (
              <div key={ac.id} className="rounded-lg border border-zinc-200 bg-white p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold">
                    {ac.customerName || ac.customerEmail || 'Guest Shopper'}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {ac.itemCount} items • Value{' '}
                    <span className="font-semibold tabular-nums text-zinc-800">
                      {formatMoneyCents(ac.subtotalCents, store.currency)}
                    </span>
                  </div>
                  {itemsLine ? <div className="text-xs text-zinc-500">{itemsLine}</div> : null}
                  {age ? <div className="text-xs text-zinc-400">Abandoned {age}</div> : null}
                </div>
                {ac.isGuest ? (
                  <span className="max-w-[200px] text-right text-xs text-zinc-500">
                    Guest cart — no account to notify. Recovery needs a sign-in.
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === ac.id || nudged}
                    onClick={() => void handleNudge(ac.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{nudged ? 'Nudge Sent' : 'Send Recovery Nudge'}</span>
                  </button>
                )}
              </div>
              );
            })
          )}
          {abandonedLoadMore ? <LoadMoreButton handle={abandonedLoadMore} label="abandoned carts" /> : null}
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 2. PRODUCTS & COLLECTIONS MODULE
// ============================================================================
export function ProductsModule({
  store,
  products,
  collections,
  demoMode,
  onProductsChange,
  onCollectionsChange,
  productsLoadMore,
  onProductFormDirtyChange,
}: {
  store: StoreDTO;
  products: ProductDTO[];
  collections: CollectionDTO[];
  demoMode: boolean;
  onProductsChange: (next: ProductDTO[]) => void;
  onCollectionsChange: (next: CollectionDTO[]) => void;
  productsLoadMore?: LoadMoreHandle;
  onProductFormDirtyChange?: (dirty: boolean) => void;
}) {
  const [subtab, setSubtab] = useState<'products' | 'collections'>('products');
  const [productQuery, setProductQuery] = useState('');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'all' | 'physical' | 'digital' | 'service'>('all');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'active' | 'draft'>('all');
  const [showForm, setShowForm] = useState(false);
  // S3-A low-stock restock queue: server-computed over the WHOLE store (not
  // just loaded pages), so the badge count is honest. Toggle chip in the
  // products toolbar; the queue pins above the grid.
  const [lowStockOpen, setLowStockOpen] = useState(false);
  const [lowStockData, setLowStockData] = useState<LowStockResponse | null>(null);
  const [lowStockBusy, setLowStockBusy] = useState(false);
  const [lowStockError, setLowStockError] = useState<string | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<null | 'activate' | 'archive' | 'draft'>(null);
  const filteredProducts = filterProducts(products, {
    query: productQuery,
    fulfillment: fulfillmentFilter,
    status: productStatusFilter,
  });
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('physical');
  const [priceDollars, setPriceDollars] = useState('49.00');
  const [compareAtDollars, setCompareAtDollars] = useState('');
  const [stockQty, setStockQty] = useState('25');
  const [status, setStatus] = useState<'active' | 'draft' | 'archived'>('active');
  const [imageUrl, setImageUrl] = useState('');
  const [digitalUrl, setDigitalUrl] = useState('');
  const [serviceMins, setServiceMins] = useState('60');
  const [serviceSlotsDraft, setServiceSlotsDraft] = useState<ServiceSlotDraft[]>(() => [
    { date: upcomingDateIso(3), startTime: '10:00', endTime: '11:00', available: true },
  ]);
  const [wholesaleDraft, setWholesaleDraft] = useState<WholesaleTierDraft[]>([]);
  const [variantsDraft, setVariantsDraft] = useState<ProductVariantDraft[]>([]);
  // Size guide draft (migration 2018): null = the seller has not enabled one
  // for this product. Editing state lives as a structured draft so the
  // unsaved-changes guard sees every keystroke.
  const [sizeGuideDraft, setSizeGuideDraft] = useState<SizeGuideDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Unsaved-changes protection (audit S2-C): the baseline is the snapshot the
  // form had when it was opened (create defaults or the loaded product). The
  // live form is compared against it on every render; see lib/unsaved-guard.
  const productFormBaselineRef = useRef<ProductFormSnapshot | null>(null);

  const [colTitle, setColTitle] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editColTitle, setEditColTitle] = useState('');
  const [editColDesc, setEditColDesc] = useState('');
  const [editColPublished, setEditColPublished] = useState(true);
  const [editColProductIds, setEditColProductIds] = useState<string[]>([]);
  const [savingCol, setSavingCol] = useState(false);

  const resetProductForm = () => {
    setEditingProductId(null);
    setTitle('');
    setSubtitle('');
    setDescription('');
    setFulfillmentType('physical');
    setPriceDollars('49.00');
    setCompareAtDollars('');
    setStockQty('25');
    setStatus('active');
    setImageUrl('');
    setDigitalUrl('');
    setServiceMins('60');
    setServiceSlotsDraft([
      { date: upcomingDateIso(3), startTime: '10:00', endTime: '11:00', available: true },
    ]);
    setWholesaleDraft([]);
    setVariantsDraft([]);
    setSizeGuideDraft(null);
    setError(null);
    productFormBaselineRef.current = snapshotProductForm({
      editingProductId: null,
      title: '',
      subtitle: '',
      description: '',
      fulfillmentType: 'physical',
      priceDollars: '49.00',
      compareAtDollars: '',
      stockQty: '25',
      status: 'active',
      imageUrl: '',
      digitalUrl: '',
      serviceMins: '60',
      sizeGuide: null,
      serviceSlots: [
        { date: upcomingDateIso(3), startTime: '10:00', endTime: '11:00', available: true },
      ],
      wholesaleTiers: [],
      variants: [],
    });
  };

  const openCreateForm = () => {
    if (showForm && !editingProductId) {
      setShowForm(false);
      return;
    }
    resetProductForm();
    setShowForm(true);
  };

  const openEditForm = (prod: ProductDTO) => {
    setError(null);
    setEditingProductId(prod.id);
    setTitle(prod.title);
    setSubtitle(prod.subtitle ?? '');
    setDescription(prod.description ?? '');
    setFulfillmentType(prod.fulfillmentType);
    setPriceDollars(centsToDollarInput(prod.priceCents) || '0.00');
    setCompareAtDollars(centsToDollarInput(prod.compareAtPriceCents));
    setStockQty(String(prod.stockQty ?? 0));
    setStatus(prod.status === 'draft' || prod.status === 'archived' ? prod.status : 'active');
    setImageUrl(prod.images[0] ?? '');
    setDigitalUrl(prod.digitalFileUrl ?? '');
    setServiceMins(String(prod.serviceDurationMins ?? 60));
    setServiceSlotsDraft(
      (prod.serviceSlots ?? []).length > 0
        ? prod.serviceSlots.map((s) => ({
            date: s.date ?? '',
            startTime: s.startTime,
            endTime: s.endTime,
            available: s.available !== false,
          }))
        : [{ date: upcomingDateIso(3), startTime: '10:00', endTime: '11:00', available: true }]
    );
    setWholesaleDraft(
      (prod.wholesaleTiers ?? []).map((t) => ({
        minQty: String(t.minQty),
        unitPriceDollars: centsToDollarInput(t.unitPriceCents),
      }))
    );
    setVariantsDraft(
      (prod.variants ?? []).map((v) => ({
        id: v.id,
        title: v.title,
        sku: v.sku ?? '',
        priceDollars: centsToDollarInput(v.priceCents),
        stockQty: String(v.stockQty),
        isDefault: Boolean(v.isDefault),
      }))
    );
    const sizeGuideDraftNext = prod.sizeGuide ? sizeGuideDraftFromGuide(prod.sizeGuide) : null;
    setSizeGuideDraft(sizeGuideDraftNext);
    productFormBaselineRef.current = snapshotProductForm({
      editingProductId: prod.id,
      title: prod.title,
      subtitle: prod.subtitle ?? '',
      description: prod.description ?? '',
      fulfillmentType: prod.fulfillmentType,
      priceDollars: centsToDollarInput(prod.priceCents) || '0.00',
      compareAtDollars: centsToDollarInput(prod.compareAtPriceCents),
      stockQty: String(prod.stockQty ?? 0),
      status: prod.status === 'draft' || prod.status === 'archived' ? prod.status : 'active',
      imageUrl: prod.images[0] ?? '',
      digitalUrl: prod.digitalFileUrl ?? '',
      serviceMins: String(prod.serviceDurationMins ?? 60),
      sizeGuide: serializeSizeGuideForSnapshot(sizeGuideDraftNext),
      serviceSlots:
        (prod.serviceSlots ?? []).length > 0
          ? prod.serviceSlots.map((s) => ({
              date: s.date ?? '',
              startTime: s.startTime,
              endTime: s.endTime,
              available: s.available !== false,
            }))
          : [{ date: upcomingDateIso(3), startTime: '10:00', endTime: '11:00', available: true }],
      wholesaleTiers: (prod.wholesaleTiers ?? []).map((t) => ({
        minQty: String(t.minQty),
        unitPriceDollars: centsToDollarInput(t.unitPriceCents),
      })),
      variants: (prod.variants ?? []).map((v) => ({
        id: v.id,
        title: v.title,
        sku: v.sku ?? '',
        priceDollars: centsToDollarInput(v.priceCents),
        stockQty: String(v.stockQty),
        isDefault: Boolean(v.isDefault),
      })),
    });
    setShowForm(true);
  };

  // S3-A: fetch the server-computed restock queue. The endpoint caps at 50
  // rows and returns the honest whole-store count in `meta`; empty means
  // healthy, never a placeholder list.
  const fetchLowStock = async () => {
    setLowStockBusy(true);
    setLowStockError(null);
    try {
      const data = await sellerApi.lowStockProducts(store.id, LOW_STOCK_THRESHOLD, 50);
      setLowStockData(data);
    } catch (err) {
      setLowStockError(err instanceof Error ? err.message : 'Could not load the low-stock list.');
      setLowStockData(null);
    } finally {
      setLowStockBusy(false);
    }
  };

  const toggleLowStock = () => {
    const next = !lowStockOpen;
    setLowStockOpen(next);
    if (next && !lowStockData) void fetchLowStock();
  };

  const currentProductFormSnapshot = useMemo(
    () =>
      snapshotProductForm({
        editingProductId,
        title,
        subtitle,
        description,
        fulfillmentType,
        priceDollars,
        compareAtDollars,
        stockQty,
        status,
        imageUrl,
        digitalUrl,
        serviceMins,
        sizeGuide: serializeSizeGuideForSnapshot(sizeGuideDraft),
        serviceSlots: serviceSlotsDraft,
        wholesaleTiers: wholesaleDraft,
        variants: variantsDraft,
      }),
    [
      editingProductId,
      title,
      subtitle,
      description,
      fulfillmentType,
      priceDollars,
      compareAtDollars,
      stockQty,
      status,
      imageUrl,
      digitalUrl,
      serviceMins,
      sizeGuideDraft,
      serviceSlotsDraft,
      wholesaleDraft,
      variantsDraft,
    ],
  );

  // Dirty = the form is open AND its content drifted from the opening
  // baseline. The ref read here is safe: any setStates that change the form
  // also re-render before this value is consumed.
  const productFormDirty =
    showForm &&
    productFormBaselineRef.current !== null &&
    productFormIsDirty(currentProductFormSnapshot, productFormBaselineRef.current);

  // Browser-level guard (audit S2-C, charter §7.5 "refresh mid-flow"): the
  // native "Leave site?" dialog covers tab close, reload and external nav.
  useEffect(() => {
    if (!productFormDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [productFormDirty]);

  // Propagate dirty state up so the shell can guard in-app navigation
  // (sidebar tab switches and the store switcher — audit S2-E).
  useEffect(() => {
    onProductFormDirtyChange?.(productFormDirty);
    return () => onProductFormDirtyChange?.(false);
  }, [productFormDirty, onProductFormDirtyChange]);

  const handleUploadImage = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      if (demoMode) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') setImageUrl(reader.result);
        };
        reader.readAsDataURL(file);
        return;
      }
      const url = await uploadMediaAsset('product-media', store.id, file);
      setImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload product image.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const priceCents = parseDollarsToCents(priceDollars);
    if (priceCents == null) {
      setError('Enter a valid non-negative product price.');
      return;
    }
    const compareAtPriceCents = compareAtDollars.trim() ? parseDollarsToCents(compareAtDollars) : null;
    if (compareAtDollars.trim() && compareAtPriceCents == null) {
      setError('Compare-at price must be a valid amount.');
      return;
    }

    const parsedWholesale = parseWholesaleTiersDraft(wholesaleDraft);
    if (parsedWholesale.error) {
      setError(parsedWholesale.error);
      return;
    }
    const parsedVariants = parseVariantsDraft(variantsDraft, priceCents);
    if (parsedVariants.error) {
      setError(parsedVariants.error);
      return;
    }
    const parsedSlots =
      fulfillmentType === 'service' ? parseServiceSlotsDraft(serviceSlotsDraft) : { slots: [] };
    if (parsedSlots.error) {
      setError(parsedSlots.error);
      return;
    }
    // Size guide (migration 2018): null draft = seller chose not to attach one
    // (an update then explicitly clears the stored chart).
    const parsedSize = parseSizeGuideDraft(sizeGuideDraft);
    if ('error' in parsedSize) {
      setError(parsedSize.error);
      return;
    }

    const cat = BUSINESS_TAXONOMY.find((c) => c.id === store.categoryId) ?? BUSINESS_TAXONOMY[0]!;
    const subId = store.subcategoryId || cat.subcategories[0]!.id;
    const existing = editingProductId ? products.find((p) => p.id === editingProductId) : null;
    const cleanedImages = imageUrl.trim()
      ? [imageUrl.trim(), ...(existing?.images.slice(1) ?? [])]
      : [];

    setSaving(true);
    try {
      if (editingProductId && existing) {
        const patchPayload = {
          title: title.trim(),
          subtitle: subtitle.trim(),
          description: description.trim(),
          fulfillmentType,
          priceCents,
          compareAtPriceCents,
          stockQty: Math.max(0, Math.round(Number(stockQty) || 0)),
          trackInventory: fulfillmentType === 'physical',
          digitalFileUrl: fulfillmentType === 'digital' && digitalUrl.trim() ? digitalUrl.trim() : undefined,
          serviceDurationMins: fulfillmentType === 'service' ? Math.max(15, Number(serviceMins) || 60) : undefined,
          serviceSlots: parsedSlots.slots,
          wholesaleTiers: parsedWholesale.tiers,
          variants: parsedVariants.variants,
          images: cleanedImages,
          sizeGuide: parsedSize.guide,
          status,
        };
        if (demoMode) {
          const updated: ProductDTO = {
            ...existing,
            ...patchPayload,
            digitalFileUrl: patchPayload.digitalFileUrl ?? null,
            serviceDurationMins: patchPayload.serviceDurationMins ?? null,
            variants: parsedVariants.variants.map((v, i) => ({
              id: v.id ?? `demo-var-${Date.now()}-${i}`,
              productId: existing.id,
              title: v.title,
              sku: v.sku ?? null,
              priceCents: v.priceCents,
              stockQty: v.stockQty,
              options: v.options,
              imageUrl: null,
              isDefault: v.isDefault,
            })),
          };
          onProductsChange(products.map((p) => (p.id === existing.id ? updated : p)));
        } else {
          const updated = await sellerApi.updateProduct(store.id, existing.id, patchPayload);
          onProductsChange(products.map((p) => (p.id === existing.id ? updated : p)));
        }
      } else {
        const slug = `${slugifyText(title) || 'item'}-${Math.random().toString(36).slice(2, 5)}`;
        if (demoMode) {
          const createdId = `demo-prod-${Date.now()}`;
          const created: ProductDTO = {
            id: createdId,
            storeId: store.id,
            storeName: store.name,
            storeSlug: store.slug,
            slug,
            title: title.trim(),
            subtitle: subtitle.trim(),
            description: description.trim(),
            brand: store.name,
            fulfillmentType,
            categoryId: store.categoryId,
            subcategoryId: subId,
            priceCents,
            compareAtPriceCents,
            stockQty: Math.max(0, Math.round(Number(stockQty) || 0)),
            trackInventory: fulfillmentType === 'physical',
            digitalFileUrl: fulfillmentType === 'digital' ? digitalUrl.trim() || null : null,
            serviceDurationMins: fulfillmentType === 'service' ? Math.max(15, Number(serviceMins) || 60) : null,
            serviceSlots: parsedSlots.slots,
            wholesaleTiers: parsedWholesale.tiers,
            variants: parsedVariants.variants.map((v, i) => ({
              id: `demo-var-${Date.now()}-${i}`,
              productId: createdId,
              title: v.title,
              sku: v.sku ?? null,
              priceCents: v.priceCents,
              stockQty: v.stockQty,
              options: v.options,
              imageUrl: null,
              isDefault: v.isDefault,
            })),
            images: cleanedImages,
            specs: {},
            sizeGuide: parsedSize.guide,
            tags: [fulfillmentType],
            status,
            isFeatured: false,
            ratingAvg: 5,
            ratingCount: 0,
            salesCount: 0,
            createdAt: new Date().toISOString(),
          };
          onProductsChange([created, ...products]);
        } else {
          const created = await sellerApi.createProduct(store.id, {
            title: title.trim(),
            slug,
            subtitle: subtitle.trim(),
            description: description.trim(),
            brand: store.name,
            fulfillmentType,
            categoryId: store.categoryId,
            subcategoryId: subId,
            priceCents,
            ...(compareAtPriceCents != null ? { compareAtPriceCents } : {}),
            stockQty: Math.max(0, Math.round(Number(stockQty) || 0)),
            trackInventory: fulfillmentType === 'physical',
            digitalFileUrl: fulfillmentType === 'digital' && digitalUrl.trim() ? digitalUrl.trim() : undefined,
            serviceDurationMins: fulfillmentType === 'service' ? Math.max(15, Number(serviceMins) || 60) : undefined,
            serviceSlots: parsedSlots.slots,
            wholesaleTiers: parsedWholesale.tiers,
            variants: parsedVariants.variants,
            images: cleanedImages,
            ...(parsedSize.guide ? { sizeGuide: parsedSize.guide } : {}),
            status,
          });
          onProductsChange([created, ...products]);
        }
      }
      resetProductForm();
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    // Safe delete (G0-GLM3-P2): the trash button ARCHIVES, never destroys.
    if (!window.confirm('Archive this product? It will be removed from your storefront immediately and can be restored (or permanently deleted) later.')) {
      return;
    }
    setError(null);
    try {
      if (!demoMode) await sellerApi.deleteProduct(store.id, productId);
      onProductsChange(
        products.map((p) => (p.id === productId ? { ...p, status: 'archived' as const } : p)),
      );
      if (editingProductId === productId) {
        resetProductForm();
        setShowForm(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to archive product.');
    }
  };

  const handleRestoreProduct = async (productId: string) => {
    setError(null);
    try {
      if (!demoMode) await sellerApi.restoreProduct(store.id, productId);
      onProductsChange(
        products.map((p) => (p.id === productId ? { ...p, status: 'active' as const } : p)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore product.');
    }
  };

  const handlePurgeProduct = async (productId: string, title: string) => {
    // Second, deliberate step: only archived products reach this path, and it
    // asks twice — one click can never irreversibly destroy catalog data.
    if (
      !window.confirm(
        `Permanently delete "${title}"? This cannot be undone — variants, images and any cart lines referencing it are removed for good.`,
      )
    ) {
      return;
    }
    if (!window.confirm(`Last check: permanently erase "${title}"? Type nothing, just confirm. This is irreversible.`)) {
      return;
    }
    setError(null);
    try {
      if (!demoMode) await sellerApi.deleteProduct(store.id, productId, { purge: true });
      onProductsChange(products.filter((p) => p.id !== productId));
      if (editingProductId === productId) {
        resetProductForm();
        setShowForm(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to permanently delete product.');
    }
  };

  // --- Bulk selection & actions (audit S1-B) ---
  const visibleProductIds = filteredProducts.map((p) => p.id);
  const allVisibleSelected =
    visibleProductIds.length > 0 && visibleProductIds.every((id) => selectedProductIds.has(id));
  const someVisibleSelected = visibleProductIds.some((id) => selectedProductIds.has(id));

  const toggleProductSelected = (productId: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleProductIds.forEach((id) => next.delete(id));
      else visibleProductIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const handleBulkStatus = async (action: 'activate' | 'archive' | 'draft') => {
    if (selectedProductIds.size === 0) return;
    setError(null);
    setBulkBusy(action);
    const ids = [...selectedProductIds];
    try {
      let notFound = 0;
      if (!demoMode) {
        const report = await sellerApi.batchProductStatus(store.id, ids, action);
        notFound = report.notFound;
      }
      const targetStatus = action === 'activate' ? 'active' : action === 'archive' ? 'archived' : 'draft';
      const touched = new Set(ids);
      onProductsChange(
        products.map((p) => (touched.has(p.id) ? { ...p, status: targetStatus as ProductDTO['status'] } : p)),
      );
      setSelectedProductIds(new Set());
      if (notFound > 0) {
        setError(
          `${notFound} of ${ids.length} products could not be updated (not found in this store). The rest were updated.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update products.');
    } finally {
      setBulkBusy(null);
    }
  };

  // S3-B inline editing: one single-field partial patch per commit (price or
  // stock) through the same updateProduct endpoint the full form uses — the
  // schema is partial-safe so variants are never touched. Demo mode patches
  // local state only, mirroring handleSaveProduct. Returns success so the
  // table cell can keep the previous value and say so honestly on failure.
  const handleInlinePatch = async (
    productId: string,
    patch: { priceCents?: number; stockQty?: number },
  ): Promise<boolean> => {
    const exists = products.some((p) => p.id === productId);
    if (!exists) return false;
    if (demoMode) {
      onProductsChange(products.map((p) => (p.id === productId ? { ...p, ...patch } : p)));
      return true;
    }
    try {
      const updated = await sellerApi.updateProduct(store.id, productId, patch);
      onProductsChange(products.map((p) => (p.id === productId ? updated : p)));
      return true;
    } catch {
      return false;
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colTitle.trim()) return;
    setError(null);
    const slug = slugifyText(colTitle) || `col-${Date.now()}`;
    try {
      if (demoMode) {
        onCollectionsChange([
          ...collections,
          {
            id: `col-${Date.now()}`,
            storeId: store.id,
            slug,
            title: colTitle.trim(),
            description: colDesc.trim(),
            imageUrl: store.coverUrl,
            isPublished: true,
            productIds: [],
          },
        ]);
      } else {
        const created = await sellerApi.createCollection(store.id, {
          title: colTitle.trim(),
          slug,
          description: colDesc.trim(),
          imageUrl: store.coverUrl || undefined,
          isPublished: true,
          productIds: [],
        });
        onCollectionsChange([...collections, created]);
      }
      setColTitle('');
      setColDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create collection.');
    }
  };

  const openEditCollection = (c: CollectionDTO) => {
    setError(null);
    setEditingColId(c.id);
    setEditColTitle(c.title);
    setEditColDesc(c.description);
    setEditColPublished(c.isPublished !== false);
    setEditColProductIds(c.productIds ?? []);
  };

  const handleSaveCollection = async (e: React.FormEvent, collectionId: string) => {
    e.preventDefault();
    if (!editColTitle.trim()) return;
    setSavingCol(true);
    setError(null);
    try {
      if (demoMode) {
        onCollectionsChange(
          collections.map((c) =>
            c.id === collectionId
              ? {
                  ...c,
                  title: editColTitle.trim(),
                  description: editColDesc.trim(),
                  isPublished: editColPublished,
                  productIds: editColProductIds,
                }
              : c
          )
        );
      } else {
        const updated = await sellerApi.updateCollection(store.id, collectionId, {
          title: editColTitle.trim(),
          description: editColDesc.trim(),
          isPublished: editColPublished,
          productIds: editColProductIds,
        });
        onCollectionsChange(collections.map((c) => (c.id === collectionId ? updated : c)));
      }
      setEditingColId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update collection.');
    } finally {
      setSavingCol(false);
    }
  };

  const handleDeleteCollection = async (collectionId: string) => {
    setError(null);
    try {
      if (!demoMode) await sellerApi.deleteCollection(store.id, collectionId);
      onCollectionsChange(collections.filter((item) => item.id !== collectionId));
      if (editingColId === collectionId) setEditingColId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete collection.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900">Products & Collections</h2>
          <p className="text-xs text-zinc-500">
            Manage physical goods, digital downloads, bookable services, variants, wholesale tiers &amp; collections.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-zinc-200 bg-white p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSubtab('products')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                subtab === 'products' ? 'bg-ink text-white' : 'text-zinc-600'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setSubtab('collections')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                subtab === 'collections' ? 'bg-ink text-white' : 'text-zinc-600'
              }`}
            >
              Collections ({collections.length})
            </button>
          </div>
          {subtab === 'products' ? (
            <div className="flex flex-wrap items-center gap-2">
              <ProductDataExchange
                store={store}
                demoMode={demoMode}
                onImported={() => {
                  void (async () => {
                    try {
                      const fresh = await sellerApi.listProducts(store.id);
                      onProductsChange(fresh);
                    } catch {
                      // Refetch is best-effort; the import success message
                      // already tells the seller the rows are in.
                    }
                  })();
                }}
              />
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Product</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {error && !showForm ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="text-rose-600 hover:text-rose-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {subtab === 'products' && showForm ? (
        <form
          onSubmit={handleSaveProduct}
          className="grid gap-4 rounded-lg border border-zinc-200 bg-white p-5 sm:grid-cols-2"
        >
          <div className="sm:col-span-2 flex items-center justify-between border-b border-zinc-100 pb-2">
            <h3 className="text-sm font-semibold text-zinc-900">
              {editingProductId ? 'Edit Product' : 'Add New Product'}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetProductForm();
                setShowForm(false);
              }}
              className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer"
            >
              Close
            </button>
          </div>

          <label className="space-y-1 text-xs font-medium">
            <span>Product Title *</span>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Merino Studio Knit"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-medium">
              <span>Fulfillment Type</span>
              <select
                value={fulfillmentType}
                onChange={(e) => setFulfillmentType(e.target.value as FulfillmentType)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="physical">Physical Shipped Item</option>
                <option value="digital">Digital Download Unlock</option>
                <option value="service">Bookable Service Slot</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Listing Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'draft' | 'archived')}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="active">Active (Live)</option>
                <option value="draft">Draft (Hidden)</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-medium">
              <span>Price ({store.currency}) *</span>
              <input
                required
                type="number"
                step="0.01"
                min={0}
                value={priceDollars}
                onChange={(e) => setPriceDollars(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Compare-At ({store.currency})</span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={compareAtDollars}
                onChange={(e) => setCompareAtDollars(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm tabular-nums"
              />
            </label>
          </div>

          <label className="space-y-1 text-xs font-medium">
            <span>Stock Quantity</span>
            <input
              type="number"
              min={0}
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>

          {fulfillmentType === 'digital' ? (
            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              <span>Digital File Download URL</span>
              <input
                value={digitalUrl}
                onChange={(e) => setDigitalUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </label>
          ) : null}

          {fulfillmentType === 'service' ? (
            <div className="sm:col-span-2 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-zinc-800">Bookable Service Schedule</div>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <span>Duration (mins)</span>
                  <input
                    type="number"
                    min={15}
                    value={serviceMins}
                    onChange={(e) => setServiceMins(e.target.value)}
                    className="w-20 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs tabular-nums"
                  />
                </label>
              </div>
              <div className="space-y-2">
                {serviceSlotsDraft.map((slot, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="date"
                      value={slot.date}
                      onChange={(e) =>
                        setServiceSlotsDraft((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, date: e.target.value } : s))
                        )
                      }
                      className="col-span-4 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <input
                      type="time"
                      value={slot.startTime}
                      onChange={(e) =>
                        setServiceSlotsDraft((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, startTime: e.target.value } : s))
                        )
                      }
                      className="col-span-3 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <input
                      type="time"
                      value={slot.endTime}
                      onChange={(e) =>
                        setServiceSlotsDraft((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, endTime: e.target.value } : s))
                        )
                      }
                      className="col-span-3 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setServiceSlotsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-2 inline-flex justify-center rounded-lg border border-zinc-200 bg-white py-1.5 text-zinc-500 hover:text-rose-600 cursor-pointer"
                      aria-label="Remove slot"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setServiceSlotsDraft((prev) => [
                      ...prev,
                      { date: upcomingDateIso(7), startTime: '14:00', endTime: '15:00', available: true },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add Time Slot
                </button>
              </div>
            </div>
          ) : null}

          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span>Subtitle / Key Spec</span>
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Short selling highlight"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-1 text-xs font-medium sm:col-span-2">
            <span>Product Image URL or Upload</span>
            <div className="flex gap-2">
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-2 text-xs font-medium hover:bg-zinc-50">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadImage(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span>Description</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-zinc-800">Wholesale &amp; Bulk Tiers (Optional)</div>
                <div className="text-[11px] text-zinc-500">
                  Buyers automatically unlock lower unit pricing when ordering at or above each quantity.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setWholesaleDraft((prev) => [...prev, { minQty: '10', unitPriceDollars: '' }])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add Tier
              </button>
            </div>
            {wholesaleDraft.map((tier, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  type="number"
                  min={2}
                  placeholder="Min Qty (e.g. 10)"
                  value={tier.minQty}
                  onChange={(e) =>
                    setWholesaleDraft((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, minQty: e.target.value } : row))
                    )
                  }
                  className="col-span-5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  placeholder={`Unit Price (${store.currency})`}
                  value={tier.unitPriceDollars}
                  onChange={(e) =>
                    setWholesaleDraft((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, unitPriceDollars: e.target.value } : row
                      )
                    )
                  }
                  className="col-span-5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setWholesaleDraft((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-2 inline-flex justify-center rounded-lg border border-zinc-200 bg-white py-1.5 text-zinc-500 hover:text-rose-600 cursor-pointer"
                  aria-label="Remove tier"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-zinc-800">Variants (Sizes, Colors, Editions)</div>
                <div className="text-[11px] text-zinc-500">
                  Leave empty for single-SKU products or add options with individual prices &amp; stock.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setVariantsDraft((prev) => [
                    ...prev,
                    {
                      title: '',
                      sku: '',
                      priceDollars,
                      stockQty: stockQty || '10',
                      isDefault: prev.length === 0,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add Variant
              </button>
            </div>
            {variantsDraft.map((variant, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  placeholder="Option name (e.g. Black / L)"
                  value={variant.title}
                  onChange={(e) =>
                    setVariantsDraft((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                    )
                  }
                  className="col-span-4 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  placeholder="SKU"
                  value={variant.sku}
                  onChange={(e) =>
                    setVariantsDraft((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, sku: e.target.value } : row))
                    )
                  }
                  className="col-span-2 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Price"
                  value={variant.priceDollars}
                  onChange={(e) =>
                    setVariantsDraft((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, priceDollars: e.target.value } : row
                      )
                    )
                  }
                  className="col-span-2 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Stock"
                  value={variant.stockQty}
                  onChange={(e) =>
                    setVariantsDraft((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, stockQty: e.target.value } : row))
                    )
                  }
                  className="col-span-2 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setVariantsDraft((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-2 inline-flex justify-center rounded-lg border border-zinc-200 bg-white py-1.5 text-zinc-500 hover:text-rose-600 cursor-pointer"
                  aria-label="Remove variant"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-zinc-800">Size Guide (Optional)</div>
                <div className="text-[11px] text-zinc-500">
                  Measurement chart shown on the product page, right where buyers pick a size.
                </div>
              </div>
              {sizeGuideDraft ? (
                <button
                  type="button"
                  onClick={() => setSizeGuideDraft(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" /> Remove
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSizeGuideDraft(emptySizeGuideDraft())}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add Size Guide
                </button>
              )}
            </div>
            {sizeGuideDraft ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-600">
                    Unit
                    <input
                      value={sizeGuideDraft.unit}
                      maxLength={8}
                      onChange={(e) =>
                        setSizeGuideDraft((prev) => (prev ? { ...prev, unit: e.target.value } : prev))
                      }
                      className="w-16 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs"
                      aria-label="Measurement unit"
                    />
                  </label>
                  <input
                    value={sizeGuideDraft.note}
                    maxLength={280}
                    placeholder="Optional note, e.g. Measurements are garment-flat, taken by hand"
                    onChange={(e) =>
                      setSizeGuideDraft((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                    }
                    className="min-w-[200px] flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                    aria-label="Size guide note"
                  />
                </div>

                {(() => {
                  const gridCols = `110px repeat(${Math.max(sizeGuideDraft.columns.length, 1)}, minmax(0, 1fr)) 32px`;
                  return (
                    <>
                      <div className="grid gap-2" style={{ gridTemplateColumns: gridCols }}>
                        <div className="self-center text-[11px] font-medium text-zinc-500">Size label</div>
                        {sizeGuideDraft.columns.map((col, cIdx) => (
                          <div key={cIdx} className="flex items-center gap-1">
                            <input
                              value={col}
                              maxLength={16}
                              placeholder={`Column ${cIdx + 1}`}
                              onChange={(e) =>
                                setSizeGuideDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        columns: prev.columns.map((c, i) => (i === cIdx ? e.target.value : c)),
                                      }
                                    : prev
                                )
                              }
                              className="w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs font-medium"
                              aria-label={`Column ${cIdx + 1} name`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSizeGuideDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        columns: prev.columns.filter((_, i) => i !== cIdx),
                                        rows: prev.rows.map((r) => ({
                                          ...r,
                                          cells: r.cells.filter((_, i) => i !== cIdx),
                                        })),
                                      }
                                    : prev
                                )
                              }
                              className="shrink-0 cursor-pointer text-zinc-400 hover:text-rose-600"
                              aria-label={`Remove column ${cIdx + 1}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        <span />
                      </div>

                      {sizeGuideDraft.rows.map((row, rIdx) => (
                        <div key={rIdx} className="grid gap-2" style={{ gridTemplateColumns: gridCols }}>
                          <div className="flex items-center gap-1">
                            <input
                              value={row.label}
                              maxLength={24}
                              placeholder="S / M / L"
                              onChange={(e) =>
                                setSizeGuideDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        rows: prev.rows.map((r, i) =>
                                          i === rIdx ? { ...r, label: e.target.value } : r
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className="w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs font-medium"
                              aria-label={`Row ${rIdx + 1} size label`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSizeGuideDraft((prev) =>
                                  prev ? { ...prev, rows: prev.rows.filter((_, i) => i !== rIdx) } : prev
                                )
                              }
                              className="shrink-0 cursor-pointer text-zinc-400 hover:text-rose-600"
                              aria-label={`Remove row ${rIdx + 1}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {row.cells.map((cell, cIdx) => (
                            <input
                              key={cIdx}
                              value={cell}
                              maxLength={16}
                              onChange={(e) =>
                                setSizeGuideDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        rows: prev.rows.map((r, i) =>
                                          i === rIdx
                                            ? {
                                                ...r,
                                                cells: r.cells.map((c, j) => (j === cIdx ? e.target.value : c)),
                                              }
                                            : r
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className="w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                              aria-label={`${
                                sizeGuideDraft.columns[cIdx] || `Column ${cIdx + 1}`
                              } for size ${row.label || `row ${rIdx + 1}`}`}
                            />
                          ))}
                          <span />
                        </div>
                      ))}
                    </>
                  );
                })()}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={sizeGuideDraft.columns.length >= 8}
                    onClick={() =>
                      setSizeGuideDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              columns: [...prev.columns, ''],
                              rows: prev.rows.map((r) => ({ ...r, cells: [...r.cells, ''] })),
                            }
                          : prev
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" /> Add Column
                  </button>
                  <button
                    type="button"
                    disabled={sizeGuideDraft.rows.length >= 14}
                    onClick={() =>
                      setSizeGuideDraft((prev) =>
                        prev
                          ? { ...prev, rows: [...prev.rows, { label: '', cells: prev.columns.map(() => '') }] }
                          : prev
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" /> Add Size Row
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="text-xs text-rose-600 sm:col-span-2">
              {error}
            </p>
          ) : null}

          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetProductForm();
                setShowForm(false);
              }}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-ink px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : editingProductId ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      ) : null}

      {subtab === 'products' ? (
        <div className="space-y-3.5">
          {products.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
                <input
                  type="search"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Search products by title, tag, or slug…"
                  aria-label="Search products"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-accent focus:bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5 text-[11px] font-medium">
                  {(['all', 'physical', 'digital', 'service'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFulfillmentFilter(f)}
                      className={`rounded-md px-2 py-1 capitalize transition cursor-pointer ${
                        fulfillmentFilter === f ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Filter products by status"
                  value={productStatusFilter}
                  onChange={(e) => setProductStatusFilter(e.target.value as 'all' | 'active' | 'draft')}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="draft">Draft / Archived</option>
                </select>
                {demoMode ? (
                  <span
                    title="Live in your real store — demo mode has no inventory to check."
                    aria-disabled="true"
                    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-400"
                  >
                    Low stock
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={toggleLowStock}
                    aria-pressed={lowStockOpen}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      lowStockOpen
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-amber-300 hover:text-amber-900'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${lowStockOpen ? 'bg-amber-500' : 'bg-zinc-300'}`}
                    />
                    Low stock
                    {lowStockData && lowStockData.meta.count > 0 ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 tabular-nums">
                        {lowStockData.meta.count}
                      </span>
                    ) : null}
                  </button>
                )}
              </div>
            </div>
          ) : null}
          {lowStockOpen && subtab === 'products' ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs" data-testid="low-stock-queue">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-amber-900">
                  Restock queue — tracked-inventory products at or below {LOW_STOCK_THRESHOLD} units, emptiest first
                </p>
                <button
                  type="button"
                  onClick={() => void fetchLowStock()}
                  disabled={lowStockBusy}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                >
                  {lowStockBusy ? 'Checking…' : 'Refresh'}
                </button>
              </div>
              {lowStockError ? (
                <p className="mt-2 text-rose-700">{lowStockError}</p>
              ) : lowStockBusy && !lowStockData ? (
                <p className="mt-2 text-amber-800">Checking your catalog…</p>
              ) : lowStockData && lowStockData.products.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {lowStockData.products.map((row) => {
                    const editTarget = findLowStockEditTarget(row.id, products);
                    const tone = lowStockBadgeTone(row.stockQty);
                    return (
                      <li
                        key={row.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {row.image ? (
                            <img
                              src={row.image}
                              alt={row.title}
                              referrerPolicy="no-referrer"
                              className="h-9 w-9 shrink-0 rounded-lg object-cover border border-zinc-200"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 text-[10px] font-semibold text-zinc-500">
                              {row.title.slice(0, 2).toUpperCase() || 'PR'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-zinc-900">{row.title}</p>
                            <p className="truncate text-[11px] text-zinc-500">
                              {row.sku ? `SKU ${row.sku}` : 'No SKU'} · {formatMoneyCents(row.priceCents, store.currency)}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${tone.className}`}>
                            {tone.label}
                          </span>
                          {editTarget ? (
                            <button
                              type="button"
                              onClick={() => openEditForm(editTarget)}
                              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                            >
                              Restock
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : lowStockData ? (
                <p className="mt-2 text-emerald-800">
                  No low-stock products at threshold ≤ {lowStockData.meta.threshold} — catalog is healthy.
                </p>
              ) : null}
            </div>
          ) : null}
          {subtab === 'products' && filteredProducts.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-medium text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = !allVisibleSelected && someVisibleSelected;
                  }}
                  onChange={toggleSelectAllVisible}
                  aria-label="Select all filtered products"
                  className="h-3.5 w-3.5 cursor-pointer accent-zinc-900"
                />
                Select all
              </label>
              {selectedProductIds.size > 0 ? (
                <>
                  <span className="font-semibold text-zinc-900" data-testid="bulk-selection-count">
                    {selectedProductIds.size} selected
                  </span>
                  <button
                    type="button"
                    disabled={bulkBusy !== null}
                    onClick={() => void handleBulkStatus('activate')}
                    className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                  >
                    {bulkBusy === 'activate' ? 'Activating…' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy !== null}
                    onClick={() => void handleBulkStatus('archive')}
                    className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50 cursor-pointer"
                  >
                    {bulkBusy === 'archive' ? 'Archiving…' : 'Archive'}
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy !== null}
                    onClick={() => void handleBulkStatus('draft')}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 cursor-pointer"
                  >
                    {bulkBusy === 'draft' ? 'Saving…' : 'Set Draft'}
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy !== null}
                    onClick={() => setSelectedProductIds(new Set())}
                    className="rounded-lg px-2 py-1 font-medium text-zinc-500 hover:text-zinc-900 disabled:opacity-50 cursor-pointer"
                  >
                    Clear
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          <div className="grid gap-3">
          {products.length === 0 ? (
            <EmptyBox text="No products in this store yet. Click Add Product to publish your first listing." />
          ) : filteredProducts.length === 0 ? (
            <EmptyBox text="No products match your search or filters." />
          ) : (
            <>
            {/* S3-B: dense sortable table with inline price/stock editing on
                md+ screens; the card list stays for phones below it. */}
            <ProductsTable
              store={store}
              products={filteredProducts}
              selectedProductIds={selectedProductIds}
              onToggleSelected={toggleProductSelected}
              allVisibleSelected={allVisibleSelected}
              someVisibleSelected={someVisibleSelected}
              onToggleSelectAll={toggleSelectAllVisible}
              onPatchProduct={handleInlinePatch}
              onEditProduct={openEditForm}
              onArchiveProduct={(prod) => void handleDeleteProduct(prod.id)}
              onRestoreProduct={(prod) => void handleRestoreProduct(prod.id)}
              onPurgeProduct={(prod) => void handlePurgeProduct(prod.id, prod.title)}
            />
            <div className="grid gap-3 md:hidden">
            {filteredProducts.map((prod) => (
              <div
                key={prod.id}
                className="card-lift flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedProductIds.has(prod.id)}
                    onChange={() => toggleProductSelected(prod.id)}
                    aria-label={`Select ${prod.title}`}
                    className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-zinc-900"
                  />
                  {prod.images[0] || store.coverUrl ? (
                    <img
                      src={prod.images[0] || store.coverUrl || ''}
                      alt={prod.title}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl object-cover border border-zinc-200 shrink-0"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-[11px] font-semibold text-zinc-500 shrink-0">
                      {prod.title.slice(0, 2).toUpperCase() || 'PR'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-sm text-zinc-900">
                        {prod.title}
                      </span>
                      <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium uppercase text-zinc-600">
                        {prod.fulfillmentType}
                      </span>
                      {prod.status !== 'active' ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium uppercase text-amber-800">
                          {prod.status}
                        </span>
                      ) : null}
                      {(prod.wholesaleTiers ?? []).length > 0 ? (
                        <span className="rounded bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                          {prod.wholesaleTiers.length} Wholesale Tiers
                        </span>
                      ) : null}
                      {(prod.variants ?? []).length > 0 ? (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          {prod.variants!.length} Variants
                        </span>
                      ) : null}
                      {prod.fulfillmentType === 'physical' && prod.trackInventory && prod.stockQty <= 0 ? (
                        <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Out of stock
                        </span>
                      ) : prod.fulfillmentType === 'physical' && prod.trackInventory && prod.stockQty <= LOW_STOCK_THRESHOLD ? (
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Low stock ({prod.stockQty})
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-zinc-500">{prod.subtitle}</p>
                    <div className="mt-1 flex items-center gap-3 text-xs text-zinc-600 tabular-nums">
                      <span className="font-semibold text-zinc-900">
                        {formatMoneyCents(prod.priceCents, store.currency)}
                      </span>
                      <span>Stock: {prod.stockQty}</span>
                      <span>Sales: {prod.salesCount}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditForm(prod)}
                    className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                    title="Edit product"
                    aria-label={`Edit ${prod.title}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteProduct(prod.id)}
                    className="rounded-lg p-2 text-zinc-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    title={prod.status === 'archived' ? 'Product is archived' : 'Archive product (restore anytime)'}
                    aria-label={`Archive ${prod.title}`}
                    disabled={prod.status === 'archived'}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  {prod.status === 'archived' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRestoreProduct(prod.id)}
                        className="rounded-lg p-2 text-zinc-500 hover:bg-emerald-50 hover:text-emerald-600 cursor-pointer"
                        title="Restore to active"
                        aria-label={`Restore ${prod.title}`}
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePurgeProduct(prod.id, prod.title)}
                        className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        title="Permanently delete (irreversible)"
                        aria-label={`Permanently delete ${prod.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            ))
            }
            </div>
            </>
          )}
          {productsLoadMore ? <LoadMoreButton handle={productsLoadMore} label="products" /> : null}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateCollection}
            className="flex flex-wrap gap-2 rounded-lg border border-zinc-200 bg-white p-4"
          >
            <input
              required
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              placeholder="Collection title (e.g. Winter Capsule)"
              className="flex-1 min-w-[180px] rounded-lg border border-zinc-300 px-3 py-2 text-xs"
            />
            <input
              value={colDesc}
              onChange={(e) => setColDesc(e.target.value)}
              placeholder="Short collection description"
              className="flex-1 min-w-[220px] rounded-lg border border-zinc-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Create Collection
            </button>
          </form>

          {collections.length === 0 ? (
            <EmptyBox text="No collections yet. Create a collection to organize your storefront catalog." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {collections.map((c) => {
                const isEditing = editingColId === c.id;
                const assignedCount = (c.productIds ?? []).length;
                return (
                  <div
                    key={c.id}
                    className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3"
                  >
                    {isEditing ? (
                      <form onSubmit={(e) => void handleSaveCollection(e, c.id)} className="space-y-3">
                        <input
                          required
                          value={editColTitle}
                          onChange={(e) => setEditColTitle(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium"
                        />
                        <input
                          value={editColDesc}
                          onChange={(e) => setEditColDesc(e.target.value)}
                          placeholder="Description"
                          className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs"
                        />
                        <label className="flex items-center gap-2 text-xs font-medium">
                          <input
                            type="checkbox"
                            checked={editColPublished}
                            onChange={(e) => setEditColPublished(e.target.checked)}
                          />
                          <span>Published on Storefront</span>
                        </label>
                        <div className="space-y-1.5 rounded-xl border border-zinc-100 bg-zinc-50 p-2.5 max-h-40 overflow-y-auto">
                          <div className="text-[11px] font-semibold text-zinc-600">
                            Assign Products ({editColProductIds.length})
                          </div>
                          {products.length === 0 ? (
                            <p className="text-[11px] text-zinc-500">Add products first to assign them.</p>
                          ) : (
                            products.map((prod) => {
                              const checked = editColProductIds.includes(prod.id);
                              return (
                                <label key={prod.id} className="flex items-center gap-2 text-xs text-zinc-700">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setEditColProductIds((prev) =>
                                        e.target.checked
                                          ? [...prev, prod.id]
                                          : prev.filter((id) => id !== prod.id)
                                      )
                                    }
                                  />
                                  <span className="truncate">{prod.title}</span>
                                </label>
                              );
                            })
                          )}
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingColId(null)}
                            className="rounded-lg border border-zinc-200 px-3 py-1 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingCol}
                            className="rounded-lg bg-ink px-3 py-1 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                          >
                            {savingCol ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-zinc-900">{c.title}</span>
                            <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600">
                              {assignedCount} {assignedCount === 1 ? 'product' : 'products'}
                            </span>
                            {c.isPublished === false ? (
                              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                Hidden
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-zinc-500 mt-0.5">{c.description}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditCollection(c)}
                            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                            aria-label={`Edit collection ${c.title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCollection(c.id)}
                            className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            aria-label={`Delete collection ${c.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. CUSTOMERS & LEADS CRM MODULE
// ============================================================================
export function CustomersLeadsModule({
  store,
  customers,
  leads,
  demoMode,
  onLeadsChange,
  leadsLoadMore,
  customersLoadMore,
}: {
  store: StoreDTO;
  customers: StoreCustomerDTO[];
  leads: LeadSubmissionDTO[];
  demoMode: boolean;
  onLeadsChange: (next: LeadSubmissionDTO[]) => void;
  leadsLoadMore?: LoadMoreHandle;
  customersLoadMore?: LoadMoreHandle;
}) {
  const [tab, setTab] = useState<'leads' | 'customers'>('leads');
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  const updateLead = async (leadId: string, status: LeadSubmissionDTO['status']) => {
    setBusyLeadId(leadId);
    setLeadError(null);
    try {
      if (!demoMode) {
        await sellerApi.updateLeadStatus(store.id, leadId, status);
      }
      onLeadsChange(leads.map((l) => (l.id === leadId ? { ...l, status } : l)));
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Unable to update lead status.');
    } finally {
      setBusyLeadId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900">Customers & Inbound Leads</h2>
          <p className="text-xs text-zinc-500">
            Track returning buyers and respond to Contact / Lead submissions captured on your storefront.
          </p>
        </div>
        <div className="flex rounded-xl border border-zinc-200 bg-white p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('leads')}
            className={`rounded-lg px-3 py-1.5 cursor-pointer ${
              tab === 'leads' ? 'bg-ink text-white' : 'text-zinc-600'
            }`}
          >
            Lead Inquiries ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`rounded-lg px-3 py-1.5 cursor-pointer ${
              tab === 'customers' ? 'bg-ink text-white' : 'text-zinc-600'
            }`}
          >
            Customers ({customers.length})
          </button>
        </div>
      </div>

      {leadError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <span>{leadError}</span>
          <button
            type="button"
            onClick={() => setLeadError(null)}
            aria-label="Dismiss error"
            className="text-rose-600 hover:text-rose-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {tab === 'leads' ? (
        <div className="space-y-3">
          {leads.length === 0 ? (
            <EmptyBox text="No contact form inquiries received yet." />
          ) : (
            leads.map((lead) => (
              <div key={lead.id} className="rounded-lg border border-zinc-200 bg-white p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-zinc-900">{lead.subject}</div>
                    <div className="text-xs text-zinc-500">
                      {lead.name} • {lead.email} {lead.phone ? `• ${lead.phone}` : ''} • Source: {lead.sourcePage}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(SELLER_LEAD_STATUSES as readonly SellerLeadStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyLeadId === lead.id}
                        onClick={() => void updateLead(lead.id, st)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium capitalize disabled:opacity-50 cursor-pointer ${
                          lead.status === st
                            ? 'border-ink bg-ink text-white'
                            : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="rounded-xl bg-zinc-50 p-3 text-xs text-zinc-700">{lead.message}</p>
              </div>
            ))
          )}
          {leadsLoadMore ? <LoadMoreButton handle={leadsLoadMore} label="leads" /> : null}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Orders</th>
                <th className="px-4 py-3 font-medium">Lifetime Spend</th>
                <th className="px-4 py-3 font-medium">Last Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-zinc-900">{c.fullName}</div>
                    <div className="text-zinc-500">{c.email}</div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{c.ordersCount}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">
                    {formatMoneyCents(c.lifetimeSpendCents, store.currency)}
                  </td>
                  <td className="px-4 py-3 text-zinc-500">
                    {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {customersLoadMore ? <div className="pt-3"><LoadMoreButton handle={customersLoadMore} label="customers" /></div> : null}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4b. DISCOUNTS MODULE (charter owner: GLM_4 — Seller Dashboard B)
// ============================================================================
function discountStatus(d: DiscountDTO): {
  kind: 'active' | 'paused' | 'expired' | 'exhausted';
  label: string;
  badgeClass: string;
} {
  if (d.expiresAt && new Date(d.expiresAt).getTime() <= Date.now()) {
    return {
      kind: 'expired',
      label: 'Expired',
      badgeClass: 'bg-red-50 text-red-700 border border-red-200',
    };
  }
  if (d.maxUses !== null && d.usedCount >= d.maxUses) {
    return {
      kind: 'exhausted',
      label: 'Limit reached',
      badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    };
  }
  return d.isActive
    ? { kind: 'active', label: 'Active', badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200' }
    : { kind: 'paused', label: 'Paused', badgeClass: 'bg-zinc-100 text-zinc-600 border border-zinc-200' };
}

function formatExpiry(iso: string | null): string {
  if (!iso) return 'never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'never';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function DiscountsModule({
  store,
  discounts,
  demoMode,
  onDiscountsChange,
}: {
  store: StoreDTO;
  discounts: DiscountDTO[];
  demoMode: boolean;
  onDiscountsChange: (next: DiscountDTO[]) => void;
}) {
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percentage' | 'fixed'>('percentage');
  const [value, setValue] = useState('15');
  const [minOrderDollars, setMinOrderDollars] = useState('50');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 2) {
      setError('Discount code must be at least 2 characters (letters, numbers, - or _).');
      return;
    }
    const rawVal = Number(value);
    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      setError('Enter a discount value greater than 0.');
      return;
    }
    if (type === 'percentage' && rawVal > 100) {
      setError('Percentage discounts are capped at 100%.');
      return;
    }
    const trimmedMax = maxUses.trim();
    const parsedMax = trimmedMax === '' ? null : Number(trimmedMax);
    if (parsedMax !== null && (!Number.isInteger(parsedMax) || parsedMax <= 0)) {
      setError('Usage limit must be a whole number greater than 0.');
      return;
    }
    const expiresIso = expiresAt ? new Date(expiresAt).toISOString() : null;
    if (expiresIso === null && expiresAt !== '') {
      setError('Enter a valid expiry date.');
      return;
    }
    const payload = {
      code: cleanCode,
      description: description.trim() || `${cleanCode} store discount`,
      type,
      value: type === 'fixed' ? Math.round(rawVal * 100) : Math.round(rawVal),
      minOrderCents: Math.max(0, Math.round((Number(minOrderDollars) || 0) * 100)),
      maxUses: parsedMax,
      expiresAt: expiresIso,
      isActive: true,
    };
    setBusy(true);
    try {
      if (demoMode) {
        onDiscountsChange([
          {
            id: `disc-${Date.now()}`,
            storeId: store.id,
            usedCount: 0,
            createdAt: new Date().toISOString(),
            ...payload,
          },
          ...discounts,
        ]);
      } else {
        const created = await sellerApi.createDiscount(store.id, payload);
        onDiscountsChange([created, ...discounts]);
      }
      setCode('');
      setDescription('');
      setMaxUses('');
      setExpiresAt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create discount code.');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (d: DiscountDTO) => {
    setError(null);
    setBusyId(d.id);
    try {
      if (demoMode) {
        onDiscountsChange(
          discounts.map((item) => (item.id === d.id ? { ...item, isActive: !item.isActive } : item))
        );
      } else {
        const updated = await sellerApi.updateDiscount(store.id, d.id, { isActive: !d.isActive });
        onDiscountsChange(discounts.map((item) => (item.id === d.id ? updated : item)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update discount code.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-zinc-900">Discounts &amp; Promo Codes</h2>
        <p className="text-xs text-zinc-500">
          Verified codes apply server-side at checkout per store. Add a usage limit or expiry so
          promos retire themselves.
        </p>
      </div>
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-lg border border-zinc-200 bg-white p-5"
      >
        <div className="grid gap-3 sm:grid-cols-5">
          <input
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="CODE (e.g. SAVE20)"
            aria-label="Discount code"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs font-mono uppercase"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'percentage' | 'fixed')}
            aria-label="Discount type"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs"
          >
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed Amount ({store.currency})</option>
          </select>
          <input
            required
            type="number"
            min={1}
            max={type === 'percentage' ? 100 : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={type === 'percentage' ? '15 (max 100)' : '10.00'}
            aria-label="Discount value"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs tabular-nums"
          />
          <input
            type="number"
            value={minOrderDollars}
            onChange={(e) => setMinOrderDollars(e.target.value)}
            placeholder={`Min order (${store.currency})`}
            aria-label="Minimum order amount"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs tabular-nums"
          />
          <input
            type="number"
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
            placeholder="Usage limit (optional)"
            aria-label="Usage limit"
            title="Leave empty for unlimited redemptions"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs tabular-nums"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="datetime-local"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            aria-label="Expiry date and time (optional)"
            title="Leave empty for no expiry"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-700"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Internal note (e.g. Weekend flash promo)"
            aria-label="Discount description"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>{busy ? 'Creating...' : 'Create Code'}</span>
          </button>
        </div>
      </form>

      {discounts.length === 0 ? (
        <EmptyBox text="No discount codes yet. Create your first promo above — e.g. WELCOME10 for 10% off first orders, with a usage cap so it cannot run away." />
      ) : (
        <div className="grid gap-3">
          {discounts.map((d) => {
            const status = discountStatus(d);
            const canToggle = status.kind !== 'expired';
            return (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 bg-white p-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-ink px-2.5 py-0.5 font-mono text-xs font-semibold text-white">
                      {d.code}
                    </span>
                    <span className="text-xs font-medium text-zinc-700">
                      {d.type === 'percentage'
                        ? `${d.value}% OFF`
                        : `${formatMoneyCents(d.value, store.currency)} OFF`}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${status.badgeClass}`}>
                      {status.label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Min order {formatMoneyCents(d.minOrderCents, store.currency)} · Used {d.usedCount}
                    {d.maxUses !== null ? ` of ${d.maxUses}` : '×'} · Expires {formatExpiry(d.expiresAt)}
                  </p>
                  {d.description ? <p className="mt-0.5 text-xs text-zinc-400">{d.description}</p> : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label={`Copy discount code ${d.code}`}
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        void navigator.clipboard.writeText(d.code).catch(() => {});
                      }
                      setCopiedId(d.id);
                      setTimeout(() => setCopiedId((cur) => (cur === d.id ? null : cur)), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                  >
                    {copiedId === d.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" aria-hidden />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  {canToggle ? (
                    <button
                      type="button"
                      aria-label={d.isActive ? `Pause discount ${d.code}` : `Resume discount ${d.code}`}
                      disabled={busyId === d.id}
                      onClick={() => void toggleActive(d)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                    >
                      <Power className="h-3 w-3" aria-hidden />
                      <span>{d.isActive ? 'Pause' : 'Resume'}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Delete discount ${d.code}`}
                    disabled={busyId === d.id}
                    onClick={async () => {
                      setError(null);
                      setBusyId(d.id);
                      try {
                        if (!demoMode) await sellerApi.deleteDiscount(store.id, d.id);
                        onDiscountsChange(discounts.filter((item) => item.id !== d.id));
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to delete discount code.');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. MARKETS & SHIPPING MODULE
// ============================================================================
export function MarketsShippingModule({
  store,
  shipping,
  demoMode,
  onShippingChange,
}: {
  store: StoreDTO;
  shipping: ShippingProfileDTO;
  demoMode: boolean;
  onShippingChange: (next: ShippingProfileDTO) => void;
}) {
  const [form, setForm] = useState<ShippingProfileDTO>(shipping);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(shipping);
    setError(null);
    setSaved(false);
  }, [store.id, shipping]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const normalized = clampShippingProfile(form);
    try {
      if (!demoMode) {
        const updated = await sellerApi.upsertShipping(store.id, normalized);
        setForm(updated);
        onShippingChange(updated);
      } else {
        setForm(normalized);
        onShippingChange(normalized);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save shipping settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-xl font-semibold text-zinc-900">Markets, Shipping & Tax</h2>
        <p className="text-xs text-zinc-500">
          Authoritative shipping thresholds and tax basis points calculated during multi-store checkout.
        </p>
      </div>
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSave} className="space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-medium">
            <span>Profile Name</span>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Target Region</span>
            <input
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="flex items-center justify-between">
              <span>Flat Shipping Rate (cents)</span>
              <span className="font-mono text-[11px] text-zinc-500">
                = {formatMoneyCents(form.flatRateCents, store.currency)}
              </span>
            </span>
            <input
              type="number"
              min={0}
              value={form.flatRateCents}
              onChange={(e) => setForm({ ...form, flatRateCents: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="flex items-center justify-between">
              <span>Free Shipping Threshold (cents)</span>
              <span className="font-mono text-[11px] text-zinc-500">
                {form.freeShippingThresholdCents ? `= ${formatMoneyCents(form.freeShippingThresholdCents, store.currency)}` : 'Disabled'}
              </span>
            </span>
            <input
              type="number"
              min={0}
              value={form.freeShippingThresholdCents ?? 0}
              onChange={(e) => {
                const val = Math.max(0, Number(e.target.value) || 0);
                setForm({
                  ...form,
                  freeShippingThresholdCents: val > 0 ? val : null,
                });
              }}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Estimated Delivery Window</span>
            <input
              value={form.estimatedDays}
              onChange={(e) => setForm({ ...form, estimatedDays: e.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="flex items-center justify-between">
              <span>Tax Rate (bps, 100 = 1%)</span>
              <span className="font-mono text-[11px] text-zinc-500">
                = {formatTaxBpsPercent(form.taxRateBps)}
              </span>
            </span>
            <input
              type="number"
              min={0}
              max={5000}
              value={form.taxRateBps}
              onChange={(e) => setForm({ ...form, taxRateBps: Math.max(0, Math.min(5000, Number(e.target.value) || 0)) })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={form.localPickupEnabled}
            onChange={(e) => setForm({ ...form, localPickupEnabled: e.target.checked })}
          />
          <span>Enable Local Pickup Option at Checkout</span>
        </label>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-700 space-y-1">
          <div className="font-semibold text-zinc-900">Checkout Calculation Preview</div>
          <p>
            Shoppers in <strong>{form.region || 'GLOBAL'}</strong> pay{' '}
            <strong className="tabular-nums">{formatMoneyCents(form.flatRateCents, store.currency)}</strong>{' '}
            shipping ({form.estimatedDays || '3-5 business days'}) and{' '}
            <strong className="tabular-nums">{formatTaxBpsPercent(form.taxRateBps)}</strong> tax.
            {form.freeShippingThresholdCents ? (
              <>
                {' '}Free shipping unlocks at{' '}
                <strong className="tabular-nums">
                  {formatMoneyCents(form.freeShippingThresholdCents, store.currency)}
                </strong>
                .
              </>
            ) : null}
            {form.localPickupEnabled ? ' Local pickup enabled.' : ''}
          </p>
        </div>
        <div className="flex items-center justify-end gap-3 pt-2">
          {saved ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Saved
            </span>
          ) : null}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            <Truck className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Shipping Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

function EmptyBox({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-zinc-300 bg-white p-10 text-center text-xs text-zinc-500">
      {text}
    </div>
  );
}

// ============================================================================
// 6. STORE SETTINGS MODULE (GLM_4 audit F3, PRD/charter "store settings")
// ============================================================================

const SETTINGS_STATUS_TONE: Record<StoreDTO['status'], string> = {
  draft: 'bg-amber-50 text-amber-800 border-amber-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  suspended: 'bg-red-50 text-red-800 border-red-200',
};

function SettingsFieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-[11px] font-medium text-red-700">
      {message}
    </p>
  );
}

function StoreAssetPicker({
  label,
  hint,
  value,
  busy,
  error,
  onFile,
  onClear,
  onUrlChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: string;
  busy: boolean;
  error?: string;
  onFile: (file: File | undefined) => void;
  onClear: () => void;
  onUrlChange: (url: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100">
          {value ? (
            <img src={value} alt={`${label} preview`} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-400">
              None
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="text-xs font-semibold text-zinc-800">{label}</div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50">
              <Upload className="h-3.5 w-3.5" aria-hidden />
              <span>{busy ? 'Uploading…' : 'Upload image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={disabled || busy}
                onChange={(e) => {
                  onFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {value ? (
              <button
                type="button"
                onClick={onClear}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Remove
              </button>
            ) : null}
          </div>
          <p className="text-[11px] text-zinc-500">{hint}</p>
        </div>
      </div>
      <input
        value={value}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder="…or paste an image URL"
        disabled={disabled}
        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-ink disabled:bg-zinc-50"
      />
      <SettingsFieldError message={error} />
    </div>
  );
}

export function StoreSettingsModule({
  store,
  demoMode,
  onStoreUpdate,
}: {
  store: StoreDTO;
  demoMode: boolean;
  onStoreUpdate: (next: StoreDTO) => void;
}) {
  const [draft, setDraft] = useState<StoreSettingsDraft>(() => storeSettingsDraftFromStore(store));
  const [touched, setTouched] = useState<Partial<Record<keyof StoreSettingsDraft, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [uploadBusy, setUploadBusy] = useState<{ logoUrl?: boolean; coverUrl?: boolean }>({});
  const [uploadError, setUploadError] = useState<Partial<Record<'logoUrl' | 'coverUrl', string>>>({});
  const [closeStage, setCloseStage] = useState<'idle' | 'confirm'>('idle');
  const [closeSlugInput, setCloseSlugInput] = useState('');
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closeNotice, setCloseNotice] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);

  // Re-sync the draft whenever the underlying store record changes (store
  // switch or a fresh server payload after save). Mirrors GrowthSeoModule.
  useEffect(() => {
    setDraft(storeSettingsDraftFromStore(store));
    setTouched({});
    setSubmitAttempted(false);
    setSaveError(null);
    setCloseStage('idle');
    setCloseSlugInput('');
    setCloseError(null);
    // Field-scoped deps are intentional: a background store refresh that only
    // bumps object identity (same fields) must NOT wipe the operator's draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id, store.name, store.tagline, store.description, store.categoryId, store.subcategoryId, store.logoUrl, store.coverUrl, store.currency]);

  const errors: StoreSettingsErrors = useMemo(() => validateStoreSettingsDraft(draft), [draft]);
  const changeCount = useMemo(() => countStoreSettingsChanges(draft, store), [draft, store]);
  const hasErrors = Object.keys(errors).length > 0;
  const currencyChanged = draft.currency.trim().toUpperCase() !== (store.currency ?? '');

  const showFieldError = (field: keyof StoreSettingsDraft): string | undefined => {
    if (!touched[field] && !submitAttempted) return undefined;
    return errors[field];
  };

  const updateField = (field: keyof StoreSettingsDraft, value: string) => {
    setDraft((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'categoryId' && value !== prev.categoryId) {
        const category = BUSINESS_TAXONOMY.find((c) => c.id === value);
        const stillValid = category?.subcategories.some((s) => s.id === prev.subcategoryId);
        if (!stillValid) {
          next.subcategoryId = category?.subcategories[0]?.id ?? '';
        }
      }
      return next;
    });
  };

  const handleAssetUpload = async (field: 'logoUrl' | 'coverUrl', file: File | undefined) => {
    if (!file) return;
    setUploadError((prev) => ({ ...prev, [field]: undefined }));
    if (demoMode) {
      // Demo mode never touches the server: local preview only.
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setDraft((prev) => ({ ...prev, [field]: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    setUploadBusy((prev) => ({ ...prev, [field]: true }));
    try {
      const url = await uploadMediaAsset('store-assets', store.id, file);
      setDraft((prev) => ({ ...prev, [field]: url }));
    } catch (err) {
      setUploadError((prev) => ({
        ...prev,
        [field]: err instanceof Error ? err.message : 'Upload failed. Try a smaller image or a URL instead.',
      }));
    } finally {
      setUploadBusy((prev) => ({ ...prev, [field]: false }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    setSaveError(null);
    const currentErrors = validateStoreSettingsDraft(draft);
    if (Object.keys(currentErrors).length > 0) return;
    const currentPatch = buildStoreSettingsPatch(draft, store);
    if (!currentPatch) return;
    setSaving(true);
    try {
      if (demoMode) {
        onStoreUpdate({ ...store, ...currentPatch });
      } else {
        const updated = await sellerApi.updateStore(store.id, currentPatch);
        onStoreUpdate(updated);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save store settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(storeSettingsDraftFromStore(store));
    setTouched({});
    setSubmitAttempted(false);
    setSaveError(null);
  };

  const handleCopySlug = async () => {
    try {
      await navigator.clipboard.writeText(store.slug);
      setCopiedSlug(true);
      setTimeout(() => setCopiedSlug(false), 1800);
    } catch {
      setSaveError('Clipboard copy was blocked by the browser — select the slug text and copy manually.');
    }
  };

  const handleCloseStore = async () => {
    if (demoMode) return;
    setCloseError(null);
    setClosing(true);
    try {
      const result = await sellerApi.closeStore(store.id);
      onStoreUpdate(result.store);
      setCloseStage('idle');
      setCloseSlugInput('');
      setCloseNotice(
        result.archived
          ? 'Store closed: all products were archived and the storefront is hidden from the marketplace. Reopening is not self-serve yet — the backend team has been notified.'
          : 'Store closed.',
      );
    } catch (err) {
      setCloseError(err instanceof Error ? err.message : 'Unable to close the store.');
    } finally {
      setClosing(false);
    }
  };

  const selectedCategory = BUSINESS_TAXONOMY.find((c) => c.id === draft.categoryId) ?? null;

  return (
    <form onSubmit={handleSave} className="space-y-6 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">Store settings</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Brand identity, catalog classification and regional format for{' '}
            <strong className="font-semibold text-zinc-800">{store.name}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${
              SETTINGS_STATUS_TONE[store.status] ?? 'bg-zinc-50 text-zinc-700 border-zinc-200'
            }`}
          >
            {store.status}
          </span>
          <a
            href={`/store/${store.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            View storefront
          </a>
        </div>
      </div>

      {closeNotice ? (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          {closeNotice}
        </div>
      ) : null}
      {saveError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {saveError}
        </div>
      ) : null}

      {/* Brand identity */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="settings-brand-heading">
        <div>
          <h3 id="settings-brand-heading" className="text-sm font-semibold text-zinc-900">Brand identity</h3>
          <p className="mt-0.5 text-xs text-zinc-500">How your store appears across the marketplace, search results and the storefront header.</p>
        </div>

        <label htmlFor="settings-name" className="block space-y-1.5">
          <span className="flex items-baseline justify-between text-xs font-medium text-zinc-800">
            <span>Store name</span>
            <span className={`tabular-nums ${draft.name.trim().length > STORE_SETTINGS_LIMITS.nameMax ? 'text-red-700' : 'text-zinc-400'}`}>
              {draft.name.trim().length}/{STORE_SETTINGS_LIMITS.nameMax}
            </span>
          </span>
          <input
            id="settings-name"
            value={draft.name}
            onChange={(e) => updateField('name', e.target.value)}
            onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
            aria-invalid={showFieldError('name') ? true : undefined}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-ink"
          />
          <SettingsFieldError message={showFieldError('name')} />
        </label>

        <label htmlFor="settings-tagline" className="block space-y-1.5">
          <span className="flex items-baseline justify-between text-xs font-medium text-zinc-800">
            <span>Tagline</span>
            <span className={`tabular-nums ${draft.tagline.trim().length > STORE_SETTINGS_LIMITS.taglineMax ? 'text-red-700' : 'text-zinc-400'}`}>
              {draft.tagline.trim().length}/{STORE_SETTINGS_LIMITS.taglineMax}
            </span>
          </span>
          <input
            id="settings-tagline"
            value={draft.tagline}
            onChange={(e) => updateField('tagline', e.target.value)}
            onBlur={() => setTouched((prev) => ({ ...prev, tagline: true }))}
            aria-invalid={showFieldError('tagline') ? true : undefined}
            placeholder="One line that tells shoppers what you sell"
            className="w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-ink"
          />
          <SettingsFieldError message={showFieldError('tagline')} />
        </label>

        <label htmlFor="settings-description" className="block space-y-1.5">
          <span className="flex items-baseline justify-between text-xs font-medium text-zinc-800">
            <span>Description</span>
            <span className={`tabular-nums ${draft.description.trim().length > STORE_SETTINGS_LIMITS.descriptionMax ? 'text-red-700' : 'text-zinc-400'}`}>
              {draft.description.trim().length}/{STORE_SETTINGS_LIMITS.descriptionMax}
            </span>
          </span>
          <textarea
            id="settings-description"
            rows={4}
            value={draft.description}
            onChange={(e) => updateField('description', e.target.value)}
            onBlur={() => setTouched((prev) => ({ ...prev, description: true }))}
            aria-invalid={showFieldError('description') ? true : undefined}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-ink"
          />
          <SettingsFieldError message={showFieldError('description')} />
        </label>

        <div className="grid gap-5 sm:grid-cols-2">
          <StoreAssetPicker
            label="Logo"
            hint="Square image, shown in the storefront header and directory cards."
            value={draft.logoUrl}
            busy={Boolean(uploadBusy.logoUrl)}
            error={uploadError.logoUrl ?? showFieldError('logoUrl')}
            onFile={(file) => void handleAssetUpload('logoUrl', file)}
            onClear={() => updateField('logoUrl', '')}
            onUrlChange={(url) => updateField('logoUrl', url)}
          />
          <StoreAssetPicker
            label="Cover image"
            hint="Wide image shown at the top of your storefront and on directory shelves."
            value={draft.coverUrl}
            busy={Boolean(uploadBusy.coverUrl)}
            error={uploadError.coverUrl ?? showFieldError('coverUrl')}
            onFile={(file) => void handleAssetUpload('coverUrl', file)}
            onClear={() => updateField('coverUrl', '')}
            onUrlChange={(url) => updateField('coverUrl', url)}
          />
        </div>
      </section>

      {/* Catalog classification */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="settings-catalog-heading">
        <div>
          <h3 id="settings-catalog-heading" className="text-sm font-semibold text-zinc-900">Catalog classification</h3>
          <p className="mt-0.5 text-xs text-zinc-500">Determines which template suggestions and directory shelves your store appears in.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label htmlFor="settings-category" className="block space-y-1.5">
            <span className="text-xs font-medium text-zinc-800">Business category</span>
            <select
              id="settings-category"
              value={draft.categoryId}
              onChange={(e) => {
                updateField('categoryId', e.target.value);
                setTouched((prev) => ({ ...prev, categoryId: true, subcategoryId: true }));
              }}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-ink"
            >
              {BUSINESS_TAXONOMY.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
            <SettingsFieldError message={showFieldError('categoryId')} />
          </label>
          <label htmlFor="settings-subcategory" className="block space-y-1.5">
            <span className="text-xs font-medium text-zinc-800">Subcategory</span>
            <select
              id="settings-subcategory"
              value={draft.subcategoryId}
              onChange={(e) => {
                updateField('subcategoryId', e.target.value);
                setTouched((prev) => ({ ...prev, subcategoryId: true }));
              }}
              disabled={!selectedCategory}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-ink disabled:bg-zinc-50"
            >
              {(selectedCategory?.subcategories ?? []).map((sub) => (
                <option key={sub.id} value={sub.id}>{sub.name}</option>
              ))}
            </select>
            <SettingsFieldError message={showFieldError('subcategoryId')} />
          </label>
        </div>
      </section>

      {/* Regional */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="settings-regional-heading">
        <div>
          <h3 id="settings-regional-heading" className="text-sm font-semibold text-zinc-900">Regional</h3>
          <p className="mt-0.5 text-xs text-zinc-500">Currency used to display every price across your storefront and dashboard.</p>
        </div>
        <label htmlFor="settings-currency" className="block max-w-xs space-y-1.5">
          <span className="text-xs font-medium text-zinc-800">Currency</span>
          <select
            id="settings-currency"
            value={draft.currency}
            onChange={(e) => {
              updateField('currency', e.target.value);
              setTouched((prev) => ({ ...prev, currency: true }));
            }}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-ink"
          >
            {STORE_SETTINGS_LIMITS.currencies.map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
          </select>
          <SettingsFieldError message={showFieldError('currency')} />
        </label>
        {currencyChanged ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              Prices are stored as plain numbers and rendered in this currency. Changing it reinterprets every existing
              product price and historical order amount (e.g. a $54.00 order would read as €54.00). Choose carefully.
            </span>
          </div>
        ) : null}
      </section>

      {/* Store identity (read-only) */}
      <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="settings-identity-heading">
        <div>
          <h3 id="settings-identity-heading" className="text-sm font-semibold text-zinc-900">Store identity</h3>
          <p className="mt-0.5 text-xs text-zinc-500">Fixed identifiers. Changing them would break customer links, so they are read-only here.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-zinc-800">Store handle (slug)</span>
            <div className="flex items-center gap-2">
              <input
                value={store.slug}
                readOnly
                aria-readonly="true"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-mono text-xs text-zinc-600"
              />
              <button
                type="button"
                onClick={() => void handleCopySlug()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer"
              >
                {copiedSlug ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                {copiedSlug ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-zinc-800">Created</span>
            <input
              value={new Date(store.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
              readOnly
              aria-readonly="true"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600"
            />
          </div>
        </div>
      </section>

      {/* Danger zone */}
      <section className="space-y-3 rounded-xl border border-red-200 bg-red-50/40 p-5 sm:p-6" aria-labelledby="settings-danger-heading">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
          <div>
            <h3 id="settings-danger-heading" className="text-sm font-semibold text-red-900">Danger zone</h3>
            <p className="mt-0.5 text-xs text-red-800/80">
              Closing the store archives <strong>all products</strong> and hides the storefront from the marketplace.
              Reopening is currently not self-serve (backend gap reported to the data team) — do not close unless you
              are certain.
            </p>
          </div>
        </div>
        {demoMode ? (
          <p className="text-xs italic text-zinc-500">Demo mode: closing stores is disabled because nothing here is real.</p>
        ) : closeStage === 'idle' ? (
          <button
            type="button"
            onClick={() => setCloseStage('confirm')}
            className="min-h-[44px] rounded-lg border border-red-300 bg-white px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Close this store…
          </button>
        ) : (
          <div className="space-y-2.5 rounded-lg border border-red-200 bg-white p-4">
            <label htmlFor="settings-close-confirm" className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-800">
                Type <strong className="font-mono">{store.slug}</strong> to confirm. This cannot be undone from the dashboard.
              </span>
              <input
                id="settings-close-confirm"
                value={closeSlugInput}
                onChange={(e) => setCloseSlugInput(e.target.value)}
                autoComplete="off"
                className="w-full max-w-sm rounded-lg border border-red-300 px-3 py-2.5 font-mono text-xs outline-none focus:border-red-600"
              />
            </label>
            <SettingsFieldError message={closeError ?? undefined} />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCloseStore()}
                disabled={closing || closeSlugInput !== store.slug}
                className="min-h-[44px] rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {closing ? 'Closing…' : 'Close store permanently'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCloseStage('idle');
                  setCloseSlugInput('');
                  setCloseError(null);
                }}
                className="min-h-[44px] rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Sticky save bar */}
      <div className="sticky bottom-0 -mx-4 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-zinc-600" aria-live="polite">
            {changeCount === 0 ? (
              <span className="text-zinc-400">No unsaved changes</span>
            ) : (
              <span className="font-medium text-zinc-800">
                {changeCount} unsaved {changeCount === 1 ? 'change' : 'changes'}
                {hasErrors ? ' — fix the highlighted fields first' : ''}
              </span>
            )}
            {saved ? (
              <span className="ml-2 inline-flex items-center gap-1 font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" aria-hidden /> Saved
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDiscard}
              disabled={changeCount === 0 || saving}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Discard
            </button>
            <button
              type="submit"
              disabled={changeCount === 0 || saving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
