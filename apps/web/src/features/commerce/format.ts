/**
 * Display formatting for commerce screens.
 *
 * Every money value in the app is an integer number of minor units (cents) and
 * every payable amount is computed by the server; these helpers only decide how
 * a value is rendered, never what it is.
 */

const MONEY_FORMATTERS = new Map<string, Intl.NumberFormat>();

/** Accept only real ISO-4217 style codes so Intl never throws on store data. */
export function normalizeCurrency(currency?: string | null): string {
  const code = (currency ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : 'USD';
}

function formatterFor(currency: string): Intl.NumberFormat {
  const code = normalizeCurrency(currency);
  const cached = MONEY_FORMATTERS.get(code);
  if (cached) return cached;
  // Amounts are always hundredths, so every currency shows two decimals. An
  // unknown-but-well-formed code is printed as its own symbol ("XYZ 10.00")
  // rather than being silently shown as another currency.
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  MONEY_FORMATTERS.set(code, formatter);
  return formatter;
}

/** `123456` -> "$1,234.56" (the currency code picks the symbol). */
export function formatMoney(cents: number, currency?: string | null): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  return formatterFor(normalizeCurrency(currency)).format(safe / 100);
}

/** Signed amount for discount rows: `-1250` -> "-$12.50". */
export function formatSignedMoney(cents: number, currency?: string | null): string {
  const text = formatMoney(Math.abs(cents), currency);
  if (cents === 0) return text;
  return cents < 0 ? `-${text}` : `+${text}`;
}

const DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
});

function toDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** ISO timestamp -> "Dec 4, 2026"; unparseable input is returned unchanged. */
export function formatDate(value: string): string {
  const date = toDate(value);
  return date ? DATE_FORMATTER.format(date) : value;
}

/** ISO timestamp -> "Dec 4, 2026, 3:45 PM". */
export function formatDateTime(value: string): string {
  const date = toDate(value);
  return date ? DATETIME_FORMATTER.format(date) : value;
}

/** Whole-number percentage saved versus the compare-at price, never negative. */
export function percentOff(priceCents: number, compareAtCents: number | null | undefined): number {
  if (!compareAtCents || compareAtCents <= 0 || priceCents >= compareAtCents) return 0;
  return Math.round((1 - priceCents / compareAtCents) * 100);
}

/** "7" -> "7 items", "1" -> "1 item". */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Stable, readable order reference for compact badges; short numbers stay whole. */
export function shortOrderNumber(orderNumber: string): string {
  return orderNumber.length > 20 ? `…${orderNumber.slice(-12)}` : orderNumber;
}
