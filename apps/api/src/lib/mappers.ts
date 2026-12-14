import type {
  ChatConversationDTO,
  ChatMessageDTO,
  OrderDTO,
  OrderItemDTO,
  ProductDTO,
  ProductVariantDTO,
  StoreDTO,
  StoreWebsiteDTO,
} from '@easyshop/shared';

export function mapStoreRow(row: Record<string, any>): StoreDTO {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    slug: String(row.slug),
    name: String(row.name),
    tagline: String(row.tagline ?? ''),
    description: String(row.description ?? ''),
    categoryId: String(row.category_id),
    subcategoryId: String(row.subcategory_id),
    logoUrl: row.logo_url ?? null,
    coverUrl: row.cover_url ?? null,
    status: row.status ?? 'active',
    isFeatured: Boolean(row.is_featured),
    ratingAvg: Number(row.rating_avg ?? 0),
    ratingCount: Number(row.rating_count ?? 0),
    followerCount: Number(row.follower_count ?? 0),
    productCount: Number(row.product_count ?? 0),
    salesCount: Number(row.sales_count ?? 0),
    currency: String(row.currency ?? 'USD'),
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    ogImageUrl: row.og_image_url ?? null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function mapVariantRow(row: Record<string, any>): ProductVariantDTO {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    title: String(row.title),
    sku: row.sku ?? null,
    priceCents: Number(row.price_cents ?? 0),
    stockQty: Number(row.stock_qty ?? 0),
    options: (row.options && typeof row.options === 'object' ? row.options : {}) as Record<string, string>,
    imageUrl: row.image_url ?? null,
    isDefault: Boolean(row.is_default),
  };
}

export function mapProductRow(
  row: Record<string, any>,
  opts?: { store?: Record<string, any> | null; variants?: Record<string, any>[] }
): ProductDTO {
  const storeRel = opts?.store ?? (row.stores && typeof row.stores === 'object' ? row.stores : null);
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
    fulfillmentType: row.fulfillment_type ?? 'physical',
    categoryId: String(row.category_id),
    subcategoryId: String(row.subcategory_id),
    priceCents: Number(row.price_cents ?? 0),
    compareAtPriceCents: row.compare_at_price_cents != null ? Number(row.compare_at_price_cents) : null,
    sku: row.sku != null && String(row.sku).trim() !== '' ? String(row.sku) : undefined,
    stockQty: Number(row.stock_qty ?? 0),
    trackInventory: Boolean(row.track_inventory ?? true),
    digitalFileUrl: row.digital_file_url ?? null,
    serviceDurationMins: row.service_duration_mins != null ? Number(row.service_duration_mins) : null,
    serviceSlots: Array.isArray(row.service_slots) ? row.service_slots : [],
    wholesaleTiers: Array.isArray(row.wholesale_tiers) ? row.wholesale_tiers : [],
    images: Array.isArray(row.images) ? row.images : [],
    specs: row.specs && typeof row.specs === 'object' ? row.specs : {},
    tags: Array.isArray(row.tags) ? row.tags : [],
    status: row.status ?? 'active',
    isFeatured: Boolean(row.is_featured),
    ratingAvg: Number(row.rating_avg ?? 0),
    ratingCount: Number(row.rating_count ?? 0),
    salesCount: Number(row.sales_count ?? 0),
    ...(rawVariants ? { variants: rawVariants.map(mapVariantRow) } : {}),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function mapWebsiteRow(row: Record<string, any>): StoreWebsiteDTO {
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    templateId: String(row.template_id ?? 'minimal-editorial'),
    draftAst: row.draft_ast,
    publishedAst: row.published_ast ?? null,
    publishedAt: row.published_at ?? null,
    version: Number(row.version ?? 1),
  };
}

export function mapChatConversationRow(row: Record<string, any>): ChatConversationDTO {
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    customerId: row.customer_id ? String(row.customer_id) : '',
    ...(row.profiles?.full_name
      ? { customerName: String(row.profiles.full_name) }
      : row.customer_id
        ? {}
        : { customerName: 'Guest visitor' }),
    ...(row.stores?.name ? { storeName: String(row.stores.name), storeSlug: String(row.stores.slug) } : {}),
    mode: row.mode ?? 'ai',
    escalatedReason: row.escalated_reason ?? null,
    unreadBySeller: Number(row.unread_by_seller ?? 0),
    unreadByCustomer: Number(row.unread_by_customer ?? 0),
    lastMessageAt: String(row.last_message_at ?? row.created_at ?? new Date().toISOString()),
  };
}

export function mapChatMessageRow(row: Record<string, any>): ChatMessageDTO {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    senderId: row.sender_id ?? null,
    senderRole: row.sender_role ?? 'system',
    content: String(row.content ?? ''),
    metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function extractOrderItemImageUrl(row: Record<string, any>): string | null {
  if (typeof row.image_url === 'string' && row.image_url.trim().length > 0) {
    return row.image_url.trim();
  }
  const prod = row.products;
  const imgs = Array.isArray(prod) ? prod[0]?.images : prod?.images;
  if (Array.isArray(imgs)) {
    const first = imgs.find((u): u is string => typeof u === 'string' && u.trim().length > 0);
    if (first) return first.trim();
  }
  return null;
}

export function mapOrderItemRow(row: Record<string, any>): OrderItemDTO {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    variantId: row.variant_id ?? null,
    title: String(row.title),
    variantTitle: row.variant_title ?? null,
    fulfillmentType: row.fulfillment_type ?? 'physical',
    quantity: Number(row.quantity ?? 1),
    unitPriceCents: Number(row.unit_price_cents ?? 0),
    lineTotalCents: Number(row.line_total_cents ?? 0),
    digitalDownloadUrl: row.digital_download_url ?? null,
    serviceSlot: row.service_slot ?? null,
    imageUrl: extractOrderItemImageUrl(row),
  };
}

export function mapOrderRow(row: Record<string, any>, items: Record<string, any>[] = []): OrderDTO {
  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    customerId: String(row.customer_id),
    storeId: String(row.store_id),
    ...(row.stores?.name ? { storeName: String(row.stores.name), storeSlug: String(row.stores.slug) } : {}),
    ...(row.stores?.currency ? { storeCurrency: String(row.stores.currency) } : {}),
    status: row.status ?? 'pending',
    paymentMethod: row.payment_method ?? 'simulated_card',
    paymentStatus: row.payment_status ?? 'paid',
    subtotalCents: Number(row.subtotal_cents ?? 0),
    discountCents: Number(row.discount_cents ?? 0),
    shippingCents: Number(row.shipping_cents ?? 0),
    taxCents: Number(row.tax_cents ?? 0),
    totalCents: Number(row.total_cents ?? 0),
    discountCode: row.discount_code ?? null,
    shippingAddress: row.shipping_address ?? null,
    trackingNumber: row.tracking_number ?? null,
    notes: row.notes ?? null,
    items: items.map(mapOrderItemRow),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
  };
}
