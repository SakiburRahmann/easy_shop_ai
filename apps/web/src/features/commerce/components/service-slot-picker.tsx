'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarClock, Loader2 } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import { apiGet } from '@/lib/api-client';
import { errorMessage } from '../api';
import { addMinutesToTime, formatServiceSlot, todayIsoDate } from '../checkout-rules';
import { Button, Field, Input, Select } from './primitives';

export interface CartServiceSlot {
  date?: string;
  dayOfWeek?: number;
  startTime: string;
  endTime: string;
  available: boolean;
}

/**
 * Lets a shopper pick the date and time for a bookable service. The store can
 * publish fixed slots on the product; when it has not, the shopper chooses any
 * date and start time and the end time follows from the service duration.
 */
export function ServiceSlotPicker({
  productId,
  durationMins = 60,
  selected,
  onConfirm,
  busy = false,
}: {
  productId: string;
  durationMins?: number;
  selected: CartServiceSlot | null;
  onConfirm: (slot: CartServiceSlot) => Promise<void> | void;
  busy?: boolean;
}) {
  const [product, setProduct] = useState<ProductDTO | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<CartServiceSlot | null>(selected);
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // The product route answers `{ product, store, variants, … }`.
    void apiGet<{ product?: ProductDTO } | ProductDTO>(`/products/${encodeURIComponent(productId)}`)
      .then(({ data }) => {
        if (!cancelled && data) {
          const next = data && 'product' in data && data.product ? data.product : (data as ProductDTO);
          setProduct(next);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(errorMessage(err, 'Could not load the available times.'));
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const slots = useMemo(
    () =>
      (product?.serviceSlots ?? [])
        .map((slot) => slot as ProductDTO['serviceSlots'][number] & { dayOfWeek?: number })
        .filter((slot) => slot.available !== false),
    [product],
  );

  const duration = product?.serviceDurationMins ?? durationMins;

  async function confirmCustom() {
    if (!date || !startTime) {
      setFormError('Choose a date and a start time.');
      return;
    }
    if (date < todayIsoDate()) {
      setFormError('Choose today or a later date.');
      return;
    }
    setFormError(null);
    const slot: CartServiceSlot = { date, startTime, endTime: addMinutesToTime(startTime, duration), available: true };
    setPicked(slot);
    await onConfirm(slot);
  }

  let body: ReactNode;
  if (loadError) {
    body = (
      <div>
        <p className="text-sm text-red-700">{loadError} You can still pick a time below.</p>
        {customForm()}
      </div>
    );
  } else if (!product) {
    body = (
      <p className="flex items-center gap-2 text-sm text-zinc-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading available times…
      </p>
    );
  } else if (slots.length > 0) {
    body = (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {slots.map((slot) => {
          const key = `${slot.date ?? slot.dayOfWeek ?? 'any'}-${slot.startTime}`;
          const active = Boolean(picked && formatServiceSlot(picked) === formatServiceSlot(slot));
          const dayLabel = formatServiceSlot({ date: slot.date, dayOfWeek: slot.dayOfWeek, startTime: '', endTime: '' });
          return (
            <button
              key={key}
              type="button"
              disabled={busy}
              onClick={() => {
                const next: CartServiceSlot = {
                  date: slot.date,
                  dayOfWeek: slot.dayOfWeek,
                  startTime: slot.startTime,
                  endTime: slot.endTime,
                  available: true,
                };
                setPicked(next);
                void onConfirm(next);
              }}
              aria-pressed={active}
              className={`btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-lg border px-3 py-2 text-left text-xs transition disabled:pointer-events-none disabled:opacity-50 ${
                active ? 'border-ink bg-ink text-white' : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-500'
              }`}
            >
              {dayLabel ? <span className="block font-medium">{dayLabel}</span> : null}
              <span className="block tabular-nums">
                {slot.startTime} – {slot.endTime}
              </span>
            </button>
          );
        })}
      </div>
    );
  } else {
    body = customForm();
  }

  function customForm() {
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr]">
          <Field label="Date">
            <Input type="date" min={todayIsoDate()} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Start time">
            <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </Field>
          <Field label="End time">
            <Input value={startTime ? addMinutesToTime(startTime, duration) : ''} readOnly aria-readonly />
          </Field>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={() => void confirmCustom()} loading={busy}>
          Use this time
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <p className="mb-3 flex items-center gap-2 text-sm font-medium text-zinc-900">
        <CalendarClock className="h-4 w-4" />
        {selected ? `Booked: ${formatServiceSlot(selected)}` : 'Choose a date and time'}
      </p>
      {body}
      {formError ? (
        <p className="mt-3 text-xs text-red-600" role="alert">
          {formError}
        </p>
      ) : null}
      {slots.length === 0 && !loadError && product ? (
        <p className="mt-3 text-xs text-zinc-500">This service takes about {duration} minutes. The store confirms the exact time if needed.</p>
      ) : null}
    </div>
  );
}

export function ServiceDurationSelect({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  return (
    <Select value={String(value)} onChange={(e) => onChange(Number(e.target.value))} aria-label="Service duration">
      {[30, 45, 60, 90, 120, 180].map((minutes) => (
        <option key={minutes} value={minutes}>
          {minutes} minutes
        </option>
      ))}
    </Select>
  );
}
