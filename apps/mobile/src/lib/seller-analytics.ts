import type { OrderDTO } from '@easyshop/shared';

/** KPI block served by GET /seller/stores/:storeId/overview (apps/api seller.ts). */
export interface SellerOverviewKpis {
  totalRevenueCents: number;
  ordersCount: number;
  activeProductsCount: number;
  escalatedChatsCount: number;
  abandonedItemsCount: number;
  newLeadsCount: number;
  liveVisitors: number;
}

/** Setup checklist served alongside the KPIs (onboarding parity with web). */
export interface SellerSetupChecklist {
  hasProducts: boolean;
  hasPublishedWebsite: boolean;
  hasBranding: boolean;
}

export interface AnalyticsCard {
  label: string;
  /** Raw number — `kind` tells the UI how to render (cents need formatting). */
  value: number;
  kind: 'money' | 'count' | 'pct';
  hint?: string;
}

export interface ChecklistProgress {
  done: number;
  total: number;
  pct: number;
}

/**
 * Average order value. Orders are the dashboard's recent-20 window (same as
 * web's KPI math), so both surfaces agree by construction; zero orders -> 0.
 */
export function computeAovCents(revenueCents: number, ordersCount: number): number {
  if (
    !Number.isFinite(revenueCents) ||
    !Number.isFinite(ordersCount) ||
    revenueCents < 0 ||
    ordersCount <= 0
  ) {
    return 0;
  }
  return Math.round(revenueCents / ordersCount);
}

export function setupChecklistProgress(checklist: SellerSetupChecklist | null | undefined): ChecklistProgress {
  const items = [
    Boolean(checklist?.hasProducts),
    Boolean(checklist?.hasPublishedWebsite),
    Boolean(checklist?.hasBranding),
  ];
  const done = items.filter(Boolean).length;
  return { done, total: items.length, pct: Math.round((done / items.length) * 100) };
}

const CANCELLED_OR_REFUNDED = new Set(['cancelled', 'refunded']);

/**
 * The analytics card grid — mirrors the web seller dashboard's KPI tiles so a
 * seller sees the same numbers on both surfaces. Live visitors and leads are
 * included because the web module treats them as growth signals.
 */
export function buildAnalyticsCards(
  kpis: SellerOverviewKpis | null | undefined,
  recentOrders: Array<Pick<OrderDTO, 'status'>> = [],
): AnalyticsCard[] {
  const revenue = Math.max(0, Number(kpis?.totalRevenueCents ?? 0));
  const orders = Math.max(0, Number(kpis?.ordersCount ?? 0));
  const aov = computeAovCents(revenue, orders);
  const cancelled = recentOrders.filter((o) =>
    CANCELLED_OR_REFUNDED.has(String(o.status ?? '').toLowerCase()),
  ).length;
  const cancelPct = orders > 0 && recentOrders.length > 0
    ? Math.round((cancelled / recentOrders.length) * 100)
    : 0;

  return [
    { label: 'Revenue', value: revenue, kind: 'money', hint: 'last 20 orders' },
    { label: 'Orders', value: orders, kind: 'count' },
    { label: 'Avg order value', value: aov, kind: 'money' },
    { label: 'Live visitors', value: Math.max(0, Number(kpis?.liveVisitors ?? 0)), kind: 'count', hint: 'last 15 min' },
    { label: 'Active products', value: Math.max(0, Number(kpis?.activeProductsCount ?? 0)), kind: 'count' },
    { label: 'Abandoned cart items', value: Math.max(0, Number(kpis?.abandonedItemsCount ?? 0)), kind: 'count' },
    { label: 'New leads', value: Math.max(0, Number(kpis?.newLeadsCount ?? 0)), kind: 'count' },
    {
      label: 'Cancelled / refunded',
      value: cancelPct,
      kind: 'pct',
      hint: 'of recent orders',
    },
  ];
}
