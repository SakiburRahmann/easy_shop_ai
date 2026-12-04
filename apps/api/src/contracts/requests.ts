/**
 * Zod request contracts for the commerce API.
 * These mirror the shared contracts Lane 1 publishes in `packages/shared`;
 * until that package lands on `main`, they live here and are re-exported from
 * a single module so the swap is a one-line import change per file.
 */
import { z } from 'zod';
import { CATEGORY_SLUGS, ALL_SUBCATEGORY_SLUGS } from './taxonomy';

/* ------------------------------------------------------------------ */
/* Common                                                              */
/* ------------------------------------------------------------------ */

export const uuidSchema = z.string().uuid();
export const slugSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be a kebab-case slug');

/** 0..n arbitrary guest cart session token issued by the client (uuid). */
export const cartSessionSchema = uuidSchema;

export const listingTypeSchema = z.enum(['physical', 'digital', 'service']);

/* ------------------------------------------------------------------ */
/* Stores directory                                                    */
/* ------------------------------------------------------------------ */

export const storeSortSchema = z.enum([
  'featured',
  'top_rated',
  'most_followed',
  'best_selling',
  'newest',
]);
export type StoreSort = z.infer<typeof storeSortSchema>;

export const storeSearchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().max(80).optional(),
  subcategory: z.string().max(80).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: storeSortSchema.default('featured'),
  featured: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});
export type StoreSearchQuery = z.infer<typeof storeSearchQuerySchema>;

/* ------------------------------------------------------------------ */
/* Marketplace catalog                                                 */
/* ------------------------------------------------------------------ */

export const productSortSchema = z.enum([
  'relevance',
  'price_asc',
  'price_desc',
  'rating',
  'newest',
  'best_selling',
]);
export type ProductSort = z.infer<typeof productSortSchema>;

export const productSearchQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
  category: z.string().max(80).optional(),
  subcategory: z.string().max(80).optional(),
  storeId: uuidSchema.optional(),
  storeSlug: slugSchema.optional(),
  listingType: listingTypeSchema.optional(),
  minPrice: z.coerce.number().min(0).optional(), // dollars in, cents internally
  maxPrice: z.coerce.number().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: productSortSchema.default('relevance'),
  inStock: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});
export type ProductSearchQuery = z.infer<typeof productSearchQuerySchema>;

export const compareQuerySchema = z.object({
  slugs: z
    .string()
    .min(1)
    .max(600)
    .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean))
    .refine((arr) => arr.length >= 2 && arr.length <= 4, {
      message: 'compare accepts between 2 and 4 product slugs',
    }),
});
export type CompareQuery = z.infer<typeof compareQuerySchema>;

/* ------------------------------------------------------------------ */
/* Cart                                                                */
/* ------------------------------------------------------------------ */

export const addToCartSchema = z.object({
  productId: uuidSchema,
  variantId: uuidSchema.optional(),
  quantity: z.number().int().min(1).max(999).default(1),
  /** Required when the product is a bookable service. */
  serviceSlot: z.string().trim().max(80).optional(),
}).refine(
  (v) => v.serviceSlot !== undefined || true, // slot validated server-side against product type
  {},
);
export type AddToCartInput = z.infer<typeof addToCartSchema>;

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(999),
  serviceSlot: z.string().trim().max(80).optional(),
});
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;

/* ------------------------------------------------------------------ */
/* Checkout & orders                                                   */
/* ------------------------------------------------------------------ */

export const shippingAddressSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(5).max(40),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(80),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().min(1).max(20),
  country: z.string().trim().min(2).max(80),
});
export type ShippingAddress = z.infer<typeof shippingAddressSchema>;

export const checkoutSchema = z
  .object({
    /** Guest checkout requires the cart session header; authed checkout uses user cart. */
    shippingAddress: shippingAddressSchema.optional(),
    /** Reference to a saved profile address (authed customers only). */
    savedAddressIndex: z.number().int().min(0).max(19).optional(),
    /** Optional shipping profile choice per store; defaults to store default profile. */
    shippingProfileIds: z.record(z.string().uuid(), z.string().uuid()).optional(),
    /** ISO datetime slot for bookable-service line items, keyed by cart item id. */
    serviceSlots: z.record(z.string().uuid(), z.string().min(8).max(80)).optional(),
    discountCode: z.string().trim().min(2).max(40).optional(),
    paymentMethod: z.enum(['cash_on_delivery', 'simulated_card']).default('cash_on_delivery'),
    /** Client-generated UUID; same key replays return the same orders without duplicates. */
    idempotencyKey: z.string().uuid(),
  })
  .refine((v) => v.shippingAddress !== undefined || v.savedAddressIndex !== undefined, {
    message: 'either shippingAddress or savedAddressIndex is required',
    path: ['shippingAddress'],
  });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const returnRequestSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
  items: z
    .array(z.object({ orderItemId: z.string().uuid(), quantity: z.number().int().min(1) }))
    .min(1)
    .max(50)
    .optional(),
});
export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;

/* ------------------------------------------------------------------ */
/* Reviews & Q&A                                                       */
/* ------------------------------------------------------------------ */

export const createReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10).max(4000),
  images: z.array(z.string().url().max(500)).max(6).optional(),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const createQuestionSchema = z.object({
  question: z.string().trim().min(5).max(1000),
  productSlug: slugSchema.optional(),
});
export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;

/* ------------------------------------------------------------------ */
/* Discounts (validation only — application happens server-side at checkout) */
/* ------------------------------------------------------------------ */

export const validateDiscountSchema = z.object({
  code: z.string().trim().min(2).max(40),
  storeId: uuidSchema.optional(),
  subtotalCents: z.number().int().min(0).max(100_000_000),
});
export type ValidateDiscountInput = z.infer<typeof validateDiscountSchema>;

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

export const moderateSchema = z.object({
  action: z.enum(['suspend', 'restore', 'feature', 'unfeature']),
  note: z.string().trim().max(500).optional(),
});
export type ModerateInput = z.infer<typeof moderateSchema>;
