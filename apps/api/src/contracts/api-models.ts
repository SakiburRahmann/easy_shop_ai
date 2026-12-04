/**
 * Response DTOs for catalog/storefront reads.
 * Field names follow Lane 1's live Postgres schema (probed via PostgREST):
 * monetary values are integer cents, taxonomy ids are text slugs.
 */

export type ListingType = 'physical' | 'digital' | 'service';

export interface StoreCard {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  categoryId: string;
  subcategoryId: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  ratingAvg: number;
  ratingCount: number;
  followerCount: number;
  productCount: number;
  salesCount: number;
  isFeatured: boolean;
  /** Up to 4 top-product thumbnails for directory cards. */
  previewProducts: StorePreviewProduct[];
  /** Present when the caller is authenticated and follows the store. */
  isFollowing?: boolean;
}

export interface StorePreviewProduct {
  id: string;
  slug: string;
  title: string;
  image: string | null;
  priceCents: number;
}

export interface StoreDetail extends Omit<StoreCard, 'previewProducts'> {
  description: string | null;
  currency: string;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
  createdAt: string;
  previewProducts: StorePreviewProduct[];
}

export interface ProductTier {
  minQty: number;
  unitPriceCents: number;
}

export interface ProductCard {
  id: string;
  slug: string;
  storeId: string;
  storeSlug: string;
  storeName: string;
  title: string;
  subtitle: string | null;
  categoryId: string;
  subcategoryId: string | null;
  listingType: ListingType;
  priceCents: number;
  compareAtPriceCents: number | null;
  image: string | null;
  ratingAvg: number;
  ratingCount: number;
  salesCount: number;
  stockQty: number | null;
  isFeatured: boolean;
}

export interface ProductVariant {
  id: string;
  title: string;
  options: Record<string, string> | null;
  priceCents: number | null;
  stockQty: number;
  imageUrl: string | null;
  isDefault: boolean;
}

export interface ProductDetail extends ProductCard {
  description: string | null;
  brand: string | null;
  sku: string | null;
  images: string[];
  tags: string[];
  specs: Record<string, unknown> | null;
  wholesaleTiers: ProductTier[] | null;
  trackInventory: boolean;
  serviceDurationMins: number | null;
  currency: string;
  variants: ProductVariant[];
  /** Upsell/cross-sell suggestions ("Frequently bought together" / same category). */
  related: ProductCard[];
  /** Live catalog facts the Store AI and PDP both rely on. */
  inStock: boolean;
}

export interface ProductFacets {
  categories: Array<{ id: string; count: number }>;
  listingTypes: Array<{ id: ListingType; count: number }>;
  priceBuckets: Array<{ label: string; count: number }>;
}

export interface StoreReviewDto {
  id: string;
  storeId: string;
  userId: string;
  userName: string | null;
  userAvatar: string | null;
  rating: number;
  title: string | null;
  body: string;
  createdAt: string;
}

export interface ProductReviewDto {
  id: string;
  productId: string;
  userId: string;
  userName: string | null;
  userAvatar: string | null;
  rating: number;
  title: string | null;
  body: string;
  images: string[];
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface CartLine {
  id: string;
  productId: string;
  productSlug: string;
  title: string;
  image: string | null;
  variantId: string | null;
  variantTitle: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  listingType: ListingType;
  serviceSlot: string | null;
  stockQty: number | null;
  storeId: string;
  storeName: string;
  storeSlug: string;
}

export interface CartGroup {
  storeId: string;
  storeSlug: string;
  storeName: string;
  lines: CartLine[];
  subtotalCents: number;
  /** Cheapest matching shipping option if the store ships physical goods. */
  estimatedShippingCents: number | null;
  freeShippingThresholdCents: number | null;
  currency: string;
}

export interface CartView {
  items: CartLine[];
  groups: CartGroup[];
  subtotalCents: number;
  totalQuantity: number;
}

export interface OrderDto {
  id: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  customerEmail: string | null;
  status: string;
  fulfillmentTypes: ListingType[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  discountCode: string | null;
  paymentMethod: string;
  paymentStatus: string;
  shippingAddress: Record<string, unknown> | null;
  trackingNumber: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDto[];
}

export interface OrderItemDto {
  id: string;
  productId: string;
  productSlug: string | null;
  title: string;
  image: string | null;
  variantId: string | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  fulfillmentType: ListingType;
  serviceSlot: string | null;
  /** Present for digital items once payment is confirmed. */
  downloadUrl: string | null;
}

export interface DiscountQuote {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  discountCents: number;
  description: string | null;
  valid: boolean;
  reason: string | null;
}
