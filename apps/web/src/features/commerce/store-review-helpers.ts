/** Pure helpers for validating buyer store-level reviews submitted from delivered orders. */

export const MIN_STORE_REVIEW_BODY_LENGTH = 3;

export function normalizeStoreReviewRating(rating: number): number {
  if (!Number.isFinite(rating)) return 5;
  return Math.min(5, Math.max(1, Math.round(rating)));
}

export function validateStoreReviewDraft(draft: {
  rating: number;
  title?: string;
  body: string;
}):
  | { ok: true; rating: number; title?: string; body: string }
  | { ok: false; error: string } {
  const cleanBody = draft.body.trim();
  if (cleanBody.length < MIN_STORE_REVIEW_BODY_LENGTH) {
    return {
      ok: false,
      error: 'Please share a brief note about your experience (at least 3 characters).',
    };
  }
  const cleanTitle = draft.title?.trim();
  return {
    ok: true,
    rating: normalizeStoreReviewRating(draft.rating),
    title: cleanTitle ? cleanTitle : undefined,
    body: cleanBody,
  };
}
