import type { OrderDTO, OrderStatus, ProductDTO } from '@easyshop/shared';
import type {
  AbandonedCartDTO,
  QuoteRequestDTO,
  ReturnRequestDTO,
} from './studio-api';

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
  targetTab: string;
}

export interface ChecklistProgress {
  completed: number;
  total: number;
  pct: number;
  nextStep: ChecklistItem | null;
}

export function computeChecklistProgress(checklist: ChecklistItem[]): ChecklistProgress {
  const total = checklist.length;
  if (total === 0) {
    return { completed: 0, total: 0, pct: 100, nextStep: null };
  }
  const completed = checklist.filter((item) => item.done).length;
  const pct = Math.round((completed / total) * 100);
  const nextStep = checklist.find((item) => !item.done) ?? null;
  return { completed, total, pct, nextStep };
}

export interface OrderPipelineSummary {
  awaitingFulfillment: number;
  processing: number;
  shipped: number;
  delivered: number;
  cancelledOrRefunded: number;
  returnsOpen: number;
  quotesPending: number;
  abandonedCount: number;
  needsAttention: number;
}

export function computeOrderPipeline(
  orders: OrderDTO[],
  returns: ReturnRequestDTO[],
  quotes: QuoteRequestDTO[],
  abandonedCarts: AbandonedCartDTO[],
): OrderPipelineSummary {
  let awaitingFulfillment = 0;
  let processing = 0;
  let shipped = 0;
  let delivered = 0;
  let cancelledOrRefunded = 0;

  for (const order of orders) {
    switch (order.status) {
      case 'pending':
      case 'confirmed':
        awaitingFulfillment += 1;
        break;
      case 'processing':
        processing += 1;
        break;
      case 'shipped':
        shipped += 1;
        break;
      case 'delivered':
        delivered += 1;
        break;
      case 'cancelled':
      case 'refund_requested':
      case 'refunded':
        cancelledOrRefunded += 1;
        break;
    }
  }

  const returnsOpen = returns.filter((r) => r.status === 'requested').length;
  const quotesPending = quotes.filter((q) => q.status === 'requested').length;
  const abandonedCount = abandonedCarts.length;
  const needsAttention = awaitingFulfillment + processing + returnsOpen + quotesPending;

  return {
    awaitingFulfillment,
    processing,
    shipped,
    delivered,
    cancelledOrRefunded,
    returnsOpen,
    quotesPending,
    abandonedCount,
    needsAttention,
  };
}

export interface CatalogSummary {
  total: number;
  active: number;
  draft: number;
  lowStockCount: number;
  outOfStockCount: number;
  physicalCount: number;
  digitalCount: number;
  serviceCount: number;
}

export const LOW_STOCK_THRESHOLD = 5;

export function computeCatalogSummary(products: ProductDTO[]): CatalogSummary {
  let active = 0;
  let draft = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let physicalCount = 0;
  let digitalCount = 0;
  let serviceCount = 0;

  for (const product of products) {
    if (product.status === 'active') active += 1;
    else draft += 1;

    if (product.fulfillmentType === 'physical') {
      physicalCount += 1;
      if (product.trackInventory) {
        if (product.stockQty <= 0) outOfStockCount += 1;
        else if (product.stockQty <= LOW_STOCK_THRESHOLD) lowStockCount += 1;
      }
    } else if (product.fulfillmentType === 'digital') {
      digitalCount += 1;
    } else if (product.fulfillmentType === 'service') {
      serviceCount += 1;
    }
  }

  return {
    total: products.length,
    active,
    draft,
    lowStockCount,
    outOfStockCount,
    physicalCount,
    digitalCount,
    serviceCount,
  };
}

export type OrderStatusFilter = 'all' | 'active' | OrderStatus;

export function filterOrders(
  orders: OrderDTO[],
  options: { query?: string; status?: OrderStatusFilter },
): OrderDTO[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const status = options.status ?? 'all';

  return orders.filter((order) => {
    if (status === 'active') {
      if (
        order.status !== 'pending' &&
        order.status !== 'confirmed' &&
        order.status !== 'processing' &&
        order.status !== 'shipped'
      ) {
        return false;
      }
    } else if (status !== 'all' && order.status !== status) {
      return false;
    }

    if (!q) return true;

    const haystacks = [
      order.orderNumber,
      order.trackingNumber ?? '',
      order.status,
      order.discountCode ?? '',
      ...order.items.map((it) => it.title),
    ];

    return haystacks.some((val) => val.toLowerCase().includes(q));
  });
}

export function filterProducts(
  products: ProductDTO[],
  options: {
    query?: string;
    fulfillment?: 'all' | 'physical' | 'digital' | 'service';
    status?: 'all' | 'active' | 'draft';
  },
): ProductDTO[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const fulfillment = options.fulfillment ?? 'all';
  const status = options.status ?? 'all';

  return products.filter((product) => {
    if (fulfillment !== 'all' && product.fulfillmentType !== fulfillment) {
      return false;
    }
    if (status !== 'all') {
      if (status === 'active' && product.status !== 'active') return false;
      if (status === 'draft' && product.status === 'active') return false;
    }
    if (!q) return true;

    const haystacks = [
      product.title,
      product.subtitle,
      product.slug,
      ...(product.tags ?? []),
    ];
    return haystacks.some((val) => val.toLowerCase().includes(q));
  });
}

export interface RevenuePoint {
  date: string;
  revenueCents: number;
  orders: number;
}

export interface RevenueTrendSummary {
  totalCents: number;
  totalOrders: number;
  maxRevenueCents: number;
  deltaPct: number | null;
  points: RevenuePoint[];
}

export function computeRevenueTrend(timeseries: RevenuePoint[]): RevenueTrendSummary {
  const points = timeseries.map((pt) => ({
    date: pt.date,
    revenueCents: Math.max(0, Number.isFinite(pt.revenueCents) ? pt.revenueCents : 0),
    orders: Math.max(0, Number.isFinite(pt.orders) ? pt.orders : 0),
  }));

  const totalCents = points.reduce((sum, p) => sum + p.revenueCents, 0);
  const totalOrders = points.reduce((sum, p) => sum + p.orders, 0);
  const maxRevenueCents = points.reduce((max, p) => Math.max(max, p.revenueCents), 0);

  let deltaPct: number | null = null;
  if (points.length >= 2) {
    const mid = Math.floor(points.length / 2);
    const prevSum = points.slice(0, mid).reduce((s, p) => s + p.revenueCents, 0);
    const currSum = points.slice(mid).reduce((s, p) => s + p.revenueCents, 0);
    if (prevSum > 0) {
      deltaPct = Math.round(((currSum - prevSum) / prevSum) * 100);
    }
  }

  return {
    totalCents,
    totalOrders,
    maxRevenueCents,
    deltaPct,
    points,
  };
}

export function getOrderStatusBadgeTone(status: OrderStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'pending':
      return {
        label: 'Pending',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'confirmed':
      return {
        label: 'Confirmed',
        className: 'bg-sky-50 text-sky-800 border-sky-200',
      };
    case 'processing':
      return {
        label: 'Processing',
        className: 'bg-teal-50 text-teal-800 border-teal-200',
      };
    case 'shipped':
      return {
        label: 'Shipped',
        className: 'bg-zinc-900 text-white border-zinc-900',
      };
    case 'delivered':
      return {
        label: 'Delivered',
        className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'refund_requested':
      return {
        label: 'Refund Requested',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'cancelled':
    case 'refunded':
      return {
        label: status === 'cancelled' ? 'Cancelled' : 'Refunded',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
  }
}

/**
 * Badge tone for a low-stock quantity (audit S3-A). Mirrors the endpoint's
 * semantics: the server lists tracked-inventory ACTIVE products at or below
 * the threshold, emptiest first — qty 0 is out of stock (sales lost NOW),
 * anything else on the list is merely running low.
 */
export function lowStockBadgeTone(qty: number): {
  label: string;
  className: string;
} {
  const n = Number.isFinite(qty) ? Math.max(0, Math.trunc(qty)) : 0;
  if (n === 0) {
    return {
      label: 'Out of stock',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  return {
    label: `${n} left`,
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

/**
 * The honest edit affordance for a low-stock row: the restock panel rows come
 * from a lean server projection, so the full product DTO needed by the edit
 * form only exists if the product is on an already-loaded page. Rows without
 * a loaded DTO render WITHOUT an edit affordance rather than a fake one.
 */
export function findLowStockEditTarget<T extends { id: string }>(
  productId: string,
  loadedProducts: T[],
): T | null {
  return loadedProducts.find((p) => p.id === productId) ?? null;
}
