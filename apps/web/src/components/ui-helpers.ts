export const DEFAULT_ERROR_TITLE = 'Unable to load this content';

const GENERIC_ERROR_TITLES = new Set([
  'something went wrong',
  'something went wrong.',
  'error',
  'failed',
]);

/**
 * Normalizes ErrorState headings per Design Charter §9.2 so surfaces never
 * fall back to vague copy like "Something went wrong".
 */
export function resolveErrorTitle(title?: string): string {
  const trimmed = title?.trim();
  if (!trimmed) return DEFAULT_ERROR_TITLE;
  if (GENERIC_ERROR_TITLES.has(trimmed.toLowerCase())) return DEFAULT_ERROR_TITLE;
  return trimmed;
}

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';
