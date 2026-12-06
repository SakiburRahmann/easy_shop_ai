import type { ProductDTO, SectionType } from '@easyshop/shared';

export interface StudioCollectionSummary {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  productIds?: string[];
}

export function filterStudioCatalogProducts(products: ProductDTO[], rawQuery: string): ProductDTO[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return products;
  return products.filter((p) => {
    const title = (p.title ?? '').toLowerCase();
    const subtitle = (p.subtitle ?? '').toLowerCase();
    const tags = (p.tags ?? []).join(' ').toLowerCase();
    return title.includes(q) || subtitle.includes(q) || tags.includes(q);
  });
}

export function filterStudioCollections<T extends StudioCollectionSummary>(
  collections: T[],
  rawQuery: string,
): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return collections;
  return collections.filter((c) => {
    const title = (c.title ?? '').toLowerCase();
    const desc = (c.description ?? '').toLowerCase();
    return title.includes(q) || desc.includes(q);
  });
}

export function pageHasSectionType(page: { sections?: Array<{ type: SectionType; visible?: boolean }> } | null | undefined, type: SectionType): boolean {
  if (!page || !Array.isArray(page.sections)) return false;
  return page.sections.some((sec) => sec.type === type && sec.visible !== false);
}

export function formatCatalogCounter(shownCount: number, totalCount: number, rawQuery: string): string {
  const q = rawQuery.trim();
  if (!q) {
    return `${totalCount} SKU${totalCount === 1 ? '' : 's'}`;
  }
  return `${shownCount} of ${totalCount} matching "${q}"`;
}
