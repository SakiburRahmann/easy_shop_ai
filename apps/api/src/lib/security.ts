const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_MEDIA_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'application/pdf',
]);

/**
 * Validates UUID parameters before passing them to Postgres so malformed IDs
 * fail fast with a 400 validation error instead of leaking a raw DB 500 error.
 */
export function isValidUuid(value: string | undefined | null): boolean {
  return typeof value === 'string' && UUID_V4_RE.test(value.trim());
}

/**
 * Restricts uploaded seller media to safe raster/PDF MIME types.
 * Blocks `image/svg+xml`, `text/html`, and scriptable payloads to prevent
 * stored XSS on public Storage URLs.
 */
export function isAllowedMediaMimeType(mimeType: string | undefined | null): boolean {
  if (!mimeType) return false;
  const normalized = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  return ALLOWED_MEDIA_MIME_TYPES.has(normalized);
}

/**
 * CORS allowlist for browser clients (`easyshopai.pages.dev`, preview subdomains,
 * and local dev). Native mobile/curl callers omit `Origin` and are unaffected.
 */
export function isAllowedCorsOrigin(origin: string | undefined | null): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.protocol === 'https:') {
      if (url.hostname === 'easyshopai.pages.dev') return true;
      if (url.hostname.endsWith('.easyshopai.pages.dev')) return true;
    }
    if (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Validates external URLs supplied by users (e.g., profile avatars, downloads)
 * to allow only http/https schemes and block `javascript:`/`data:` payloads.
 */
export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Cap free-form analytics metadata before it reaches the DB.
 *
 * `metadata` on the public analytics ingestion paths is an arbitrary JSON
 * object supplied by the caller. Without a cap a single abusive client could
 * store megabytes per event (the per-IP limiter only bounds request count,
 * not payload size). The event row itself is always kept — oversized
 * diagnostics payload is dropped and replaced with a marker so dashboards can
 * tell the difference between "no metadata" and "metadata dropped".
 */
export function capMetadata(
  metadata: unknown,
  maxBytes = 2048
): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  try {
    const json = JSON.stringify(metadata);
    if (json.length <= maxBytes) {
      return metadata as Record<string, unknown>;
    }
    return { dropped: true, originalBytes: json.length };
  } catch {
    return {};
  }
}
