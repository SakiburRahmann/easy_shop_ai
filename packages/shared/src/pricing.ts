export interface WholesaleTier {
  minQty: number;
  unitPriceCents: number;
}

export interface DiscountRule {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderCents: number;
  maxUses?: number | null;
  usedCount?: number;
  isActive: boolean;
  expiresAt?: string | null;
}

export interface ShippingRule {
  flatRateCents: number;
  freeShippingThresholdCents?: number | null;
  taxRateBps: number;
}

export interface PricedLineInput {
  basePriceCents: number;
  variantPriceCents?: number | null;
  wholesaleTiers?: WholesaleTier[];
  quantity: number;
  fulfillmentType: 'physical' | 'digital' | 'service';
}

export function resolveUnitPriceCents(input: {
  basePriceCents: number;
  variantPriceCents?: number | null;
  wholesaleTiers?: WholesaleTier[];
  quantity: number;
}): number {
  let unit = input.variantPriceCents ?? input.basePriceCents;
  if (input.wholesaleTiers && input.wholesaleTiers.length > 0) {
    const matching = input.wholesaleTiers
      .filter((t) => t.minQty <= input.quantity && t.unitPriceCents >= 0)
      .sort((a, b) => b.minQty - a.minQty);
    if (matching[0]) {
      unit = Math.min(unit, matching[0].unitPriceCents);
    }
  }
  return Math.max(0, Math.round(unit));
}

export function calculateDiscountCents(
  subtotalCents: number,
  discount?: DiscountRule | null,
  now: Date = new Date()
): number {
  if (!discount || !discount.isActive || subtotalCents <= 0) return 0;
  if (discount.minOrderCents > subtotalCents) return 0;
  if (discount.maxUses != null && (discount.usedCount ?? 0) >= discount.maxUses) return 0;
  if (discount.expiresAt && new Date(discount.expiresAt).getTime() < now.getTime()) return 0;

  if (discount.type === 'percentage') {
    const pct = Math.min(100, Math.max(0, discount.value));
    return Math.min(subtotalCents, Math.round((subtotalCents * pct) / 100));
  }
  return Math.min(subtotalCents, Math.max(0, discount.value));
}

export function calculateStoreCheckoutTotals(opts: {
  items: PricedLineInput[];
  shippingProfile?: ShippingRule | null;
  discount?: DiscountRule | null;
  now?: Date;
}): {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  lineTotalsCents: number[];
} {
  const lineTotalsCents = opts.items.map((item) => {
    const unit = resolveUnitPriceCents(item);
    return unit * item.quantity;
  });

  const subtotalCents = lineTotalsCents.reduce((sum, n) => sum + n, 0);
  const discountCents = calculateDiscountCents(subtotalCents, opts.discount, opts.now);
  const discountedSubtotal = Math.max(0, subtotalCents - discountCents);

  const hasPhysical = opts.items.some((i) => i.fulfillmentType === 'physical');
  let shippingCents = 0;
  if (hasPhysical && opts.shippingProfile) {
    const threshold = opts.shippingProfile.freeShippingThresholdCents;
    if (threshold != null && discountedSubtotal >= threshold) {
      shippingCents = 0;
    } else {
      shippingCents = Math.max(0, opts.shippingProfile.flatRateCents);
    }
  }

  const taxRateBps = opts.shippingProfile?.taxRateBps ?? 0;
  const taxCents = Math.round((discountedSubtotal * taxRateBps) / 10000);
  const totalCents = discountedSubtotal + shippingCents + taxCents;

  return {
    subtotalCents,
    discountCents,
    shippingCents,
    taxCents,
    totalCents,
    lineTotalsCents,
  };
}
