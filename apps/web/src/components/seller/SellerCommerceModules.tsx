'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Pencil,
  Plus,
  Power,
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
  type StoreDTO,
} from '@easyshop/shared';
import { slugifyText } from '@/lib/editor-history';
import { clampShippingProfile, formatTaxBpsPercent } from '@/lib/seller-studio-helpers';
import {
  filterOrders,
  filterProducts,
  getOrderStatusBadgeTone,
  LOW_STOCK_THRESHOLD,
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
  formatMoneyCents,
  sellerApi,
  uploadMediaAsset,
  type AbandonedCartDTO,
  type CollectionDTO,
  type DiscountDTO,
  type LeadSubmissionDTO,
  type QuoteRequestDTO,
  type ReturnRequestDTO,
  type ShippingProfileDTO,
  type StoreCustomerDTO,
} from '@/lib/studio-api';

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
  onAbandonedChange,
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
  onAbandonedChange: (next: AbandonedCartDTO[]) => void;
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
      onAbandonedChange(
        abandonedCarts.map((c) =>
          c.id === cartId ? { ...c, nudgedAt: new Date().toISOString() } : c
        )
      );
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
          <h2 className="text-xl font-semibold text-stone-900">Orders & Fulfillment</h2>
          <p className="text-xs text-stone-500">
            Manage shipments, return approvals, custom B2B quotes, and abandoned cart nudges.
          </p>
        </div>
        <div className="flex rounded-xl border border-stone-200 bg-white p-1 text-xs font-medium">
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
                subtab === id ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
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
                      <span className="text-xs text-stone-500 uppercase">
                        {order.paymentMethod} • {order.paymentStatus}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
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

                <div className="rounded-xl bg-stone-50 p-3 text-xs space-y-1">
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
                    className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs outline-none"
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
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        Mark {st}
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })
          )}
        </div>
      ) : null}

      {subtab === 'returns' ? (
        <div className="space-y-3">
          {returns.length === 0 ? (
            <EmptyBox text="No return or refund requests." />
          ) : (
            returns.map((ret) => (
              <div key={ret.id} className="rounded-2xl border border-stone-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span>Order {ret.orderNumber ?? ret.orderId.slice(0, 8)}</span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-xs capitalize">
                      {ret.status}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600">{ret.reason}</p>
                  <p className="text-xs font-medium tabular-nums text-stone-800">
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
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ret.id || isFinalReturn}
                          onClick={() => void handleResolveReturn(ret.id, 'refunded')}
                          className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
            quotes.map((q) => (
              <div key={q.id} className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">
                      {q.customerName} — {q.quantity} units ({q.productTitle ?? 'Catalog Item'})
                    </div>
                    <div className="text-xs text-stone-500">
                      {q.customerEmail} • Target:{' '}
                      {q.targetPriceCents ? formatMoneyCents(q.targetPriceCents, store.currency) : 'Open'}
                    </div>
                  </div>
                  <span className="rounded bg-stone-100 px-2 py-0.5 text-xs font-medium capitalize">
                    {q.status}
                  </span>
                </div>
                <p className="text-xs text-stone-700">{q.notes}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Quoted unit $ (e.g. 175.00)"
                    value={quoteRates[q.id] ?? ''}
                    onChange={(e) => setQuoteRates((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    className="w-44 rounded-lg border border-stone-200 px-3 py-1.5 text-xs"
                  />
                  <input
                    placeholder="Seller response message..."
                    value={quoteNotes[q.id] ?? ''}
                    onChange={(e) => setQuoteNotes((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    className="flex-1 min-w-[200px] rounded-lg border border-stone-200 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === q.id}
                    onClick={() => void handleRespondQuote(q.id, 'quoted')}
                    className="rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Send Quote
                  </button>
                  <button
                    type="button"
                    disabled={busyId === q.id}
                    onClick={() => void handleRespondQuote(q.id, 'declined')}
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {subtab === 'abandoned' ? (
        <div className="space-y-3">
          {abandonedCarts.length === 0 ? (
            <EmptyBox text="No abandoned carts needing recovery." />
          ) : (
            abandonedCarts.map((ac) => (
              <div key={ac.id} className="rounded-2xl border border-stone-200 bg-white p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold">
                    {ac.customerName || ac.customerEmail || 'Guest Shopper'}
                  </div>
                  <div className="text-xs text-stone-500">
                    {ac.itemCount} items • Value{' '}
                    <span className="font-semibold tabular-nums text-stone-800">
                      {formatMoneyCents(ac.subtotalCents, store.currency)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === ac.id || Boolean(ac.nudgedAt)}
                  onClick={() => void handleNudge(ac.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{ac.nudgedAt ? 'Nudge Sent' : 'Send Recovery Nudge'}</span>
                </button>
              </div>
            ))
          )}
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
}: {
  store: StoreDTO;
  products: ProductDTO[];
  collections: CollectionDTO[];
  demoMode: boolean;
  onProductsChange: (next: ProductDTO[]) => void;
  onCollectionsChange: (next: CollectionDTO[]) => void;
}) {
  const [subtab, setSubtab] = useState<'products' | 'collections'>('products');
  const [productQuery, setProductQuery] = useState('');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'all' | 'physical' | 'digital' | 'service'>('all');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'active' | 'draft'>('all');
  const [showForm, setShowForm] = useState(false);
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setError(null);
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
    setShowForm(true);
  };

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
    setError(null);
    try {
      if (!demoMode) await sellerApi.deleteProduct(store.id, productId);
      onProductsChange(products.filter((p) => p.id !== productId));
      if (editingProductId === productId) {
        resetProductForm();
        setShowForm(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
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
          <h2 className="text-xl font-semibold text-stone-900">Products & Collections</h2>
          <p className="text-xs text-stone-500">
            Manage physical goods, digital downloads, bookable services, variants, wholesale tiers &amp; collections.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-stone-200 bg-white p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSubtab('products')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                subtab === 'products' ? 'bg-stone-900 text-white' : 'text-stone-600'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setSubtab('collections')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                subtab === 'collections' ? 'bg-stone-900 text-white' : 'text-stone-600'
              }`}
            >
              Collections ({collections.length})
            </button>
          </div>
          {subtab === 'products' ? (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Product</span>
            </button>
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
          className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 sm:grid-cols-2"
        >
          <div className="sm:col-span-2 flex items-center justify-between border-b border-stone-100 pb-2">
            <h3 className="text-sm font-semibold text-stone-900">
              {editingProductId ? 'Edit Product' : 'Add New Product'}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetProductForm();
                setShowForm(false);
              }}
              className="text-xs text-stone-500 hover:text-stone-900 cursor-pointer"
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
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-medium">
              <span>Fulfillment Type</span>
              <select
                value={fulfillmentType}
                onChange={(e) => setFulfillmentType(e.target.value as FulfillmentType)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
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
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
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
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums"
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
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums"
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
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>

          {fulfillmentType === 'digital' ? (
            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              <span>Digital File Download URL</span>
              <input
                value={digitalUrl}
                onChange={(e) => setDigitalUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </label>
          ) : null}

          {fulfillmentType === 'service' ? (
            <div className="sm:col-span-2 space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-stone-800">Bookable Service Schedule</div>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <span>Duration (mins)</span>
                  <input
                    type="number"
                    min={15}
                    value={serviceMins}
                    onChange={(e) => setServiceMins(e.target.value)}
                    className="w-20 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs tabular-nums"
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
                      className="col-span-4 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <input
                      type="time"
                      value={slot.startTime}
                      onChange={(e) =>
                        setServiceSlotsDraft((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, startTime: e.target.value } : s))
                        )
                      }
                      className="col-span-3 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <input
                      type="time"
                      value={slot.endTime}
                      onChange={(e) =>
                        setServiceSlotsDraft((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, endTime: e.target.value } : s))
                        )
                      }
                      className="col-span-3 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setServiceSlotsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-2 inline-flex justify-center rounded-lg border border-stone-200 bg-white py-1.5 text-stone-500 hover:text-rose-600 cursor-pointer"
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
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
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
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-1 text-xs font-medium sm:col-span-2">
            <span>Product Image URL or Upload</span>
            <div className="flex gap-2">
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-medium hover:bg-stone-50">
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
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-stone-200 bg-stone-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-stone-800">Wholesale &amp; Bulk Tiers (Optional)</div>
                <div className="text-[11px] text-stone-500">
                  Buyers automatically unlock lower unit pricing when ordering at or above each quantity.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setWholesaleDraft((prev) => [...prev, { minQty: '10', unitPriceDollars: '' }])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 cursor-pointer"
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
                  className="col-span-5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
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
                  className="col-span-5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setWholesaleDraft((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-2 inline-flex justify-center rounded-lg border border-stone-200 bg-white py-1.5 text-stone-500 hover:text-rose-600 cursor-pointer"
                  aria-label="Remove tier"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-stone-200 bg-stone-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-stone-800">Variants (Sizes, Colors, Editions)</div>
                <div className="text-[11px] text-stone-500">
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
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 cursor-pointer"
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
                  className="col-span-4 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  placeholder="SKU"
                  value={variant.sku}
                  onChange={(e) =>
                    setVariantsDraft((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, sku: e.target.value } : row))
                    )
                  }
                  className="col-span-2 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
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
                  className="col-span-2 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs tabular-nums"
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
                  className="col-span-2 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setVariantsDraft((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-2 inline-flex justify-center rounded-lg border border-stone-200 bg-white py-1.5 text-stone-500 hover:text-rose-600 cursor-pointer"
                  aria-label="Remove variant"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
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
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-stone-900 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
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
              </div>
            </div>
          ) : null}
          <div className="grid gap-3">
          {products.length === 0 ? (
            <EmptyBox text="No products in this store yet. Click Add Product to publish your first listing." />
          ) : filteredProducts.length === 0 ? (
            <EmptyBox text="No products match your search or filters." />
          ) : (
            filteredProducts.map((prod) => (
              <div
                key={prod.id}
                className="card-lift flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  {prod.images[0] || store.coverUrl ? (
                    <img
                      src={prod.images[0] || store.coverUrl || ''}
                      alt={prod.title}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl object-cover border border-stone-200 shrink-0"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-stone-200 bg-stone-100 text-[11px] font-semibold text-stone-500 shrink-0">
                      {prod.title.slice(0, 2).toUpperCase() || 'PR'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-sm text-stone-900">
                        {prod.title}
                      </span>
                      <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase text-stone-600">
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
                    <p className="truncate text-xs text-stone-500">{prod.subtitle}</p>
                    <div className="mt-1 flex items-center gap-3 text-xs text-stone-600 tabular-nums">
                      <span className="font-semibold text-stone-900">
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
                    className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
                    title="Edit product"
                    aria-label={`Edit ${prod.title}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteProduct(prod.id)}
                    className="rounded-lg p-2 text-stone-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    title="Delete product"
                    aria-label={`Delete ${prod.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateCollection}
            className="flex flex-wrap gap-2 rounded-2xl border border-stone-200 bg-white p-4"
          >
            <input
              required
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              placeholder="Collection title (e.g. Winter Capsule)"
              className="flex-1 min-w-[180px] rounded-lg border border-stone-300 px-3 py-2 text-xs"
            />
            <input
              value={colDesc}
              onChange={(e) => setColDesc(e.target.value)}
              placeholder="Short collection description"
              className="flex-1 min-w-[220px] rounded-lg border border-stone-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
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
                    className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
                  >
                    {isEditing ? (
                      <form onSubmit={(e) => void handleSaveCollection(e, c.id)} className="space-y-3">
                        <input
                          required
                          value={editColTitle}
                          onChange={(e) => setEditColTitle(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium"
                        />
                        <input
                          value={editColDesc}
                          onChange={(e) => setEditColDesc(e.target.value)}
                          placeholder="Description"
                          className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                        />
                        <label className="flex items-center gap-2 text-xs font-medium">
                          <input
                            type="checkbox"
                            checked={editColPublished}
                            onChange={(e) => setEditColPublished(e.target.checked)}
                          />
                          <span>Published on Storefront</span>
                        </label>
                        <div className="space-y-1.5 rounded-xl border border-stone-100 bg-stone-50 p-2.5 max-h-40 overflow-y-auto">
                          <div className="text-[11px] font-semibold text-stone-600">
                            Assign Products ({editColProductIds.length})
                          </div>
                          {products.length === 0 ? (
                            <p className="text-[11px] text-stone-500">Add products first to assign them.</p>
                          ) : (
                            products.map((prod) => {
                              const checked = editColProductIds.includes(prod.id);
                              return (
                                <label key={prod.id} className="flex items-center gap-2 text-xs text-stone-700">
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
                            className="rounded-lg border border-stone-200 px-3 py-1 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingCol}
                            className="rounded-lg bg-stone-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                          >
                            {savingCol ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-stone-900">{c.title}</span>
                            <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                              {assignedCount} {assignedCount === 1 ? 'product' : 'products'}
                            </span>
                            {c.isPublished === false ? (
                              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                Hidden
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-stone-500 mt-0.5">{c.description}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditCollection(c)}
                            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
                            aria-label={`Edit collection ${c.title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCollection(c.id)}
                            className="rounded-lg p-1.5 text-stone-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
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
}: {
  store: StoreDTO;
  customers: StoreCustomerDTO[];
  leads: LeadSubmissionDTO[];
  demoMode: boolean;
  onLeadsChange: (next: LeadSubmissionDTO[]) => void;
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
          <h2 className="text-xl font-semibold text-stone-900">Customers & Inbound Leads</h2>
          <p className="text-xs text-stone-500">
            Track returning buyers and respond to Contact / Lead submissions captured on your storefront.
          </p>
        </div>
        <div className="flex rounded-xl border border-stone-200 bg-white p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('leads')}
            className={`rounded-lg px-3 py-1.5 cursor-pointer ${
              tab === 'leads' ? 'bg-stone-900 text-white' : 'text-stone-600'
            }`}
          >
            Lead Inquiries ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`rounded-lg px-3 py-1.5 cursor-pointer ${
              tab === 'customers' ? 'bg-stone-900 text-white' : 'text-stone-600'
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
              <div key={lead.id} className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-stone-900">{lead.subject}</div>
                    <div className="text-xs text-stone-500">
                      {lead.name} • {lead.email} {lead.phone ? `• ${lead.phone}` : ''} • Source: {lead.sourcePage}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['new', 'contacted', 'converted', 'archived'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyLeadId === lead.id}
                        onClick={() => void updateLead(lead.id, st)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium capitalize disabled:opacity-50 cursor-pointer ${
                          lead.status === st
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="rounded-xl bg-stone-50 p-3 text-xs text-stone-700">{lead.message}</p>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead className="border-b border-stone-200 bg-stone-50 text-stone-500">
              <tr>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Orders</th>
                <th className="px-4 py-3 font-medium">Lifetime Spend</th>
                <th className="px-4 py-3 font-medium">Last Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-stone-900">{c.fullName}</div>
                    <div className="text-stone-500">{c.email}</div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{c.ordersCount}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">
                    {formatMoneyCents(c.lifetimeSpendCents, store.currency)}
                  </td>
                  <td className="px-4 py-3 text-stone-500">
                    {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
        <h2 className="text-xl font-semibold text-stone-900">Discounts &amp; Promo Codes</h2>
        <p className="text-xs text-stone-500">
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
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
      >
        <div className="grid gap-3 sm:grid-cols-5">
          <input
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="CODE (e.g. SAVE20)"
            aria-label="Discount code"
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs font-mono uppercase"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'percentage' | 'fixed')}
            aria-label="Discount type"
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs"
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
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs tabular-nums"
          />
          <input
            type="number"
            value={minOrderDollars}
            onChange={(e) => setMinOrderDollars(e.target.value)}
            placeholder={`Min order (${store.currency})`}
            aria-label="Minimum order amount"
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs tabular-nums"
          />
          <input
            type="number"
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
            placeholder="Usage limit (optional)"
            aria-label="Usage limit"
            title="Leave empty for unlimited redemptions"
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs tabular-nums"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="datetime-local"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            aria-label="Expiry date and time (optional)"
            title="Leave empty for no expiry"
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs text-stone-700"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Internal note (e.g. Weekend flash promo)"
            aria-label="Discount description"
            className="rounded-lg border border-stone-300 px-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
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
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-stone-900 px-2.5 py-0.5 font-mono text-xs font-semibold text-white">
                      {d.code}
                    </span>
                    <span className="text-xs font-medium text-stone-700">
                      {d.type === 'percentage'
                        ? `${d.value}% OFF`
                        : `${formatMoneyCents(d.value, store.currency)} OFF`}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${status.badgeClass}`}>
                      {status.label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    Min order {formatMoneyCents(d.minOrderCents, store.currency)} · Used {d.usedCount}
                    {d.maxUses !== null ? ` of ${d.maxUses}` : '×'} · Expires {formatExpiry(d.expiresAt)}
                  </p>
                  {d.description ? <p className="mt-0.5 text-xs text-stone-400">{d.description}</p> : null}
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
                    className="rounded-lg p-1.5 text-stone-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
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
        <h2 className="text-xl font-semibold text-stone-900">Markets, Shipping & Tax</h2>
        <p className="text-xs text-stone-500">
          Authoritative shipping thresholds and tax basis points calculated during multi-store checkout.
        </p>
      </div>
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-medium">
            <span>Profile Name</span>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Target Region</span>
            <input
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="flex items-center justify-between">
              <span>Flat Shipping Rate (cents)</span>
              <span className="font-mono text-[11px] text-stone-500">
                = {formatMoneyCents(form.flatRateCents, store.currency)}
              </span>
            </span>
            <input
              type="number"
              min={0}
              value={form.flatRateCents}
              onChange={(e) => setForm({ ...form, flatRateCents: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="flex items-center justify-between">
              <span>Free Shipping Threshold (cents)</span>
              <span className="font-mono text-[11px] text-stone-500">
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
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span>Estimated Delivery Window</span>
            <input
              value={form.estimatedDays}
              onChange={(e) => setForm({ ...form, estimatedDays: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="flex items-center justify-between">
              <span>Tax Rate (bps, 100 = 1%)</span>
              <span className="font-mono text-[11px] text-stone-500">
                = {formatTaxBpsPercent(form.taxRateBps)}
              </span>
            </span>
            <input
              type="number"
              min={0}
              max={5000}
              value={form.taxRateBps}
              onChange={(e) => setForm({ ...form, taxRateBps: Math.max(0, Math.min(5000, Number(e.target.value) || 0)) })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums"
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
            className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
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
    <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-xs text-stone-500">
      {text}
    </div>
  );
}
