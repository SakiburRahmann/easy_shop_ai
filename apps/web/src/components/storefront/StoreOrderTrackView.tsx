'use client';

import React, { useState } from 'react';
import { AlertCircle, PackageSearch, Truck } from 'lucide-react';
import type { StoreDTO } from '@easyshop/shared';
import {
  ORDER_STATUS_DESCRIPTION,
  ORDER_STATUS_LABEL,
  isKnownOrderStatus,
  orderTimeline,
  type OrderStatus,
} from '@easyshop/shared';
import type { StoreTrackOrder } from '@/lib/studio-api';
import { ApiClientError } from '@/lib/api-client';
import { formatMoney } from '@/features/commerce/format';

/**
 * The storefront order-tracking page (2026-12-23 — the 09:28Z directive's
 * customer-accounts "order tracking" bullet, the storefront face). Modeled on
 * WooCommerce's order-tracking page and Shopify's order status lookup: the
 * shopper proves the order-number + billing-email pair, the route performs
 * the fetch (single-source SEO like the blog slot), this component renders.
 *
 * Honesty rules (same class as the blog/business-info work):
 *  - only API-returned data is rendered — a miss renders the constant 404
 *    message, never a fabricated status; the email is never echoed back.
 *  - demo storefronts show an honest notice: demo stores have no real
 *    orders, so the lookup does not pretend to run.
 *  - the fulfilment tracker reuses the shared ARCH-04 order lifecycle, so
 *    the storefront tracker never disagrees with the signed-in order detail.
 *  - unknown runtime statuses keep the honest raw badge instead of a tracker
 *    that lies (same rule as orderListProgress).
 */

const DATE_FMT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

function formatDay(raw?: string | null): string {
  if (!raw) return '';
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? '' : DATE_FMT.format(ms);
}

function money(cents: number, currency?: string | null): string {
  return formatMoney(cents, currency);
}

function statusLabel(status: string): string {
  return isKnownOrderStatus(status) ? ORDER_STATUS_LABEL[status] : status;
}

function statusDescription(status: string): string | null {
  return isKnownOrderStatus(status) ? ORDER_STATUS_DESCRIPTION[status] : null;
}

interface TrackViewProps {
  store: StoreDTO;
  accentColor: string;
  displayFont: string;
  demoMode: boolean;
  onLookup: (orderNumber: string, email: string) => Promise<StoreTrackOrder>;
}

export function StoreOrderTrackView({ store, accentColor, displayFont, demoMode, onLookup }: TrackViewProps) {
  const [orderNumber, setOrderNumber] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [result, setResult] = useState<StoreTrackOrder | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setErrorText(null);
    setResult(null);
    setLoading(true);
    try {
      const order = await onLookup(orderNumber, email);
      setResult(order);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 429) {
        setErrorText('Too many attempts — please wait a minute and try again.');
      } else if (err instanceof ApiClientError && err.status === 404) {
        setErrorText(err.message);
      } else {
        setErrorText('Could not check that order right now. Please try again in a moment.');
      }
    } finally {
      setLoading(false);
    }
  };

  const knownStatus = result ? isKnownOrderStatus(result.status) : false;
  const hasPhysicalItems = result ? result.items.some((item) => item.fulfillmentType === 'physical') : true;
  const steps = result && knownStatus ? orderTimeline(result.status as OrderStatus, hasPhysicalItems) : [];

  return (
    <section
      className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6"
      aria-labelledby="track-order-heading"
    >
      <div className="flex items-center gap-3">
        <span
          className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
          style={{ backgroundColor: accentColor }}
        >
          <PackageSearch className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1
            id="track-order-heading"
            className="text-2xl font-semibold text-zinc-900"
            style={{ fontFamily: `"${displayFont}", Georgia, serif` }}
          >
            Track your order
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            {store.name} — check status with your order number and the email you paid with.
          </p>
        </div>
      </div>

      {demoMode ? (
        <div className="mt-8 rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-sm text-zinc-700">
          This is a demo storefront. Order tracking is available on live stores — place an order
          from this shop, then return here with your order number and email.
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="mt-8 space-y-4" noValidate>
            <div>
              <label htmlFor="track-order-number" className="block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Order number
              </label>
              <input
                id="track-order-number"
                name="orderNumber"
                type="text"
                autoComplete="off"
                required
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="ES-YYMMDD-XXXXXX"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-500"
              />
            </div>
            <div>
              <label htmlFor="track-email" className="block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Email used at checkout
              </label>
              <input
                id="track-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              style={{ backgroundColor: accentColor }}
            >
              {loading ? 'Checking…' : 'Track order'}
            </button>
          </form>

          {errorText ? (
            <div
              role="alert"
              className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorText}</span>
            </div>
          ) : null}

          {result ? (
            <article role="status" className="mt-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-zinc-900">
                    Order {result.orderNumber}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Placed {formatDay(result.placedAt) || '—'}
                  </p>
                </div>
                <span
                  className="rounded-full px-3 py-1 text-xs font-semibold"
                  style={{ backgroundColor: `${accentColor}1A`, color: accentColor }}
                >
                  {statusLabel(result.status)}
                </span>
              </div>

              {statusDescription(result.status) ? (
                <p className="mt-3 text-sm text-zinc-600">{statusDescription(result.status)}</p>
              ) : null}

              {steps.length > 0 ? (
                <ol className="mt-6 space-y-3" aria-label="Fulfilment progress">
                  {steps.map((step) => (
                    <li key={step.key} className="flex items-center gap-3 text-sm">
                      {step.state === 'todo' ? (
                        <span className="h-5 w-5 rounded-full border border-zinc-300 bg-white" aria-hidden="true" />
                      ) : (
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: accentColor }}
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 20 20" fill="none" className="h-3 w-3" aria-hidden="true">
                            <path d="M5 10.5l3.2 3.2L15 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      )}
                      <span className={step.state === 'todo' ? 'text-zinc-500' : 'font-medium text-zinc-900'}>
                        {step.label}
                      </span>
                      {step.state === 'current' ? (
                        <span className="text-xs text-zinc-400">current step</span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : null}

              {result.trackingNumber ? (
                <div className="mt-5 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                  <Truck className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Tracking number: <span className="font-medium">{result.trackingNumber}</span>
                  </span>
                </div>
              ) : null}

              <div className="mt-6 border-t border-zinc-100 pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Items</h3>
                <ul className="mt-3 space-y-2.5">
                  {result.items.map((item, index) => (
                    <li key={`${item.title}-${index}`} className="flex items-baseline justify-between gap-4 text-sm">
                      <span className="text-zinc-800">
                        {item.title}
                        {item.variantTitle ? (
                          <span className="text-zinc-500"> — {item.variantTitle}</span>
                        ) : null}
                        <span className="text-zinc-400"> × {item.quantity}</span>
                      </span>
                      <span className="shrink-0 text-zinc-700">
                        {money(item.lineTotalCents, store.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-sm font-semibold text-zinc-900">
                  <span>Total</span>
                  <span>{money(result.totalCents, store.currency)}</span>
                </div>
              </div>

              {result.timeline.length > 0 ? (
                <div className="mt-6 border-t border-zinc-100 pt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Status history</h3>
                  <ol className="mt-3 space-y-2">
                    {result.timeline.map((event, index) => (
                      <li key={`${event.toStatus}-${index}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                        <span className="font-medium text-zinc-800">{statusLabel(event.toStatus)}</span>
                        <span className="text-xs text-zinc-400">{formatDay(event.createdAt)}</span>
                        {event.note ? <span className="basis-full text-xs text-zinc-500">{event.note}</span> : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}

              <p className="mt-6 text-xs text-zinc-400">
                Questions about this order? Contact {store.name} directly — the store's contact
                channels are on the storefront.
              </p>
            </article>
          ) : null}
        </>
      )}
    </section>
  );
}
