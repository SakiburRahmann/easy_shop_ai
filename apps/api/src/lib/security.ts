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
 * Verifies that the first bytes of an uploaded media payload actually carry
 * the file signature of its declared MIME type (SEC-16, defense-in-depth).
 *
 * `isAllowedMediaMimeType` only validates the *claim*; a client can declare
 * `image/png` and send scriptable content (HTML/JS/SVG-polyglot) that would
 * then be served from a public Storage URL under a trusted-looking
 * Content-Type. Matching magic bytes against the declared type closes that
 * gap for everything the allowlist admits:
 *
 *   PNG   89 50 4E 47 0D 0A 1A 0A
 *   JPEG  FF D8 FF                (covers JFIF/EXIF variants)
 *   GIF   "GIF87a" | "GIF89a"
 *   WebP  "RIFF" .... "WEBP"
 *   AVIF  4-byte size + "ftyp" + brand "avif"/"avis"
 *   PDF   "%PDF-"
 *
 * Fail-closed: null/empty/undersized payloads and unknown MIME types never
 * verify. The 12-byte floor covers the longest signature (WebP/AVIF) and
 * rejects truncated garbage before a real raster/PDF file could ever be
 * misidentified.
 */
export function verifyMediaMagicBytes(
  mimeType: string | undefined | null,
  bytes: Uint8Array | null | undefined
): boolean {
  if (!bytes || bytes.length < 12) return false;
  const normalized = (mimeType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  const ascii = (start: number, text: string): boolean => {
    for (let i = 0; i < text.length; i++) {
      if (bytes![start + i] !== text.charCodeAt(i)) return false;
    }
    return true;
  };

  switch (normalized) {
    case 'image/png':
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case 'image/jpeg':
    case 'image/jpg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/gif':
      return ascii(0, 'GIF87a') || ascii(0, 'GIF89a');
    case 'image/webp':
      return ascii(0, 'RIFF') && ascii(8, 'WEBP');
    case 'image/avif':
      return ascii(4, 'ftyp') && (ascii(8, 'avif') || ascii(8, 'avis'));
    case 'application/pdf':
      return ascii(0, '%PDF-');
    default:
      return false;
  }
}

/**
 * CORS allowlist for browser clients.
 *
 * Defaults: the configured web origin (`easyshopai.pages.dev` and its preview
 * subdomains) plus local dev. Additional exact origins (e.g. a custom domain)
 * are configured at deploy time via the `CORS_ORIGIN` / `CORS_ALLOWED_ORIGINS`
 * (comma-separated) Worker vars — the code never hardcodes per-deployment hosts.
 *
 * Native mobile/curl callers omit `Origin` and are unaffected.
 */

/**
 * Parses a comma-separated origin allowlist from env config.
 * Entries are trimmed, de-duplicated, and must be CANONICAL absolute origins
 * (`scheme://host[:port]` — no path, no query, no bare hostnames). Anything
 * else is dropped, so a misconfigured entry can never silently widen CORS.
 * Entries are matched exactly against the full request origin; an entry never
 * opens its subdomains.
 */
export function parseCorsAllowlist(csv: string | string[] | undefined | null): string[] {
  const parts = Array.isArray(csv) ? csv : (csv ?? '').split(',');
  const seen = new Set<string>();
  for (const part of parts) {
    const clean = (part ?? '').trim();
    if (!clean) continue;
    try {
      const parsed = new URL(clean);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.origin === clean) {
        seen.add(clean);
      }
    } catch {
      // not a canonical absolute origin — ignore (fail closed)
    }
  }
  return [...seen];
}

export function isAllowedCorsOrigin(
  origin: string | undefined | null,
  extraAllowedOrigins?: string | string[] | null
): boolean {
  if (!origin) return false;

  // Deploy-time allowlist (CORS_ORIGIN / CORS_ALLOWED_ORIGINS): exact match.
  const extras = parseCorsAllowlist(extraAllowedOrigins);
  if (extras.includes(origin)) return true;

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
