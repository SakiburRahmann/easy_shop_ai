export const DEFAULT_FALLBACK_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80';

export const DEFAULT_FALLBACK_STORE_COVER =
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1000&q=80';

export function sanitizeImageUri(uri: string | null | undefined): string | null {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function resolveFallbackImageryConfig(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
): { productImage: string; storeCover: string } {
  return {
    productImage: sanitizeImageUri(env.EXPO_PUBLIC_FALLBACK_PRODUCT_IMAGE) ?? DEFAULT_FALLBACK_PRODUCT_IMAGE,
    storeCover: sanitizeImageUri(env.EXPO_PUBLIC_FALLBACK_STORE_COVER) ?? DEFAULT_FALLBACK_STORE_COVER,
  };
}

const resolvedFallbacks = resolveFallbackImageryConfig();

export const FALLBACK_PRODUCT_IMAGE = resolvedFallbacks.productImage;
export const FALLBACK_STORE_COVER = resolvedFallbacks.storeCover;

export function pickFirstImageUri(
  images: ReadonlyArray<string | null | undefined> | null | undefined,
): string | null {
  if (!Array.isArray(images)) return null;
  for (const candidate of images) {
    const clean = sanitizeImageUri(candidate);
    if (clean) return clean;
  }
  return null;
}

export function resolveProductImageUri(
  images: ReadonlyArray<string | null | undefined> | null | undefined,
  fallback: string = FALLBACK_PRODUCT_IMAGE,
): string {
  return pickFirstImageUri(images) ?? fallback;
}

export function resolveProductGalleryUris(
  images: ReadonlyArray<string | null | undefined> | null | undefined,
  fallback: string = FALLBACK_PRODUCT_IMAGE,
): string[] {
  if (!Array.isArray(images)) return [fallback];
  const valid = images
    .map((candidate) => sanitizeImageUri(candidate))
    .filter((uri): uri is string => uri !== null);
  return valid.length > 0 ? valid : [fallback];
}

export function resolveStoreCoverUri(
  coverUrl: string | null | undefined,
  fallback: string = FALLBACK_STORE_COVER,
): string {
  return sanitizeImageUri(coverUrl) ?? fallback;
}
