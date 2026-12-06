'use client';

import { useState } from 'react';
import type { Address, FieldErrors } from '../checkout-rules';
import { EMPTY_ADDRESS, formatAddressLines, parseAddress, validateAddress } from '../checkout-rules';
import { Button, Field, Input } from './primitives';

const COUNTRY_SUGGESTIONS = [
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Germany',
  'France',
  'Netherlands',
  'Spain',
  'Italy',
  'India',
  'Bangladesh',
  'Singapore',
  'United Arab Emirates',
  'Japan',
  'Brazil',
];

export interface AddressFormProps {
  /** Existing address to edit; a new one when omitted. */
  initial?: Partial<Address> | null;
  submitLabel?: string;
  cancelLabel?: string;
  /** Hide the "use as default" switch (checkout manages defaults separately). */
  showDefaultToggle?: boolean;
  /** Validation errors raised outside the form (for example by "Place order"). */
  forcedErrors?: FieldErrors;
  onSubmit: (address: Address) => Promise<void> | void;
  onDraftChange?: (partial: Partial<Address>) => void;
  onCancel?: () => void;
}

export function AddressForm({ initial, submitLabel = 'Save address', cancelLabel = 'Cancel', showDefaultToggle = true, forcedErrors, onSubmit, onDraftChange, onCancel }: AddressFormProps) {
  const [form, setForm] = useState<Partial<Address>>({ ...EMPTY_ADDRESS, ...initial });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The form's own errors win over externally forced ones for the same field.
  const shown: FieldErrors = { ...forcedErrors, ...errors };

  function update<K extends keyof Address>(key: K, value: Address[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      onDraftChange?.(next);
      return next;
    });
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const fieldErrors = validateAddress(form);
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }
    const address = parseAddress(form);
    if (!address) {
      setFailure('Please review the address and try again.');
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      await onSubmit(address);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The address could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Label" htmlFor="address-label">
          <Input id="address-label" value={form.label ?? ''} maxLength={60} onChange={(e) => update('label', e.target.value)} invalid={Boolean(shown.label)} />
        </Field>
        <Field label="Full name" htmlFor="address-name" error={shown.recipientName}>
          <Input id="address-name" autoComplete="name" value={form.recipientName ?? ''} onChange={(e) => update('recipientName', e.target.value)} invalid={Boolean(shown.recipientName)} />
        </Field>
        <Field label="Phone" htmlFor="address-phone" error={shown.phone}>
          <Input id="address-phone" type="tel" autoComplete="tel" value={form.phone ?? ''} onChange={(e) => update('phone', e.target.value)} invalid={Boolean(shown.phone)} />
        </Field>
        <Field label="Country" htmlFor="address-country" error={shown.country}>
          <Input id="address-country" list="address-country-list" autoComplete="country-name" value={form.country ?? ''} onChange={(e) => update('country', e.target.value)} invalid={Boolean(shown.country)} />
          <datalist id="address-country-list">
            {COUNTRY_SUGGESTIONS.map((country) => (
              <option key={country} value={country} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label="Street address" htmlFor="address-line1" error={shown.line1}>
        <Input id="address-line1" autoComplete="address-line1" value={form.line1 ?? ''} onChange={(e) => update('line1', e.target.value)} invalid={Boolean(shown.line1)} />
      </Field>
      <Field label="Apartment, suite, etc. (optional)" htmlFor="address-line2" error={shown.line2}>
        <Input id="address-line2" autoComplete="address-line2" value={form.line2 ?? ''} onChange={(e) => update('line2', e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="City" htmlFor="address-city" error={shown.city}>
          <Input id="address-city" autoComplete="address-level2" value={form.city ?? ''} onChange={(e) => update('city', e.target.value)} invalid={Boolean(shown.city)} />
        </Field>
        <Field label="State / region" htmlFor="address-state" error={shown.state}>
          <Input id="address-state" autoComplete="address-level1" value={form.state ?? ''} onChange={(e) => update('state', e.target.value)} />
        </Field>
        <Field label="Postal code" htmlFor="address-postal" error={shown.postalCode}>
          <Input id="address-postal" autoComplete="postal-code" value={form.postalCode ?? ''} onChange={(e) => update('postalCode', e.target.value)} invalid={Boolean(shown.postalCode)} />
        </Field>
      </div>
      {showDefaultToggle ? (
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" className="h-4 w-4 rounded border-stone-300 accent-stone-900" checked={Boolean(form.isDefault)} onChange={(e) => update('isDefault', e.target.checked)} />
          Use as my default address
        </label>
      ) : null}
      {initial ? (
        <p className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">Current: {formatAddressLines(parseAddress(initial)).join(' · ') || 'not completed yet'}</p>
      ) : null}
      {failure ? (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
