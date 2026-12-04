/** Small shared formatting helpers. Money is stored in cents (shared contract). */

export function formatCents(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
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

/** Deterministic gradient per store/product id for placeholder art before uploads exist. */
export function gradientFor(seed: string): string {
  const palettes = [
    'from-indigo-500 to-purple-500',
    'from-rose-500 to-orange-400',
    'from-sky-500 to-emerald-400',
    'from-amber-500 to-pink-500',
    'from-cyan-500 to-blue-600',
    'from-violet-500 to-fuchsia-500',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palettes[hash % palettes.length] ?? 'from-indigo-500 to-purple-500';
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
