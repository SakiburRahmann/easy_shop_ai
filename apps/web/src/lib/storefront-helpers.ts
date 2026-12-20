import type { ChatConversationDTO, ChatMessageDTO, PageBuilderAST, PageSection, ProductDTO } from '@easyshop/shared';

export interface SendStoreChatApiData {
  conversation: ChatConversationDTO;
  messages?: ChatMessageDTO[];
  userMessage?: ChatMessageDTO | null;
  assistantMessage?: ChatMessageDTO | null;
  escalated?: boolean;
}

/**
 * Normalizes POST /stores/:storeId/chat/messages responses whether the API
 * returns `{ userMessage, assistantMessage, conversation }` or `{ messages, conversation }`,
 * merging safely without ever returning undefined or duplicate message IDs.
 */
export function mergeStoreChatTurn(
  existing: ChatMessageDTO[],
  response: SendStoreChatApiData
): ChatMessageDTO[] {
  if (Array.isArray(response.messages) && response.messages.length > 0) {
    return response.messages;
  }
  const incoming = [response.userMessage, response.assistantMessage].filter(
    (msg): msg is ChatMessageDTO => Boolean(msg && msg.id)
  );
  if (incoming.length === 0) return existing;

  const seen = new Set(existing.map((m) => m.id));
  const merged = [...existing];
  for (const msg of incoming) {
    if (seen.has(msg.id)) {
      const idx = merged.findIndex((m) => m.id === msg.id);
      if (idx >= 0) merged[idx] = msg;
    } else {
      seen.add(msg.id);
      merged.push(msg);
    }
  }
  return merged;
}

export function resolveStoreAiMeta(payload: {
  store: { name: string };
  ai?: { enabled: boolean; personaName: string } | null;
  aiChat?: { enabled: boolean; personaName: string } | null;
}): { enabled: boolean; personaName: string } {
  const src = payload.aiChat ?? payload.ai;
  return {
    enabled: src ? Boolean(src.enabled) : true,
    personaName: src?.personaName?.trim() || `${payload.store.name} Concierge`,
  };
}

export function getCardHoverClass(
  hoverEffect: PageSection['animation']['hoverEffect'] | undefined,
  reducedMotion: boolean | null,
  animationPreset: PageBuilderAST['theme']['animationPreset']
): string {
  if (reducedMotion || animationPreset === 'none' || hoverEffect === 'none') {
    return '';
  }
  switch (hoverEffect) {
    case 'scale':
      return 'transition-transform duration-300 hover:scale-[1.015]';
    case 'glow':
      return 'transition-all duration-300 hover:shadow-lg hover:ring-1 hover:ring-current/20';
    case 'underline':
      return 'transition-colors duration-200 hover:underline underline-offset-4';
    case 'lift':
    default:
      return 'transition-all duration-200 hover:-translate-y-1 hover:shadow-md';
  }
}

export function buildNewsletterLeadPayload(email: string, activePageSlug: string) {
  return {
    name: 'Newsletter Subscriber',
    email: email.trim().toLowerCase(),
    subject: 'Newsletter Signup',
    message: `Subscribed via storefront newsletter banner on page "${activePageSlug || 'home'}".`,
    sourcePage: activePageSlug || 'home',
  };
}
export interface StorefrontNavItem {
  id: string;
  label: string;
  href: string;
  pageSlug?: string;
}

export type StorefrontNavAction =
  | { type: 'page'; slug: string }
  | { type: 'scroll'; sectionId: string }
  | { type: 'internal_route'; href: string }
  | { type: 'external_url'; href: string }
  | { type: 'noop' };

export function resolveStorefrontNavAction(
  rawHref: string,
  pages: PageBuilderAST['pages']
): StorefrontNavAction {
  const href = rawHref.trim();
  // eslint-disable-next-line no-control-regex -- intentional: control characters in nav hrefs are hostile
  if (!href || /[\u0000-\u001F\u007F]/.test(href)) return { type: 'noop' };

  if (href.startsWith('#')) {
    const target = href.slice(1).trim();
    if (!target) {
      return { type: 'page', slug: pages[0]?.slug || 'home' };
    }
    if (pages.some((p) => p.slug === target)) {
      return { type: 'page', slug: target };
    }
    return { type: 'scroll', sectionId: target };
  }

  if (/^https?:\/\//i.test(href)) {
    return { type: 'external_url', href };
  }

  if (href.startsWith('/')) {
    if (href.startsWith('//') || href.startsWith('/\\')) {
      return { type: 'noop' };
    }
    return { type: 'internal_route', href };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    return { type: 'noop' };
  }

  if (pages.some((p) => p.slug === href)) {
    return { type: 'page', slug: href };
  }

  return { type: 'scroll', sectionId: href };
}

export function buildStorefrontMobileNavItems(ast: PageBuilderAST): StorefrontNavItem[] {
  const items: StorefrontNavItem[] = [];
  const seenHrefs = new Set<string>();
  const seenPageSlugs = new Set<string>();

  for (const item of ast.header.navItems) {
    const action = resolveStorefrontNavAction(item.href, ast.pages);
    const normHref = item.href.trim();
    if (!normHref || seenHrefs.has(normHref)) continue;
    seenHrefs.add(normHref);
    const pageSlug = action.type === 'page' ? action.slug : undefined;
    if (pageSlug) seenPageSlugs.add(pageSlug);
    items.push({
      id: item.id,
      label: item.label,
      href: normHref,
      pageSlug,
    });
  }

  for (const page of ast.pages) {
    if (seenPageSlugs.has(page.slug)) continue;
    const hashHref = `#${page.slug}`;
    if (seenHrefs.has(hashHref)) continue;
    seenPageSlugs.add(page.slug);
    seenHrefs.add(hashHref);
    items.push({
      id: `page-${page.slug}`,
      label: page.title,
      href: hashHref,
      pageSlug: page.slug,
    });
  }

  return items;
}

export type StorefrontAddToCartPlan =
  | {
      kind: 'add';
      productId: string;
      variantId: string | null;
      serviceSlot: ProductDTO['serviceSlots'][number] | null;
    }
  | {
      kind: 'redirect';
      href: string;
      reason: 'unavailable' | 'select_slot' | 'select_variant';
    };

/**
 * Decides how storefront quick-add should handle a product: picks the default/in-stock
 * variant and first open service slot when unambiguous, or routes to the PDP when
 * slot/variant choice is required or inventory is exhausted.
 */
export function buildStorefrontAddToCartPlan(product: ProductDTO): StorefrontAddToCartPlan {
  const pdpHref = `/product/${product.slug}`;
  const variants = product.variants ?? [];
  if (variants.length > 0) {
    const defaultVariant = variants.find((v) => v.isDefault);
    const chosen =
      (defaultVariant && (!product.trackInventory || defaultVariant.stockQty > 0) ? defaultVariant : null) ??
      variants.find((v) => !product.trackInventory || v.stockQty > 0) ??
      null;
    if (!chosen) {
      return { kind: 'redirect', href: pdpHref, reason: 'unavailable' };
    }
    if (product.fulfillmentType === 'service') {
      const slot = (product.serviceSlots ?? []).find((s) => s.available !== false) ?? null;
      if (!slot) {
        return { kind: 'redirect', href: pdpHref, reason: 'select_slot' };
      }
      return { kind: 'add', productId: product.id, variantId: chosen.id, serviceSlot: slot };
    }
    return { kind: 'add', productId: product.id, variantId: chosen.id, serviceSlot: null };
  }

  if (product.trackInventory && product.stockQty <= 0) {
    return { kind: 'redirect', href: pdpHref, reason: 'unavailable' };
  }

  if (product.fulfillmentType === 'service') {
    const slot = (product.serviceSlots ?? []).find((s) => s.available !== false) ?? null;
    if (!slot) {
      return { kind: 'redirect', href: pdpHref, reason: 'select_slot' };
    }
    return { kind: 'add', productId: product.id, variantId: null, serviceSlot: slot };
  }

  return { kind: 'add', productId: product.id, variantId: null, serviceSlot: null };
}


const SAFE_RASTER_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i;

/**
 * Defense-in-depth image URL sanitizer for storefront rendering (charter §2.2 / §5.4).
 * Allows https:, http:, safe root-relative paths (not //), and base64 raster data URIs;
 * blocks javascript:, vbscript:, data:text/html, and data:image/svg+xml (XSS vector).
 */
export function sanitizeStorefrontImageUrl(raw?: string | null): string | null {
  const clean = (raw ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("/") && !clean.startsWith("//")) {
    return clean;
  }
  if (SAFE_RASTER_DATA_IMAGE_RE.test(clean)) {
    return clean;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export interface StorefrontFaqItem {
  question: string;
  answer: string;
}

/**
 * Extracts visible FAQ Q&A pairs from the active storefront page AST so
 * client-side JSON-LD can emit schema.org/FAQPage when FAQ sections render.
 */
export function extractStorefrontFaqItems(
  ast: PageBuilderAST | null | undefined,
  activePageSlug?: string
): StorefrontFaqItem[] {
  if (!ast || !Array.isArray(ast.pages) || ast.pages.length === 0) return [];
  const targetSlug = (activePageSlug || "home").trim().toLowerCase();
  const page = ast.pages.find((p) => p.slug === targetSlug) ?? ast.pages[0];
  if (!page || !Array.isArray(page.sections)) return [];
  const out: StorefrontFaqItem[] = [];
  for (const section of page.sections) {
    if (!section.visible || section.type !== "faq_accordion") continue;
    const rawItems = (section.props as Record<string, unknown> | undefined)?.items;
    if (!Array.isArray(rawItems)) continue;
    for (const row of rawItems) {
      if (!row || typeof row !== "object") continue;
      const q = String((row as Record<string, unknown>).question ?? "").trim();
      const a = String((row as Record<string, unknown>).answer ?? "").trim();
      if (q && a) {
        out.push({ question: q.slice(0, 300), answer: a.slice(0, 1000) });
      }
      if (out.length >= 20) return out;
    }
  }
  return out;
}

/**
 * Single source of truth for when the storefront chat FAB renders (owner
 * directive 2026-12-20 15:26Z: exactly ONE chat affordance — a viewport-fixed
 * icon at the bottom-right, gated on the editor's "Show Store AI Button"
 * toggle). StoreContactFloat stacks above it only when this returns true, so
 * the launcher condition and the float offset can never drift apart.
 */
export function isStoreChatLauncherVisible(input: {
  aiEnabled: boolean;
  showChat: boolean;
  chatOpen: boolean;
}): boolean {
  return input.aiEnabled && input.showChat && !input.chatOpen;
}
