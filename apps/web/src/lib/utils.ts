/** Small shared formatting helpers. Money is stored in cents (shared contract). */

export function formatCents(cents: number, currency = 'USD'): string {
  const safeCurrency = currency && currency.trim().length === 3 ? currency.trim().toUpperCase() : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCurrency,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
  }
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** Deterministic muted placeholder tone per store/product id while no image exists. */
export function surfaceToneFor(seed: string): string {
  // Static deep tones only: ink/pine/pine-strong flip to light values under the dark
  // palette, which would strand white placeholder text. Every tone here holds white
  // text above 4.5:1 in both modes.
  const tones = ['bg-moss', 'bg-clay', 'bg-zinc-800', 'bg-zinc-900'];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return tones[hash % tones.length] ?? 'bg-pine';
}

export function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

/** Human label for a fulfillment type. */
export function fulfillmentLabel(t: 'physical' | 'digital' | 'service'): string {
  return t === 'physical' ? 'Physical' : t === 'digital' ? 'Digital download' : 'Bookable service';
}

/** Human label for order status enum values. */
export function orderStatusLabel(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
