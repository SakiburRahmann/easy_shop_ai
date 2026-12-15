'use client';

import type { ReactNode } from 'react';
import { CalendarClock, Download, Truck } from 'lucide-react';
import type { FulfillmentType, OrderDTO } from '@easyshop/shared';
import { formatMoney, formatSignedMoney, formatDateTime } from '../format';
import { ORDER_STATUS_META, buildTrackedTimeline, type OrderStatusEvent } from '../order-status';
import { formatServiceSlot, type ServiceSlotLike } from '../checkout-rules';
import { Badge } from './primitives';

export const FULFILMENT_LABELS: Record<FulfillmentType, string> = {
  physical: 'Physical',
  digital: 'Digital download',
  service: 'Bookable service',
};

export const FULFILMENT_HINTS: Record<FulfillmentType, string> = {
  physical: 'Ships to your address',
  digital: 'Instant download after payment',
  service: 'Booked for a date and time',
};

export function FulfilmentBadge({ type }: { type: string }) {
  const known: FulfillmentType = type === 'digital' || type === 'service' ? type : 'physical';
  const Icon = known === 'digital' ? Download : known === 'service' ? CalendarClock : Truck;
  return (
    <Badge tone="neutral">
      <Icon className="h-3 w-3" />
      {FULFILMENT_LABELS[known]}
    </Badge>
  );
}

export function OrderStatusBadge({ status }: { status: string }) {
  const meta = ORDER_STATUS_META[status as keyof typeof ORDER_STATUS_META] ?? ORDER_STATUS_META.pending;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/** Vertical stepper for the order page; empty when the order left the timeline. */
export function OrderTimeline({
  order,
  history,
}: {
  order: OrderDTO;
  history?: OrderStatusEvent[];
}) {
  const hasPhysicalItems = order.items.some((item) => item.fulfillmentType === 'physical');
  const entries = buildTrackedTimeline(order.status, order.createdAt, history, hasPhysicalItems);
  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-white p-5 text-sm text-zinc-600">
        {ORDER_STATUS_META[order.status]?.description ?? ''}
      </p>
    );
  }
  return (
    <ol className="space-y-0 rounded-lg border border-zinc-200 bg-white p-5">
      {entries.map((entry, index) => {
        const isLast = index === entries.length - 1;
        const state =
          entry.state === 'done' ? 'bg-ink text-white' : entry.state === 'current' ? 'bg-white text-zinc-900 ring-2 ring-ink' : 'bg-white text-zinc-500 ring-1 ring-zinc-300';
        return (
          <li key={`${entry.key}-${index}`} className="relative flex gap-4 pb-6 last:pb-0">
            {!isLast ? <span className="absolute left-3 top-7 h-full w-px bg-zinc-200" aria-hidden /> : null}
            <span className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${state}`}>{index + 1}</span>
            <div className="pt-0.5">
              <p className={`text-sm font-medium ${entry.state === 'todo' ? 'text-zinc-500' : 'text-zinc-900'}`}>{entry.label}</p>
              {entry.at ? (
                <p className="text-xs text-zinc-500">{formatDateTime(entry.at)}</p>
              ) : entry.state === 'current' ? (
                <p className="text-xs text-zinc-500">Current status</p>
              ) : null}
              {entry.note ? <p className="mt-0.5 text-xs text-zinc-600">{entry.note}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderTotals({ order, className = '' }: { order: OrderDTO; className?: string }) {
  const currency = (order as { currency?: string | null; storeCurrency?: string | null }).currency ?? (order as { storeCurrency?: string | null }).storeCurrency ?? undefined;
  const rows: Array<{ label: string; cents: number; strong?: boolean; signed?: boolean }> = [
    { label: 'Subtotal', cents: order.subtotalCents },
    ...(order.discountCents > 0
      ? [{ label: order.discountCode ? `Discount (${order.discountCode})` : 'Discount', cents: -order.discountCents, signed: true }]
      : []),
    { label: 'Shipping', cents: order.shippingCents },
    ...(order.taxCents > 0 ? [{ label: 'Tax', cents: order.taxCents }] : []),
    { label: 'Total', cents: order.totalCents, strong: true },
  ];
  return (
    <dl className={`space-y-2 text-sm ${className}`}>
      {rows.map((row) => (
        <div key={row.label} className={`flex items-center justify-between gap-4 ${row.strong ? 'border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900' : 'text-zinc-600'}`}>
          <dt>{row.label}</dt>
          <dd className="tabular-nums">{row.signed ? formatSignedMoney(row.cents, currency) : formatMoney(row.cents, currency)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ServiceSlotLine({ slot }: { slot: Record<string, unknown> | null | undefined }) {
  const text = formatServiceSlot(slot as ServiceSlotLike | null);
  if (!text) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-zinc-500">
      <CalendarClock className="h-3.5 w-3.5" />
      {text}
    </p>
  );
}

export function OrderActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}
