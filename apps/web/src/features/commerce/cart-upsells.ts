import type { CartStoreBreakdownDTO, ProductDTO } from '@easyshop/shared';

export interface StoreUpsellSeed {
  storeId: string;
  storeName: string;
  seedSlugOrId: string;
}

export function selectUpsellSeedsByStore(groups: CartStoreBreakdownDTO[]): StoreUpsellSeed[] {
  const seeds: StoreUpsellSeed[] = [];
  for (const group of groups) {
    const first = group.items[0];
    if (!first) continue;
    const seedSlugOrId = (first.product.slug || first.productId || '').trim();
    if (!seedSlugOrId) continue;
    seeds.push({
      storeId: group.store.id,
      storeName: group.store.name,
      seedSlugOrId,
    });
  }
  return seeds;
}

export function isUpsellProductAvailable(product: ProductDTO): boolean {
  if (product.status && product.status !== 'active') return false;
  if (product.trackInventory && product.stockQty <= 0) return false;
  return true;
}

export function hasSelectableVariants(product: ProductDTO): boolean {
  return (product.variants?.length ?? 0) > 0;
}

export function isDirectUpsellAddEligible(product: ProductDTO): boolean {
  return (
    isUpsellProductAvailable(product) &&
    product.fulfillmentType !== 'service' &&
    !hasSelectableVariants(product)
  );
}

export function pickStoreCartUpsells(input: {
  storeId: string;
  cartProductIds: ReadonlySet<string>;
  candidates: ProductDTO[];
  limit?: number;
}): { items: ProductDTO[]; sameStoreOnly: boolean } {
  const limit = Math.max(1, Math.min(input.limit ?? 3, 6));
  const seen = new Set<string>();
  const eligible: ProductDTO[] = [];

  for (const prod of input.candidates) {
    if (!prod || !prod.id) continue;
    if (seen.has(prod.id) || input.cartProductIds.has(prod.id)) continue;
    if (!isUpsellProductAvailable(prod)) continue;
    seen.add(prod.id);
    eligible.push(prod);
  }

  const sameStore = eligible.filter((p) => p.storeId === input.storeId);
  if (sameStore.length > 0) {
    return { items: sameStore.slice(0, limit), sameStoreOnly: true };
  }

  return { items: eligible.slice(0, limit), sameStoreOnly: false };
}
