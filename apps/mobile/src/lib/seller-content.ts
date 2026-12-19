import { CreateStoreContentSchema, type StoreContentKind } from '@easyshop/shared';

/**
 * ARCH-05: the canonical content-kind enum lives in `@easyshop/shared`
 * (packages/shared/src/store-content.ts) — the SAME tuple
 * `CreateStoreContentSchema` validates against, so a new kind fails to
 * compile here until the mobile form handles it. CONTENT_KINDS below is the
 * mobile picker's DISPLAY order (a UI fact, kept local); the enum values
 * themselves come from shared.
 */
export const CONTENT_KINDS: readonly StoreContentKind[] = [
  'announcement',
  'policy',
  'page',
  'media',
] as const;

export type { StoreContentKind };

export interface StoreContentRow {
  id: string;
  kind: string;
  slug?: string | null;
  title: string;
  body?: string | null;
  media_url?: string | null;
  is_published?: boolean;
  created_at?: string | null;
}

export type ContentFormInput = {
  kind: string;
  title: string;
  body: string;
  slug: string;
  mediaUrl: string;
  isPublished: boolean;
};

export interface ContentPayload {
  kind: StoreContentKind;
  title: string;
  body: string;
  slug?: string;
  mediaUrl?: string;
  isPublished: boolean;
}

export type ContentValidationResult =
  | { ok: true; payload: ContentPayload }
  | { ok: false; error: string };

/**
 * Client-side mirror of the server's CreateStoreContentSchema so the form
 * fails fast with a readable message instead of a round trip to a 400.
 * Validation itself is the SHARED schema — no hand-rolled rules to drift.
 */
export function validateContentForm(input: ContentFormInput): ContentValidationResult {
  const mediaUrl = input.mediaUrl.trim();
  const parsed = CreateStoreContentSchema.safeParse({
    kind: input.kind,
    title: input.title.trim(),
    body: input.body.trim(),
    slug: input.slug.trim() ? input.slug.trim() : undefined,
    mediaUrl: mediaUrl ? mediaUrl : undefined,
    isPublished: input.isPublished,
  });
  if (parsed.success) {
    return { ok: true, payload: parsed.data };
  }
  const issue = parsed.error.issues[0];
  const field = issue?.path?.join('.') || 'form';
  return { ok: false, error: `${field}: ${issue?.message ?? 'invalid value'}` };
}
