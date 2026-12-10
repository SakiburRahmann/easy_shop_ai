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

/** Deterministic muted placeholder art per store/product id while no upload exists (DESIGN.md). */
/**
 * Matte editorial fallback surfaces (Ink, Stone, Slate, Teal) used when a
 * product or store image is missing/failed — avoids synthetic rainbow gradients
 * per DESIGN_LANGUAGE.md (`DES-09`).
 */
export function surfaceToneFor(seed: string): string {
  const tones = [
    'bg-zinc-800',
    'bg-stone-800',
    'bg-slate-800',
    'bg-teal-900',
    'bg-zinc-700',
    'bg-stone-700',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return tones[hash % tones.length] ?? 'bg-zinc-800';
}

export function gradientFor(seed: string): string {
  // "Ink & Teal" system: quiet studio-neutral tones with white overlay text kept
  // readable — replaces the loud random purple/orange/cyan gradients that read
  // as AI slop. Still deterministic per seed so lists stay visually varied.
  const palettes = [
    'from-zinc-700 to-zinc-800',
    'from-stone-600 to-stone-700',
    'from-slate-600 to-slate-700',
    'from-teal-800 to-teal-900',
    'from-zinc-600 to-zinc-700',
    'from-stone-700 to-stone-800',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palettes[hash % palettes.length] ?? 'from-zinc-700 to-zinc-800';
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
