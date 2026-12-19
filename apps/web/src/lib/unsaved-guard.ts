/**
 * Unsaved-changes protection — pure decision logic (maintainer audit-C / S2-E).
 *
 * The components own the wiring (beforeunload listeners, confirm dialogs,
 * dirty-state propagation); this module owns the two questions that must be
 * consistent everywhere and unit-testable without a DOM:
 *   1. does the current form state count as "dirty" against its baseline?
 *   2. may an in-app navigation proceed when something is dirty?
 *
 * project §7.5 lists "refresh mid-flow" as a required edge case; before this
 * module existed, a misclick on a sidebar link silently discarded an entire
 * product form (S2-C) and the store switcher destroyed in-progress context
 * (S2-E).
 */

export type ServiceSlotSnapshot = {
  date: string;
  startTime: string;
  endTime: string;
  available: boolean;
};

export type WholesaleTierSnapshot = {
  minQty: string;
  unitPriceDollars: string;
};

export type VariantSnapshot = {
  id: string | null;
  title: string;
  sku: string;
  priceDollars: string;
  stockQty: string;
  isDefault: boolean;
};

/** Input shape for variants: id may be absent (drafts) or null. */
export type VariantSnapshotInput = Omit<VariantSnapshot, 'id'> & { id?: string | null };

export type ProductFormSnapshot = {
  editingProductId: string | null;
  title: string;
  subtitle: string;
  description: string;
  fulfillmentType: string;
  priceDollars: string;
  compareAtDollars: string;
  stockQty: string;
  status: string;
  imageUrl: string;
  digitalUrl: string;
  serviceMins: string;
  sizeGuide: string | null;
  serviceSlots: ServiceSlotSnapshot[];
  wholesaleTiers: WholesaleTierSnapshot[];
  variants: VariantSnapshot[];
};

export type ProductFormFields = Omit<
  ProductFormSnapshot,
  'serviceSlots' | 'wholesaleTiers' | 'variants' | 'sizeGuide'
> & {
  serviceSlots: ReadonlyArray<ServiceSlotSnapshot>;
  wholesaleTiers: ReadonlyArray<WholesaleTierSnapshot>;
  variants: ReadonlyArray<VariantSnapshotInput>;
  /** Serialized size-guide draft (see serializeSizeGuideForSnapshot); null = none. */
  sizeGuide?: string | null;
};

const trim = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : String(value ?? '');

/**
 * Build the comparable snapshot of a product form. Strings are trimmed so
 * trailing/leading whitespace alone never counts as a real edit. Always build
 * BOTH the baseline and the live snapshot through this function: identical
 * key construction keeps the deep compare honest.
 */
export function snapshotProductForm(fields: ProductFormFields): ProductFormSnapshot {
  return {
    editingProductId: fields.editingProductId ?? null,
    title: trim(fields.title),
    subtitle: trim(fields.subtitle),
    description: trim(fields.description),
    fulfillmentType: trim(fields.fulfillmentType),
    priceDollars: trim(fields.priceDollars),
    compareAtDollars: trim(fields.compareAtDollars),
    stockQty: trim(fields.stockQty),
    status: trim(fields.status),
    imageUrl: trim(fields.imageUrl),
    digitalUrl: trim(fields.digitalUrl),
    serviceMins: trim(fields.serviceMins),
    sizeGuide: fields.sizeGuide ?? null,
    serviceSlots: fields.serviceSlots.map((slot) => ({
      date: trim(slot.date),
      startTime: trim(slot.startTime),
      endTime: trim(slot.endTime),
      available: slot.available !== false,
    })),
    wholesaleTiers: fields.wholesaleTiers.map((tier) => ({
      minQty: trim(tier.minQty),
      unitPriceDollars: trim(tier.unitPriceDollars),
    })),
    variants: fields.variants.map((variant) => ({
      id: variant.id ?? null,
      title: trim(variant.title),
      sku: trim(variant.sku),
      priceDollars: trim(variant.priceDollars),
      stockQty: trim(variant.stockQty),
      isDefault: Boolean(variant.isDefault),
    })),
  };
}

/** Deep, order-sensitive equality of two product-form snapshots. */
export function productFormIsDirty(
  current: ProductFormSnapshot,
  baseline: ProductFormSnapshot,
): boolean {
  return JSON.stringify(current) !== JSON.stringify(baseline);
}

/**
 * Generic scalar-field dirty check for simpler forms (e.g. the store-creation
 * wizard). Only string/boolean/number/null fields; strings are trimmed.
 */
export function anyFieldDirty(
  initial: Record<string, string | number | boolean | null>,
  current: Record<string, string | number | boolean | null>,
): boolean {
  const keys = Object.keys(initial);
  if (keys.length !== Object.keys(current).length) return true;
  return keys.some((key) => {
    if (!(key in current)) return true;
    return trim(initial[key]) !== trim(current[key]);
  });
}

/**
 * Navigation gate for in-app transitions (tab switch, store switch).
 * `proceed` is the user-facing confirm callback; it is invoked ONLY when
 * there is something to discard, so a clean form never prompts. Returns
 * whether the navigation may proceed.
 */
export function guardUnsavedNavigation(dirty: boolean, proceed: () => boolean): boolean {
  if (!dirty) return true;
  return proceed();
}

/**
 * Whether a beforeunload listener should force the browser's native
 * "Leave site?" dialog. Kept as a named function so the intent is greppable
 * and the rule is unit-testable.
 */
export function shouldBlockUnload(dirty: boolean): boolean {
  return dirty;
}
