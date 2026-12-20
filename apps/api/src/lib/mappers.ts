import type {
  ChatConversationDTO,
  ChatMessageDTO,
  FulfillmentType,
  OrderDTO,
  OrderItemDTO,
  OrderStatus,
  PageBuilderAST,
  ProductDTO,
  ProductVariantDTO,
  SizeGuideDTO,
  StoreDTO,
  StoreWebsiteDTO,
} from '@easyshop/shared';

/**
 * A PostgREST wire row: JSON-shaped, its keys unknown at compile time. The
 * mappers are the single trust boundary between the database wire shape and
 * the DTOs — scalar reads go through String()/Number() coercion, passthrough
 * fields carry an explicit `as` claim for the DTO shape, and embedded
 * relations are narrowed with `relRow` below. Replaces the phase-1
 * `Record<string, any>` rows (RFC-001 phase 2: no `any` in the codebase).
 */
export type DbRow = { [key: string]: unknown };

/**
 * Narrow an embedded relation (`select="...,stores(*)"` returns the joined
 * row as a JSON object). Null/scalar values narrow to null exactly like the
 * previous optional-chain reads treated them: absent. Arrays pass through
 * (an embedded array's string-keyed reads are undefined — identical to the
 * pre-typed behavior).
 */
function relRow(value: unknown): DbRow | null {
  return value !== null && typeof value === 'object' ? (value as DbRow) : null;
}

export function mapStoreRow(row: DbRow): StoreDTO {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    slug: String(row.slug),
    name: String(row.name),
    tagline: String(row.tagline ?? ''),
    description: String(row.description ?? ''),
    categoryId: String(row.category_id),
    subcategoryId: String(row.subcategory_id),
    logoUrl: (row.logo_url as string | null) ?? null,
    coverUrl: (row.cover_url as string | null) ?? null,
    status: (row.status as StoreDTO['status'] | undefined) ?? 'active',
    isFeatured: Boolean(row.is_featured),
    ratingAvg: Number(row.rating_avg ?? 0),
    ratingCount: Number(row.rating_count ?? 0),
    followerCount: Number(row.follower_count ?? 0),
    productCount: Number(row.product_count ?? 0),
    salesCount: Number(row.sales_count ?? 0),
    currency: String(row.currency ?? 'USD'),
    seoTitle: (row.seo_title as string | null) ?? null,
    seoDescription: (row.seo_description as string | null) ?? null,
    ogImageUrl: (row.og_image_url as string | null) ?? null,
    whatsappPhone: (row.whatsapp_phone as string | null) ?? null,
    messengerUsername: (row.messenger_username as string | null) ?? null,
    contactPhone: (row.contact_phone as string | null) ?? null,
    addressLine: (row.address_line as string | null) ?? null,
    addressCity: (row.address_city as string | null) ?? null,
    addressCountry: (row.address_country as string | null) ?? null,
    // JSONB columns come back as arrays/objects already; pass them through
    // only when they have the expected shape so a hand-edited row can never
    // smuggle junk into the DTO (defensive mirror of the variant options map).
    openingHours: isOpeningHoursShape(row.opening_hours)
      ? (row.opening_hours as NonNullable<StoreDTO['openingHours']>)
      : null,
    socialLinks: isSocialLinksShape(row.social_links)
      ? (row.social_links as NonNullable<StoreDTO['socialLinks']>)
      : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function isOpeningHoursShape(value: unknown): value is NonNullable<StoreDTO['openingHours']> {
  if (!Array.isArray(value) || value.length > 7) return false;
  const days = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return false;
    const e = entry as Record<string, unknown>;
    if (typeof e.day !== 'string' || typeof e.open !== 'string' || typeof e.close !== 'string') return false;
    days.add(e.day);
  }
  return days.size === value.length;
}

function isSocialLinksShape(value: unknown): value is NonNullable<StoreDTO['socialLinks']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every((v) => typeof v === 'string' && v.length > 0);
}

export function mapVariantRow(row: DbRow): ProductVariantDTO {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    title: String(row.title),
    sku: (row.sku as string | null) ?? null,
    priceCents: Number(row.price_cents ?? 0),
    stockQty: Number(row.stock_qty ?? 0),
    options: (row.options && typeof row.options === 'object' ? row.options : {}) as Record<string, string>,
    imageUrl: (row.image_url as string | null) ?? null,
    isDefault: Boolean(row.is_default),
  };
}

export function mapProductRow(
  row: DbRow,
  opts?: { store?: DbRow | null; variants?: DbRow[] }
): ProductDTO {
  const storeRel = opts?.store ?? relRow(row.stores);
  const rawVariants = opts?.variants ?? (Array.isArray(row.product_variants) ? row.product_variants : undefined);

  return {
    id: String(row.id),
    storeId: String(row.store_id),
    ...(storeRel
      ? {
          storeName: String(storeRel.name),
          storeSlug: String(storeRel.slug),
          ...(storeRel.currency ? { storeCurrency: String(storeRel.currency) } : {}),
        }
      : {}),
    slug: String(row.slug),
    title: String(row.title),
    subtitle: String(row.subtitle ?? ''),
    description: String(row.description ?? ''),
    brand: String(row.brand ?? ''),
    fulfillmentType: (row.fulfillment_type as FulfillmentType | undefined) ?? 'physical',
    categoryId: String(row.category_id),
    subcategoryId: String(row.subcategory_id),
    priceCents: Number(row.price_cents ?? 0),
    compareAtPriceCents: row.compare_at_price_cents != null ? Number(row.compare_at_price_cents) : null,
    sku: row.sku != null && String(row.sku).trim() !== '' ? String(row.sku) : undefined,
    stockQty: Number(row.stock_qty ?? 0),
    trackInventory: Boolean(row.track_inventory ?? true),
    digitalFileUrl: (row.digital_file_url as string | null) ?? null,
    serviceDurationMins: row.service_duration_mins != null ? Number(row.service_duration_mins) : null,
    serviceSlots: Array.isArray(row.service_slots)
      ? (row.service_slots as ProductDTO['serviceSlots'])
      : [],
    wholesaleTiers: Array.isArray(row.wholesale_tiers)
      ? (row.wholesale_tiers as ProductDTO['wholesaleTiers'])
      : [],
    images: Array.isArray(row.images) ? (row.images as string[]) : [],
    specs: (row.specs && typeof row.specs === 'object' ? row.specs : {}) as Record<string, string>,
    // Optional size chart (migration 2018). Shape was validated + sanitized by
    // shared SizeGuideSchema at the write boundary, so it flows through verbatim.
    ...(row.size_guide && typeof row.size_guide === 'object'
      ? { sizeGuide: row.size_guide as SizeGuideDTO }
      : {}),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    status: (row.status as ProductDTO['status'] | undefined) ?? 'active',
    isFeatured: Boolean(row.is_featured),
    ratingAvg: Number(row.rating_avg ?? 0),
    ratingCount: Number(row.rating_count ?? 0),
    salesCount: Number(row.sales_count ?? 0),
    ...(rawVariants ? { variants: rawVariants.map(mapVariantRow) } : {}),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function mapWebsiteRow(row: DbRow): StoreWebsiteDTO {
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    templateId: String(row.template_id ?? 'minimal-editorial'),
    draftAst: row.draft_ast as PageBuilderAST,
    publishedAst: (row.published_ast as PageBuilderAST | null) ?? null,
    publishedAt: (row.published_at as string | null) ?? null,
    version: Number(row.version ?? 1),
  };
}

export function mapChatConversationRow(row: DbRow): ChatConversationDTO {
  const profile = relRow(row.profiles);
  const storeRel = relRow(row.stores);
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    customerId: row.customer_id ? String(row.customer_id) : '',
    ...(profile?.full_name
      ? { customerName: String(profile.full_name) }
      : row.customer_id
        ? {}
        : { customerName: 'Guest visitor' }),
    ...(storeRel?.name ? { storeName: String(storeRel.name), storeSlug: String(storeRel.slug) } : {}),
    mode: (row.mode as ChatConversationDTO['mode'] | undefined) ?? 'ai',
    escalatedReason: (row.escalated_reason as string | null) ?? null,
    unreadBySeller: Number(row.unread_by_seller ?? 0),
    unreadByCustomer: Number(row.unread_by_customer ?? 0),
    lastMessageAt: String(row.last_message_at ?? row.created_at ?? new Date().toISOString()),
  };
}

export function mapChatMessageRow(row: DbRow): ChatMessageDTO {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    senderId: (row.sender_id as string | null) ?? null,
    senderRole: (row.sender_role as ChatMessageDTO['senderRole'] | undefined) ?? 'system',
    content: String(row.content ?? ''),
    metadata: (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function extractOrderItemImageUrl(row: DbRow): string | null {
  if (typeof row.image_url === 'string' && row.image_url.trim().length > 0) {
    return row.image_url.trim();
  }
  const prod = row.products;
  const firstProduct = Array.isArray(prod) ? prod[0] : prod;
  const imgs = relRow(firstProduct)?.images;
  if (Array.isArray(imgs)) {
    const first = imgs.find((u): u is string => typeof u === 'string' && u.trim().length > 0);
    if (first) return first.trim();
  }
  return null;
}

export function mapOrderItemRow(row: DbRow): OrderItemDTO {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    variantId: (row.variant_id as string | null) ?? null,
    title: String(row.title),
    variantTitle: (row.variant_title as string | null) ?? null,
    fulfillmentType: (row.fulfillment_type as FulfillmentType | undefined) ?? 'physical',
    quantity: Number(row.quantity ?? 1),
    unitPriceCents: Number(row.unit_price_cents ?? 0),
    lineTotalCents: Number(row.line_total_cents ?? 0),
    digitalDownloadUrl: (row.digital_download_url as string | null) ?? null,
    serviceSlot: (row.service_slot as Record<string, unknown> | null) ?? null,
    imageUrl: extractOrderItemImageUrl(row),
  };
}

export function mapOrderRow(row: DbRow, items: DbRow[] = []): OrderDTO {
  const storeRel = relRow(row.stores);
  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    customerId: String(row.customer_id),
    storeId: String(row.store_id),
    ...(storeRel && storeRel.name ? { storeName: String(storeRel.name), storeSlug: String(storeRel.slug) } : {}),
    ...(storeRel && storeRel.currency ? { storeCurrency: String(storeRel.currency) } : {}),
    status: (row.status as OrderStatus | undefined) ?? 'pending',
    paymentMethod: (row.payment_method as OrderDTO['paymentMethod'] | undefined) ?? 'simulated_card',
    paymentStatus: (row.payment_status as OrderDTO['paymentStatus'] | undefined) ?? 'paid',
    subtotalCents: Number(row.subtotal_cents ?? 0),
    discountCents: Number(row.discount_cents ?? 0),
    shippingCents: Number(row.shipping_cents ?? 0),
    taxCents: Number(row.tax_cents ?? 0),
    totalCents: Number(row.total_cents ?? 0),
    discountCode: (row.discount_code as string | null) ?? null,
    shippingAddress: (row.shipping_address as Record<string, unknown> | null) ?? null,
    trackingNumber: (row.tracking_number as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    items: items.map(mapOrderItemRow),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
  };
}
