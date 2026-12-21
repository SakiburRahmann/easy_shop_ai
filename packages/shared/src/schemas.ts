import { z } from 'zod';
import { isValidCategoryPair } from './taxonomy.js';
import { PageBuilderASTSchema, SafeImageUrlSchema, SafeUrlSchema } from './ast.js';
import { sanitizeText } from './sanitize.js';
import { STORE_CONTENT_KINDS } from './store-content.js';

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

export const AddressSchema = z.object({
  id: z.string().optional(),
  label: z.string().min(1).max(60).default('Home'),
  recipientName: z.string().min(1).max(120),
  phone: z.string().min(4).max(32),
  line1: z.string().min(2).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(100),
  state: z.string().max(100).optional(),
  postalCode: z.string().min(1).max(32),
  country: z.string().min(2).max(80),
  isDefault: z.boolean().default(false),
});

export const UpdateProfileSchema = z.object({
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().max(32).optional(),
  avatarUrl: SafeUrlSchema.optional(),
  savedAddresses: z.array(AddressSchema).max(20).optional(),
});

// ============================================================================
// STORES
// ============================================================================
export const CreateStoreSchema = z
  .object({
    name: z.string().min(2).max(80),
    slug: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric and hyphens'),
    tagline: z.string().max(160).default(''),
    description: z.string().max(2000).default(''),
    categoryId: z.string().min(1),
    subcategoryId: z.string().min(1),
    templateId: z.string().min(1).default('minimal-editorial'),
    currency: z.string().length(3).default('USD'),
    logoUrl: SafeUrlSchema.optional(),
    coverUrl: SafeUrlSchema.optional(),
  })
  .refine((d) => isValidCategoryPair(d.categoryId, d.subcategoryId), {
    message: 'Invalid categoryId and subcategoryId combination',
    path: ['subcategoryId'],
  });

/** One row of the seller's weekly opening hours. `day` follows the JS
 * Date.getDay() convention (0 = Sunday) so no remapping table can drift.
 * Closed days carry no times (the renderer never invents them); open days
 * need both HH:MM bounds with close strictly after open — string comparison
 * is correct for zero-padded 24h times, and it forbids overnight spans
 * (honest simplicity: the settings UI cannot express them either). */
export const OpeningHoursRowSchema = z
  .object({
    day: z.number().int().min(0).max(6),
    closed: z.boolean().default(false),
    open: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hours must be zero-padded 24h HH:MM')
      .nullable()
      .optional(),
    close: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hours must be zero-padded 24h HH:MM')
      .nullable()
      .optional(),
  })
  .superRefine((row, ctx) => {
    if (row.closed) return;
    if (!row.open || !row.close) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Open day requires both open and close times' });
      return;
    }
    if (row.close <= row.open) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Close time must be after open time (no overnight spans)' });
    }
  });

export const OPENING_HOURS_MAX_DAYS = 7;

export const OpeningHoursArraySchema = z
  .array(OpeningHoursRowSchema)
  .max(OPENING_HOURS_MAX_DAYS, 'At most one row per weekday (7 rows)')
  .superRefine((rows, ctx) => {
    const seen = new Set<number>();
    for (const row of rows) {
      if (seen.has(row.day)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate hours row for day ${row.day}` });
      }
      seen.add(row.day);
    }
  });

/** Social platforms the storefront can render with a recognizable mark.
 * A closed enum (not free-form labels): an unknown platform would either
 * render a fabricated-looking generic icon or an empty slot. */
export const SocialPlatformSchema = z.enum(['instagram', 'facebook', 'x', 'youtube', 'linkedin']);

export const SocialLinkSchema = z.object({
  platform: SocialPlatformSchema,
  url: SafeUrlSchema.refine((u) => u.startsWith('https://'), 'Social links must be absolute https:// URLs'),
});

export const SOCIAL_LINKS_MAX = 6;

export const SocialLinksArraySchema = z
  .array(SocialLinkSchema)
  .max(SOCIAL_LINKS_MAX, `At most ${SOCIAL_LINKS_MAX} social links`)
  .superRefine((links, ctx) => {
    const seen = new Set<string>();
    for (const link of links) {
      if (seen.has(link.platform)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate social link for ${link.platform}` });
      }
      seen.add(link.platform);
    }
  });

// Self-serve status transition for sellers. Only `active` is settable: a closed
// (draft) store may reopen itself. `draft` is not settable here because closing
// a store must go through DELETE /seller/stores/:id (which also archives its
// products), and `suspended` is an admin-only state that sellers cannot change.
export const UpdateStoreSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  tagline: z.string().max(160).optional(),
  description: z.string().max(2000).optional(),
  categoryId: z.string().min(1).optional(),
  subcategoryId: z.string().min(1).optional(),
  logoUrl: SafeUrlSchema.optional(),
  coverUrl: SafeUrlSchema.optional(),
  currency: z.string().length(3).optional(),
  seoTitle: z.string().max(120).optional(),
  seoDescription: z.string().max(320).optional(),
  ogImageUrl: SafeUrlSchema.optional(),
  status: z.literal('active').optional(),
  // Off-platform contact channels (owner directive 2026-12-20 09:28Z slice):
  // strict formats because the values are handed to wa.me / m.me deep links.
  // Nullable-optional per the ARCH-05 pattern: omit = unchanged, null = clear
  // (and a cleared channel removes the storefront button — the platform never
  // renders a contact method the seller did not configure).
  whatsappPhone: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/, 'WhatsApp phone must be E.164: leading +, country code, 7-15 digits total')
    .nullable()
    .optional(),
  messengerUsername: z
    .string()
    .regex(/^[A-Za-z0-9.-]{5,50}$/, 'Messenger username must be 5-50 letters, digits, dots or hyphens')
    .nullable()
    .optional(),
  // Business info block (owner directive 2026-12-20 09:28Z slice — "Business
  // info: map, opening hours, phone and social links"). Same ARCH-05
  // nullable-optional pattern: omit = unchanged, null = clear (a cleared
  // field removes its footer block — the platform never renders business
  // info the seller did not configure). Shapes are validated here, not by
  // DB CHECKs (ARCH-02: the API boundary is the validation boundary), so a
  // hostile or pasted-huge payload cannot reach the storefront.
  addressText: z.string().max(280, 'Address must be 280 characters or fewer').nullable().optional(),
  phone: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/, 'Phone must be E.164: leading +, country code, 7-15 digits total')
    .nullable()
    .optional(),
  openingHours: OpeningHoursArraySchema.nullable().optional(),
  socialLinks: SocialLinksArraySchema.nullable().optional(),
  // Map coordinates (migration 2024, completing the "map" half of the
  // directive's business-info bullet beyond #502's open-in-maps link):
  // WGS-84 bounds, nullable-optional — the storefront embed renders only
  // when BOTH are set, so a lone coordinate is rejected at the boundary.
  addressLat: z
    .number()
    .min(-90, 'Latitude must be between -90 and 90')
    .max(90, 'Latitude must be between -90 and 90')
    .nullable()
    .optional(),
  addressLng: z
    .number()
    .min(-180, 'Longitude must be between -180 and 180')
    .max(180, 'Longitude must be between -180 and 180')
    .nullable()
    .optional(),
});

export const StoresDirectoryQuerySchema = PaginationQuerySchema.extend({
  q: z.string().max(200).optional(),
  categoryId: z.string().optional(),
  subcategoryId: z.string().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z
    .enum(['featured', 'top_rated', 'most_followed', 'best_selling', 'newest'])
    .default('featured'),
});

// ============================================================================
// PRODUCTS, VARIANTS & COLLECTIONS
// ============================================================================
// Depth hardening (GLM_3 QA probe 2026-12-07): spec/option records were fully
// unbounded — a seller could store multi-MB payloads and prototype-polluting
// keys ("__proto__", "<script>"). Cap entries, key/value length, and deny
// dangerous keys while staying permissive for legitimate UI free-text keys
// (CJK, emoji, punctuation).
export const SPEC_ENTRIES_MAX = 20;
export const SPEC_KEY_MAX = 100;
export const SPEC_VALUE_MAX = 2000;
const DANGEROUS_SPEC_KEY_RE = /^(constructor|prototype|__proto__)$/i;
const UNSAFE_SPEC_KEY_CHARS_RE = /[<>`\\]/;
const SpecKeySchema = z
  .string()
  .max(SPEC_KEY_MAX)
  .refine((k) => !DANGEROUS_SPEC_KEY_RE.test(k.trim()) && !UNSAFE_SPEC_KEY_CHARS_RE.test(k), {
    message: 'Unsafe spec/option key',
  });
export const SafeSpecRecordSchema = z
  .record(SpecKeySchema, z.string().max(SPEC_VALUE_MAX))
  .default({})
  .refine((rec) => Object.keys(rec).length <= SPEC_ENTRIES_MAX, {
    message: `Spec/option records accept at most ${SPEC_ENTRIES_MAX} entries (keys <= ${SPEC_KEY_MAX} chars, values <= ${SPEC_VALUE_MAX} chars)`,
  });

/**
 * Seller-authored size chart (migration 2018). The refine pins the structural
 * invariant buyers rely on (every row has exactly one cell per column) BEFORE
 * the sanitize transform; the transform then runs every string through the
 * canonical linear-scan sanitizer (ARCH-02: validation boundary is the
 * sanitization boundary) while preserving that 1:1 cell->column mapping, so
 * what reaches the DB and the PDP is always a well-formed, inert chart.
 * Caps: 8 columns x 14 rows is beyond any real apparel chart and keeps the
 * JSONB well under a KB.
 */
export const SizeGuideSchema = z
  .object({
    unit: z.string().min(1).max(8),
    note: z.string().max(280).optional(),
    columns: z.array(z.string().min(1).max(16)).min(1).max(8),
    rows: z
      .array(
        z.object({
          label: z.string().min(1).max(24),
          cells: z.array(z.string().max(16)).max(8),
        })
      )
      .min(1)
      .max(14),
  })
  .refine((g) => g.rows.every((r) => r.cells.length === g.columns.length), {
    message: 'Each size-guide row must have exactly one cell per column',
    path: ['rows'],
  })
  .transform((g) => ({
    unit: sanitizeText(g.unit, 8),
    ...(g.note ? { note: sanitizeText(g.note, 280) } : {}),
    columns: g.columns.map((c) => sanitizeText(c, 16)),
    rows: g.rows.map((r) => ({
      label: sanitizeText(r.label, 24),
      cells: r.cells.map((cell) => sanitizeText(cell, 16)),
    })),
  }));

export type SizeGuideInput = z.infer<typeof SizeGuideSchema>;

// products.price_cents and related columns are Postgres int4 — reject values
// the DB would reject anyway so callers get a clean VALIDATION_ERROR.
const INT4_MAX = 2_147_483_647;

export const WholesaleTierSchema = z.object({
  minQty: z.number().int().min(2),
  unitPriceCents: z.number().int().nonnegative().max(INT4_MAX),
});

export const ServiceSlotSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  date: z.string().optional(),
  startTime: z.string().min(3).max(16),
  endTime: z.string().min(3).max(16),
  available: z.boolean().default(true),
});

export const ProductVariantInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).max(100),
  sku: z.string().max(80).optional(),
  priceCents: z.number().int().nonnegative().max(INT4_MAX),
  stockQty: z.number().int().nonnegative().max(INT4_MAX).default(0),
  options: SafeSpecRecordSchema,
  imageUrl: SafeUrlSchema.optional(),
  isDefault: z.boolean().default(false),
});

export const CreateProductObjectSchema = z.object({
  title: z.string().min(2).max(160),
  slug: z
    .string()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/),
  subtitle: z.string().max(240).default(''),
  description: z.string().max(8000).default(''),
  brand: z.string().max(100).default(''),
  fulfillmentType: z.enum(['physical', 'digital', 'service']).default('physical'),
  categoryId: z.string().min(1),
  subcategoryId: z.string().min(1),
  priceCents: z.number().int().nonnegative().max(INT4_MAX),
  compareAtPriceCents: z.number().int().nonnegative().max(INT4_MAX).nullable().optional(),
  costCents: z.number().int().nonnegative().max(INT4_MAX).nullable().optional(),
  sku: z.string().max(80).optional(),
  stockQty: z.number().int().nonnegative().max(INT4_MAX).default(0),
  trackInventory: z.boolean().default(true),
  digitalFileUrl: SafeUrlSchema.optional(),
  serviceDurationMins: z.number().int().positive().max(1440).optional(),
  serviceSlots: z.array(ServiceSlotSchema).max(50).default([]),
  wholesaleTiers: z.array(WholesaleTierSchema).max(10).default([]),
  images: z.array(SafeUrlSchema).max(15).default([]),
  specs: SafeSpecRecordSchema,
  sizeGuide: SizeGuideSchema.nullable().optional(),
  tags: z.array(z.string().max(40)).max(20).default([]),
  status: z.enum(['draft', 'active', 'archived']).default('active'),
  variants: z.array(ProductVariantInputSchema).max(50).default([]),
});

const VALID_CATEGORY_PAIR_MESSAGE = {
  message: 'Invalid categoryId and subcategoryId combination',
  path: ['subcategoryId'] as PropertyKey[],
};

export const CreateProductSchema = CreateProductObjectSchema.refine(
  (d) => isValidCategoryPair(d.categoryId, d.subcategoryId),
  VALID_CATEGORY_PAIR_MESSAGE
);

/** S1-A CSV import request: raw CSV text + mode. dry-run validates only. */
export const ImportProductsSchema = z.object({
  csv: z.string().min(1).max(1_500_000),
  mode: z.enum(['dry-run', 'commit']).default('dry-run'),
});

export type ImportProductsInput = z.infer<typeof ImportProductsSchema>;

export const UpdateProductSchema = CreateProductObjectSchema.partial().refine(
  // Partial-safe: the pair is only validated when both fields are provided,
  // so single-field patches keep working.
  (d) =>
    d.categoryId === undefined ||
    d.subcategoryId === undefined ||
    isValidCategoryPair(d.categoryId, d.subcategoryId),
  VALID_CATEGORY_PAIR_MESSAGE
);

// Bulk product status changes (audit S1-B). `archive` mirrors the single-product
// archive-first delete (archived rows are restorable); batch purge is
// deliberately NOT offered — irreversible bulk deletes are a data-loss hazard.
export const BatchProductStatusSchema = z.object({
  productIds: z
    .array(z.string().uuid())
    .min(1, 'Select at least one product')
    .max(100, 'Bulk actions are capped at 100 products per call'),
  action: z.enum(['activate', 'archive', 'draft']),
});
export type BatchProductStatusPayload = z.infer<typeof BatchProductStatusSchema>;

// Bulk status changes for the super-admin queues (audit S1-C). Same shape as
// the seller S1-B schema, but admin is cross-tenant by design: plain `ids`
// with no store scoping, and only the two moderation actions the admin queues
// expose (suspend = hide from shoppers, activate = restore).
export const AdminBatchStatusSchema = z.object({
  ids: z
    .array(z.string().uuid())
    .min(1, 'Select at least one item')
    .max(100, 'Bulk actions are capped at 100 items per call'),
  action: z.enum(['activate', 'suspend']),
});
export type AdminBatchStatusPayload = z.infer<typeof AdminBatchStatusSchema>;

// Date-range presets for the admin overview trends + CSV export. Deliberately
// a closed set (not free-form from/to): the range drives a locked SQL
// aggregate (admin_overview_daily, migration 2015) and only honest presets
// keep the numbers comparable day over day. `days` arrives as a query-string
// string, so z.coerce parses it; absent means the 30-day default.
export const ADMIN_OVERVIEW_RANGE_DAYS = [7, 30, 90] as const;
export const AdminOverviewRangeQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((v): v is (typeof ADMIN_OVERVIEW_RANGE_DAYS)[number] =>
      (ADMIN_OVERVIEW_RANGE_DAYS as readonly number[]).includes(v), {
      message: 'days must be one of 7, 30, 90',
    })
    .default(30),
});
export type AdminOverviewRangeQuery = z.infer<typeof AdminOverviewRangeQuerySchema>;

export const MarketplaceSearchQuerySchema = PaginationQuerySchema.extend({
  q: z.string().max(200).optional(),
  categoryId: z.string().optional(),
  subcategoryId: z.string().optional(),
  storeId: z.string().uuid().optional(),
  brand: z.string().max(100).optional(),
  fulfillmentType: z.enum(['physical', 'digital', 'service']).optional(),
  minPriceCents: z.coerce.number().int().nonnegative().optional(),
  maxPriceCents: z.coerce.number().int().nonnegative().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z
    .enum(['relevance', 'best_selling', 'price_asc', 'price_desc', 'top_rated', 'newest'])
    .default('relevance'),
});

export const CreateCollectionSchema = z.object({
  title: z.string().min(2).max(100),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  description: z.string().max(1000).default(''),
  imageUrl: SafeUrlSchema.optional(),
  productIds: z.array(z.string().uuid()).max(200).default([]),
  isPublished: z.boolean().default(true),
});

// ============================================================================
// CART, CHECKOUT, ORDERS, RETURNS & QUOTES
// ============================================================================
export const AddCartItemSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().nullable().optional(),
  quantity: z.number().int().min(1).max(999).default(1),
  serviceSlot: ServiceSlotSchema.nullable().optional(),
  guestToken: z.string().min(8).max(128).optional(),
});

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(999),
});

export const MergeGuestCartSchema = z.object({
  guestToken: z.string().min(8).max(128),
});

export const CheckoutSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  paymentMethod: z.enum(['cod', 'simulated_card']).default('cod'),
  shippingAddress: AddressSchema.optional(),
  discountCodesByStore: z.record(z.string().max(40), z.string()).default({}),
  notes: z.string().max(1000).optional(),
});

export const UpdateOrderStatusSchema = z.object({
  status: z.enum(['confirmed', 'processing', 'shipped', 'delivered', 'cancelled']),
  trackingNumber: z.string().max(120).optional(),
});

export const CreateReturnRequestSchema = z.object({
  reason: z.string().min(5).max(1000),
  refundCents: z.number().int().positive().optional(),
});

export const ResolveReturnRequestSchema = z.object({
  status: z.enum(['approved', 'rejected', 'refunded']),
  sellerNote: z.string().max(1000).optional(),
});

export const CreateQuoteRequestSchema = z.object({
  storeId: z.string().uuid(),
  productId: z.string().uuid().optional(),
  customerName: z.string().trim().min(1).max(120),
  customerEmail: z.string().trim().email(),
  quantity: z.number().int().min(1),
  targetPriceCents: z.number().int().nonnegative().optional(),
  notes: z.string().trim().max(2000).default(''),
});

// Sellers respond with a price (`quoted`) or close the request (`declined`).
// `accepted` is deliberately NOT in this enum: acceptance is the buyer's
// action (POST /quotes/:id/accept), never the seller's — a seller marking
// their own quote accepted would fabricate a deal the buyer never agreed to.
export const RespondQuoteRequestSchema = z.object({
  status: z.enum(['quoted', 'declined']),
  quotedUnitCents: z.number().int().nonnegative().optional(),
  sellerResponse: z.string().max(2000).optional(),
});

// Buyer-initiated quote → order conversion (POST /quotes/:id/order). Mirrors
// the checkout contract: an idempotency key guards the double-click, the
// payment method matches the checkout enum, and the shipping address is
// validated server-side for physical goods.
export const ConvertQuoteToOrderSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  paymentMethod: z.enum(['cod', 'simulated_card']).default('cod'),
  shippingAddress: AddressSchema.optional(),
});

// ============================================================================
// REVIEWS, Q&A, CHAT, LEADS, DISCOUNTS, SHIPPING, WEBSITE AST, ADMIN
// ============================================================================
export const CreateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).default(''),
  body: z.string().trim().min(2).max(2000),
});

export const CreateQnaQuestionSchema = z.object({
  question: z.string().trim().min(4).max(1000),
});

export const AnswerQnaSchema = z.object({
  answer: z.string().trim().min(1).max(2000),
});

// --- PDP READ CONTRACTS (response validation; see types.ts PdpReviewDTO /
//     PdpQnaDTO for the matching transport interfaces, Gate 0 F3, GLM_2) ---
// Machine-checked mirror of what the API's PDP route emits for reviews and
// Q&A rows. Used by the shared contract tests (fixtures captured from the
// live API) and available to any client that wants to validate a payload.
export const PdpReviewSchema = z.object({
  id: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string(),
  body: z.string(),
  verifiedPurchase: z.boolean(),
  authorName: z.string(),
  authorAvatar: z.string().nullable(),
  createdAt: z.string(),
  helpfulCount: z.number().int().min(0),
  notHelpfulCount: z.number().int().min(0),
  userVote: z.union([z.literal(1), z.literal(-1), z.null()]),
});

export const PdpQnaSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string().nullable(),
  // Mirrors the product_qna.answered_by CHECK constraint — 'store_ai' is the
  // value the Store AI answerer writes (PRD 3.1 "answered by the Store AI or
  // seller"); 'ai' is NOT a legal value.
  answeredBy: z.union([z.literal('store_ai'), z.literal('seller'), z.null()]),
  createdAt: z.string(),
  answeredAt: z.string().nullable(),
});

export const SendChatMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  requestHuman: z.boolean().default(false),
});

export const UpdateStoreAIConfigSchema = z.object({
  enabled: z.boolean().optional(),
  personaName: z.string().min(1).max(80).optional(),
  tone: z.string().min(1).max(60).optional(),
  systemRules: z.string().max(4000).optional(),
  faqs: z.array(z.object({ question: z.string(), answer: z.string() })).max(50).optional(),
  capabilities: z
    .object({
      checkStock: z.boolean(),
      recommendProducts: z.boolean(),
      checkOrderStatus: z.boolean(),
      prepareCartActions: z.boolean(),
    })
    .optional(),
  autoEscalateOnUncertainty: z.boolean().optional(),
});

export const SubmitLeadFormSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().max(40).optional(),
  subject: z.string().trim().max(160).default('Storefront Inquiry'),
  message: z.string().trim().min(2).max(4000),
  sourcePage: z.string().trim().max(60).default('home'),
});

const CreateDiscountObjectSchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  description: z.string().trim().max(240).default(''),
  type: z.enum(['percentage', 'fixed']),
  value: z.number().int().positive(),
  minOrderCents: z.number().int().nonnegative().default(0),
  maxUses: z.number().int().positive().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  isActive: z.boolean().default(true),
});

const PERCENTAGE_BOUNDS_MESSAGE = {
  message: 'Percentage discounts must be between 1 and 100',
  path: ['value'] as PropertyKey[],
};

export const CreateDiscountSchema = CreateDiscountObjectSchema.refine(
  // percentage discounts >100 are silently clamped at checkout (pricing.ts)
  // but made seller dashboards show impossible configs.
  (d) => d.type !== 'percentage' || d.value <= 100,
  PERCENTAGE_BOUNDS_MESSAGE
);

export const UpdateDiscountSchema = CreateDiscountObjectSchema.partial().refine(
  // Partial-safe: only enforced when both type and value are provided.
  (d) => d.type === undefined || d.value === undefined || d.type !== 'percentage' || d.value <= 100,
  PERCENTAGE_BOUNDS_MESSAGE
);

export const UpsertShippingProfileSchema = z.object({
  name: z.string().min(1).max(80).default('Standard Shipping'),
  region: z.string().min(2).max(40).default('GLOBAL'),
  flatRateCents: z.number().int().nonnegative().default(0),
  freeShippingThresholdCents: z.number().int().nonnegative().nullable().optional(),
  localPickupEnabled: z.boolean().default(false),
  estimatedDays: z.string().max(60).default('3-5 business days'),
  taxRateBps: z.number().int().min(0).max(5000).default(0),
});

export const UpdateStoreWebsiteSchema = z.object({
  templateId: z.string().min(1).max(80).optional(),
  draftAst: PageBuilderASTSchema,
  publish: z.boolean().default(false),
});

export const CreateStoreContentSchema = z.object({
  /** ARCH-05: the kind enum is the shared STORE_CONTENT_KINDS tuple — one home. */
  kind: z.enum(STORE_CONTENT_KINDS),
  slug: z.string().max(80).optional(),
  title: z.string().min(1).max(160),
  body: z.string().max(20000).default(''),
  mediaUrl: SafeUrlSchema.optional(),
  mimeType: z.string().max(80).optional(),
  isPublished: z.boolean().default(true),
});

export const AdminModerateSchema = z.object({
  status: z.enum(['active', 'suspended', 'published', 'flagged', 'hidden']),
  isFeatured: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Store blog/news posts (owner directive 2026-12-20 09:28Z residual — the
// "blog or news" core page class, the last unclaimed OWNER-BIZSITE-PARITY
// lane). Posts are plain-text content: every seller-authored string is
// sanitizeText'd at the API boundary and the storefront renders paragraphs,
// never raw HTML — so the XSS surface is the empty set by construction
// (ARCH-02 rule: the validation boundary is the sanitization boundary).
// ---------------------------------------------------------------------------

export const STORE_POST_STATUSES = ['draft', 'published'] as const;
export type StorePostStatus = (typeof STORE_POST_STATUSES)[number];

export const STORE_POST_SLUG_REGEX = /^[a-z0-9-]+$/;

export const CreateStorePostSchema = z.object({
  title: z.string().min(1).max(120),
  /** Per-store unique, lowercase alphanumeric + hyphens. Omitted = the API
   * derives a deterministic slug from the sanitized title (WordPress
   * post-name convention); conflicting slugs surface as 409 POST_SLUG_TAKEN. */
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(STORE_POST_SLUG_REGEX, 'Slug must be lowercase alphanumeric and hyphens')
    .optional(),
  /** Optional standfirst used for cards + meta descriptions; the storefront
   * never auto-truncates the body to fake one (honesty rule). */
  excerpt: z.string().max(300).default(''),
  body: z.string().min(1).max(20000),
  coverUrl: SafeImageUrlSchema.optional(),
  status: z.enum(STORE_POST_STATUSES).default('draft'),
});

export const UpdateStorePostSchema = z
  .object({
    title: z.string().min(1).max(120).optional(),
    slug: z
      .string()
      .min(1)
      .max(80)
      .regex(STORE_POST_SLUG_REGEX, 'Slug must be lowercase alphanumeric and hyphens')
      .optional(),
    excerpt: z.string().max(300).nullable().optional(),
    body: z.string().min(1).max(20000).optional(),
    coverUrl: SafeImageUrlSchema.nullable().optional(),
    status: z.enum(STORE_POST_STATUSES).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Empty update' });

/** Deterministic post slug from a (already sanitized) title — mirrors the
 * CreateStoreSchema slug charset exactly so the UNIQUE(store_id, slug) index
 * never sees anything the regex would reject. Pure + shared so the API and
 * the seller UI derive IDENTICAL slugs from the same title.
 *
 * ReDoS history: the regex forms of the dash trims (`/^^-+|-+$/` and even the
 * individually anchored `/$-+$/`) were flagged `js/polynomial-redos` (HIGH)
 * by CodeQL on the #517/#518 merges — an end-anchored quantifier backtracks
 * across every position of a hyphen run that is not at the string end. The
 * implementation below scans with a single forward pass and keeps exactly ONE
 * quantifier-free single-character class (the combining-mark strip), so no
 * quantifier ever backtracks over attacker-controlled input. Output is
 * byte-for-byte identical to the shipped pipeline
 * fold -> "runs collapse to '-'" -> leading trim -> trailing trim ->
 * slice(0, 80) -> trailing trim. */
export function slugifyStorePostTitle(title: string): string {
  const folded = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

  const isPostSlugChar = (ch: string): boolean =>
    (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');

  // Fold: every run of non-[a-z0-9] characters becomes one '-'; leading runs
  // are dropped outright and trailing runs are never emitted (the dash is
  // only materialized when a following alnum character needs a separator).
  let folded2 = '';
  let pendingRun = false;
  for (const ch of folded) {
    if (isPostSlugChar(ch)) {
      if (pendingRun && folded2.length > 0) folded2 += '-';
      folded2 += ch;
      pendingRun = false;
    } else {
      pendingRun = true;
    }
  }

  // Clamp to the 80-char schema cap, then trim any trailing dash the clamp
  // can expose — exactly what the shipped slice+trim did.
  let clamped = folded2.slice(0, 80);
  while (clamped.endsWith('-')) clamped = clamped.slice(0, -1);
  return clamped || 'post';
}
