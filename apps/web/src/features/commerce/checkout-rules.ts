import { AddressSchema } from '@easyshop/shared';

/**
 * Client-side validation for checkout. It mirrors the server's Zod schemas so
 * the shopper gets field-level messages before the round trip; the Worker
 * re-validates everything and remains the only authority on prices and totals.
 */

export interface Address {
  id?: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export type FieldErrors = Record<string, string>;

export const EMPTY_ADDRESS: Address = {
  label: 'Home',
  recipientName: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postalCode: '',
  country: '',
  isDefault: false,
};

const ADDRESS_MESSAGES: Record<string, string> = {
  label: 'Give this address a short label.',
  recipientName: 'Enter the full name of the person receiving the order.',
  phone: 'Enter a phone number the carrier can reach (at least 4 digits).',
  line1: 'Enter the street address.',
  line2: 'The second address line is too long.',
  city: 'Enter the city.',
  state: 'The state or region is too long.',
  postalCode: 'Enter the postal code.',
  country: 'Enter the country.',
};

/** Validate with the shared schema and return at most one message per field. */
export function validateAddress(input: Partial<Address>): FieldErrors {
  const result = AddressSchema.safeParse(input);
  if (result.success) return {};
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field !== 'string' || errors[field]) continue;
    errors[field] = ADDRESS_MESSAGES[field] ?? 'This field is invalid.';
  }
  return errors;
}

/** Run the shared schema's defaults (label, isDefault) or return null. */
export function parseAddress(input: Partial<Address>): Address | null {
  const result = AddressSchema.safeParse(input);
  return result.success ? (result.data as Address) : null;
}

export function formatAddressLines(address: Address | null | undefined): string[] {
  if (!address) return [];
  const region = [address.state, address.city].filter(Boolean).join(', ');
  return [
    address.recipientName,
    address.line1,
    ...(address.line2 ? [address.line2] : []),
    [region, address.postalCode].filter(Boolean).join(' '),
    address.country,
    address.phone,
  ].filter((line): line is string => Boolean(line && line.trim()));
}

// ---------------------------------------------------------------------------
// Fulfilment rules
// ---------------------------------------------------------------------------

export interface FulfilmentLike {
  id?: string;
  fulfillmentType?: string | null;
  serviceSlot?: unknown;
}

/** A shipping address is needed only when at least one physical item ships. */
export function needsShippingAddress(items: ReadonlyArray<FulfilmentLike>): boolean {
  return items.some((item) => item.fulfillmentType === 'physical');
}

/** Only some kinds of products need an address at all. */
export function needsContactOnly(items: ReadonlyArray<FulfilmentLike>): boolean {
  return items.length > 0 && !needsShippingAddress(items);
}

function hasSlot(slot: unknown): boolean {
  return typeof slot === 'object' && slot !== null;
}

/** Bookable services must carry the chosen date and time before checkout. */
export function itemsMissingServiceSlot(items: ReadonlyArray<FulfilmentLike>): string[] {
  return items
    .filter((item) => item.fulfillmentType === 'service' && !hasSlot(item.serviceSlot))
    .map((item) => item.id ?? '')
    .filter(Boolean);
}

export interface ServiceSlotLike {
  dayOfWeek?: number;
  date?: string;
  startTime: string;
  endTime: string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Dec 10, 2026 · 10:00 – 11:00" for a booked slot; '' when there is none. */
export function formatServiceSlot(slot: ServiceSlotLike | null | undefined): string {
  if (!slot || typeof slot !== 'object') return '';
  const parts: string[] = [];
  if (typeof slot.date === 'string' && slot.date) {
    const date = new Date(`${slot.date}T12:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      parts.push(
        date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
      );
    } else {
      parts.push(slot.date);
    }
  } else if (typeof slot.dayOfWeek === 'number' && WEEKDAYS[slot.dayOfWeek]) {
    parts.push(`${WEEKDAYS[slot.dayOfWeek]}days`);
  }
  const start = typeof slot.startTime === 'string' ? slot.startTime : '';
  const end = typeof slot.endTime === 'string' ? slot.endTime : '';
  if (start && end) parts.push(`${start} – ${end}`);
  else if (start) parts.push(start);
  return parts.join(' · ');
}

// ---------------------------------------------------------------------------
// Simulated card
// ---------------------------------------------------------------------------

/** "10:00" plus 90 minutes -> "11:30"; other formats are returned unchanged. */
export function addMinutesToTime(time: string, minutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return time;
  const total = (Number(match[1]) * 60 + Number(match[2]) + Math.round(minutes)) % 1440;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/** Today's date in the shopper's local time zone, as YYYY-MM-DD. */
export function todayIsoDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface CardInput {
  number: string;
  holderName: string;
  expiry: string;
  cvc: string;
}

export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '');
}

/** Luhn checksum, so the simulated form behaves like a real payment form. */
export function luhnValid(raw: string): boolean {
  const digits = digitsOnly(raw);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let doubleIt = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const digit = digits.charCodeAt(index) - 48;
    if (digit < 0 || digit > 9) return false;
    let value = digit;
    if (doubleIt) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    doubleIt = !doubleIt;
  }
  return sum % 10 === 0;
}

/** "4242424242424242" -> "4242 4242 4242 4242" while typing. */
export function formatCardNumber(raw: string): string {
  return digitsOnly(raw).slice(0, 19).replace(/(.{4})/g, '$1 ').trim();
}

export function cardBrand(raw: string): 'visa' | 'mastercard' | 'amex' | 'other' {
  const digits = digitsOnly(raw);
  if (digits.startsWith('4')) return 'visa';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  return 'other';
}

function parseExpiry(raw: string): { month: number; year: number } | null {
  const match = /^(0[1-9]|1[0-2])\s*\/?\s*(\d{2}|\d{4})$/.exec(raw.trim());
  if (!match) return null;
  const month = Number(match[1]);
  const yearPart = match[2] ?? '';
  const year = yearPart.length === 2 ? 2000 + Number(yearPart) : Number(yearPart);
  return { month, year };
}

export function isExpiryInFuture(raw: string, now = new Date()): boolean {
  const parsed = parseExpiry(raw);
  if (!parsed) return false;
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  return parsed.year > currentYear || (parsed.year === currentYear && parsed.month >= currentMonth);
}

export function validateCard(card: CardInput, now = new Date()): FieldErrors {
  const errors: FieldErrors = {};
  if (!luhnValid(card.number)) {
    errors.number = 'Enter a valid test card number, for example 4242 4242 4242 4242.';
  }
  if (!card.holderName.trim()) {
    errors.holderName = 'Enter the name on the card.';
  }
  if (!parseExpiry(card.expiry)) {
    errors.expiry = 'Use MM/YY.';
  } else if (!isExpiryInFuture(card.expiry, now)) {
    errors.expiry = 'This card has expired.';
  }
  const cvcLength = cardBrand(card.number) === 'amex' ? 4 : 3;
  if (digitsOnly(card.cvc).length !== cvcLength) {
    errors.cvc = `Enter the ${cvcLength}-digit security code.`;
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Idempotency
// ---------------------------------------------------------------------------

/**
 * One key per checkout attempt. The same key is reused when the shopper retries
 * after a network error, so the server's idempotency constraint turns a
 * retried request into the same orders instead of duplicates.
 */
export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export const TEST_CARD_NUMBER = '4242424242424242';
