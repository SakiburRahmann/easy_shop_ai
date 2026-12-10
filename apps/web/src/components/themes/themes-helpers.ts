import { getCategoryName } from '../../lib/marketplace-helpers';

/**
 * Formats a theme filter category ID into its canonical display label.
 * Uses BUSINESS_TAXONOMY names via getCategoryName so /themes filter pills
 * never expose raw hyphenated slugs (DES-04).
 */
export function formatThemeCategoryLabel(categoryId: string): string {
  if (categoryId === 'all') return 'All designs';
  return getCategoryName(categoryId);
}

/** Filters theme items by categoryId ('all' returns the full catalog). */
export function filterThemesByCategory<T extends { categoryId: string }>(
  items: readonly T[],
  categoryId: string,
): T[] {
  if (!categoryId || categoryId === 'all') return [...items];
  return items.filter((item) => item.categoryId === categoryId);
}
