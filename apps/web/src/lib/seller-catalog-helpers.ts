export interface WholesaleTierDraft {
  minQty: string;
  unitPriceDollars: string;
}

export interface ProductVariantDraft {
  id?: string;
  title: string;
  sku: string;
  priceDollars: string;
  stockQty: string;
  isDefault: boolean;
}

export interface ServiceSlotDraft {
  date: string;
  startTime: string;
  endTime: string;
  available: boolean;
}

export function upcomingDateIso(daysAhead = 3): string {
  const safeDays = Math.max(0, Math.round(daysAhead));
  return new Date(Date.now() + safeDays * 86_400_000).toISOString().slice(0, 10);
}

export function centsToDollarInput(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return '';
  return (cents / 100).toFixed(2);
}

export function parseDollarsToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function parseWholesaleTiersDraft(
  rows: WholesaleTierDraft[]
): { tiers: Array<{ minQty: number; unitPriceCents: number }>; error?: string } {
  const seen = new Map<number, number>();
  for (const row of rows) {
    const qtyRaw = row.minQty.trim();
    const priceRaw = row.unitPriceDollars.trim();
    if (!qtyRaw && !priceRaw) continue;

    const minQty = Math.round(Number(qtyRaw));
    const unitPriceCents = parseDollarsToCents(priceRaw);
    if (!Number.isFinite(minQty) || minQty < 2) {
      return { tiers: [], error: 'Each wholesale tier must have a minimum quantity of at least 2.' };
    }
    if (unitPriceCents == null || unitPriceCents <= 0) {
      return { tiers: [], error: 'Each wholesale tier must have a valid positive unit price.' };
    }
    seen.set(minQty, unitPriceCents);
  }

  const tiers = Array.from(seen.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(0, 10)
    .map(([minQty, unitPriceCents]) => ({ minQty, unitPriceCents }));
  return { tiers };
}

export function parseVariantsDraft(
  rows: ProductVariantDraft[],
  fallbackPriceCents: number
): {
  variants: Array<{
    id?: string;
    title: string;
    sku?: string;
    priceCents: number;
    stockQty: number;
    options: Record<string, string>;
    isDefault: boolean;
  }>;
  error?: string;
} {
  const cleaned: Array<{
    id?: string;
    title: string;
    sku?: string;
    priceCents: number;
    stockQty: number;
    options: Record<string, string>;
    isDefault: boolean;
  }> = [];

  for (const row of rows) {
    const title = row.title.trim();
    if (!title && !row.sku.trim() && !row.priceDollars.trim()) continue;
    if (!title) {
      return { variants: [], error: 'Every variant row needs a name (e.g. "Obsidian / Large").' };
    }
    const parsedPrice = row.priceDollars.trim() ? parseDollarsToCents(row.priceDollars) : fallbackPriceCents;
    if (parsedPrice == null) {
      return { variants: [], error: `Variant "${title}" has an invalid price.` };
    }
    const stock = Math.max(0, Math.round(Number(row.stockQty || '0')));
    if (!Number.isFinite(stock)) {
      return { variants: [], error: `Variant "${title}" has an invalid stock quantity.` };
    }
    cleaned.push({
      ...(row.id ? { id: row.id } : {}),
      title: title.slice(0, 100),
      ...(row.sku.trim() ? { sku: row.sku.trim().slice(0, 80) } : {}),
      priceCents: parsedPrice,
      stockQty: stock,
      options: { option: title.slice(0, 100) },
      isDefault: Boolean(row.isDefault),
    });
  }

  if (cleaned.length > 0 && !cleaned.some((v) => v.isDefault)) {
    cleaned[0]!.isDefault = true;
  } else if (cleaned.length > 0) {
    let found = false;
    for (const v of cleaned) {
      if (v.isDefault && !found) {
        found = true;
      } else {
        v.isDefault = false;
      }
    }
  }

  return { variants: cleaned.slice(0, 50) };
}

export function parseServiceSlotsDraft(
  rows: ServiceSlotDraft[]
): {
  slots: Array<{ date?: string; startTime: string; endTime: string; available: boolean }>;
  error?: string;
} {
  const slots: Array<{ date?: string; startTime: string; endTime: string; available: boolean }> = [];
  for (const row of rows) {
    const date = row.date.trim();
    const startTime = row.startTime.trim();
    const endTime = row.endTime.trim();
    if (!date && !startTime && !endTime) continue;
    if (!startTime || !endTime || startTime >= endTime) {
      return { slots: [], error: 'Each service slot needs a valid start time earlier than its end time.' };
    }
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { slots: [], error: 'Service slot date must follow YYYY-MM-DD format.' };
    }
    slots.push({
      ...(date ? { date } : {}),
      startTime,
      endTime,
      available: row.available,
    });
  }
  return { slots: slots.slice(0, 50) };
}
