'use client';

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  Package,
  Paintbrush,
  Plus,
  ShoppingBag,
  Tag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { BUSINESS_TAXONOMY, type StoreDTO } from '@easyshop/shared';
import type { DemoSellerBundle } from '@/lib/demo-studio-data';
import { formatMoneyCents } from '@/lib/studio-api';
import {
  computeCatalogSummary,
  computeChecklistProgress,
  computeOrderPipeline,
  computeRevenueTrend,
  getOrderStatusBadgeTone,
} from '@/lib/seller-dashboard-helpers';
import { buildRevenueYAxisTicks } from './overview-chart-helpers';
import type { SellerTab } from './SellerStudioShell';

export function SellerOverviewPanel({
  store,
  bundle,
  demoMode,
  onNavigateTab,
}: {
  store: StoreDTO;
  bundle: DemoSellerBundle;
  demoMode: boolean;
  onNavigateTab: (tab: SellerTab) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const checklist = useMemo(
    () => computeChecklistProgress(bundle.overview.checklist),
    [bundle.overview.checklist],
  );
  const pipeline = useMemo(
    () =>
      computeOrderPipeline(
        bundle.orders,
        bundle.returns,
        bundle.quotes,
        bundle.abandonedCarts,
      ),
    [bundle.orders, bundle.returns, bundle.quotes, bundle.abandonedCarts],
  );
  const catalog = useMemo(
    () => computeCatalogSummary(bundle.products),
    [bundle.products],
  );
  const trend = useMemo(
    () => computeRevenueTrend(bundle.analytics.timeseries),
    [bundle.analytics.timeseries],
  );
  const yAxisTicks = useMemo(
    () => buildRevenueYAxisTicks(trend.maxRevenueCents, store.currency),
    [trend.maxRevenueCents, store.currency],
  );

  const categoryLabel =
    BUSINESS_TAXONOMY.find((c) => c.id === store.categoryId)?.name ?? store.categoryId;

  const activeBarIndex =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < trend.points.length
      ? hoveredIdx
      : trend.points.length > 0
        ? trend.points.length - 1
        : null;
  const activePoint = activeBarIndex !== null ? trend.points[activeBarIndex] : null;

  const funnelSteps = [
    { label: 'Visits', value: bundle.analytics.funnel.pageViews },
    { label: 'Product Views', value: bundle.analytics.funnel.productViews },
    { label: 'Add to Cart', value: bundle.analytics.funnel.addToCarts },
    { label: 'Checkout', value: bundle.analytics.funnel.checkoutStarts },
    { label: 'Completed', value: bundle.analytics.funnel.ordersCompleted },
  ];
  const maxFunnel = Math.max(1, funnelSteps[0]?.value ?? 1);

  return (
    <div className="space-y-6">
      {/* Store Command Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                store.status === 'active'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  store.status === 'active' ? 'bg-emerald-600' : 'bg-amber-600'
                }`}
              />
              {store.status === 'active' ? 'Live Storefront' : store.status}
            </span>
            <span className="text-xs font-medium text-zinc-500">{categoryLabel}</span>
            <span className="text-zinc-300">·</span>
            <a
              href={`/store/${store.slug}${demoMode ? '?demo=1' : ''}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
            >
              <span>/store/{store.slug}</span>
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            {store.name}
          </h1>
          {store.tagline ? (
            <p className="max-w-2xl text-sm text-zinc-600">{store.tagline}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs font-medium text-emerald-900">
            <span className="relative flex h-2 w-2">
              {!prefersReducedMotion ? (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
              ) : null}
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
            </span>
            <Activity className="h-3.5 w-3.5 text-emerald-700" aria-hidden />
            <span className="tabular-nums font-semibold">
              {bundle.overview.kpis.liveVisitorsCount}
            </span>
            <span>Live Shoppers</span>
          </div>
        </div>
      </div>

      {/* Quick Command Actions */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigateTab('products')}
          className="group flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left transition hover:border-zinc-400 hover:bg-zinc-50 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white">
              <Plus className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-zinc-900">Add Product</span>
              <span className="block truncate text-[11px] text-zinc-500">Physical, digital, service</span>
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-900" aria-hidden />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('discounts')}
          className="group flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left transition hover:border-zinc-400 hover:bg-zinc-50 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Tag className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-zinc-900">Create Discount</span>
              <span className="block truncate text-[11px] text-zinc-500">{bundle.discounts.length} active codes</span>
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-900" aria-hidden />
        </button>

        <a
          href={`/seller/editor?storeId=${store.id}${demoMode ? '&demo=1' : ''}`}
          className="group flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left transition hover:border-zinc-400 hover:bg-zinc-50"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800">
              <Paintbrush className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-zinc-900">Visual Editor</span>
              <span className="block truncate text-[11px] text-zinc-500">Customize theme &amp; blocks</span>
            </span>
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-900" aria-hidden />
        </a>

        <button
          type="button"
          onClick={() => onNavigateTab('chats')}
          className="group flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left transition hover:border-zinc-400 hover:bg-zinc-50 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800">
              <MessageSquare className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-zinc-900">AI &amp; Escalations</span>
              <span className="block truncate text-[11px] text-zinc-500">
                {bundle.overview.kpis.escalatedChatsCount} needing reply
              </span>
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-900" aria-hidden />
        </button>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Gross Revenue"
          value={formatMoneyCents(bundle.overview.kpis.revenueCents, store.currency)}
          sublabel={
            trend.deltaPct !== null
              ? `${trend.deltaPct >= 0 ? '+' : ''}${trend.deltaPct}% vs prior window`
              : `${bundle.analytics.conversionRatePct.toFixed(1)}% store conversion`
          }
          trendUp={trend.deltaPct !== null ? trend.deltaPct >= 0 : true}
          onClick={() => onNavigateTab('analytics')}
          index={0}
          reducedMotion={Boolean(prefersReducedMotion)}
        />
        <KpiMetricCard
          label="Total Orders"
          value={String(bundle.overview.kpis.ordersCount)}
          sublabel={
            pipeline.awaitingFulfillment + pipeline.processing > 0
              ? `${pipeline.awaitingFulfillment + pipeline.processing} awaiting fulfillment`
              : 'All orders up to date'
          }
          highlight={pipeline.awaitingFulfillment + pipeline.processing > 0 ? 'accent' : 'neutral'}
          onClick={() => onNavigateTab('orders')}
          index={1}
          reducedMotion={Boolean(prefersReducedMotion)}
        />
        <KpiMetricCard
          label="Active Catalog"
          value={String(catalog.total)}
          sublabel={
            catalog.outOfStockCount + catalog.lowStockCount > 0
              ? `${catalog.outOfStockCount} out of stock · ${catalog.lowStockCount} low`
              : `${catalog.active} active · ${catalog.draft} draft`
          }
          highlight={catalog.outOfStockCount + catalog.lowStockCount > 0 ? 'amber' : 'neutral'}
          onClick={() => onNavigateTab('products')}
          index={2}
          reducedMotion={Boolean(prefersReducedMotion)}
        />
        <KpiMetricCard
          label="Chats & Leads"
          value={`${bundle.overview.kpis.escalatedChatsCount} / ${bundle.leads.length}`}
          sublabel={`${bundle.overview.kpis.activeChatsCount} active AI conversations`}
          highlight={bundle.overview.kpis.escalatedChatsCount > 0 ? 'amber' : 'neutral'}
          onClick={() => onNavigateTab('chats')}
          index={3}
          reducedMotion={Boolean(prefersReducedMotion)}
        />
      </div>

      {/* Revenue Velocity & Operations Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Revenue Chart & Funnel */}
        <div className="lg:col-span-7 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">Revenue &amp; Order Velocity</h2>
              <p className="text-xs text-zinc-500">
                7-day gross sales performance across storefront &amp; marketplace checkout
              </p>
            </div>
            {activePoint ? (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-right">
                <div className="text-[11px] font-medium text-zinc-500">{activePoint.date}</div>
                <div className="text-sm font-semibold tabular-nums text-zinc-900">
                  {formatMoneyCents(activePoint.revenueCents, store.currency)}
                  <span className="ml-2 text-xs font-normal text-zinc-500">
                    ({activePoint.orders} {activePoint.orders === 1 ? 'order' : 'orders'})
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {trend.points.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-8 text-center text-xs text-zinc-500">
              Revenue data appears here once your storefront receives traffic and orders.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-stretch gap-3 pt-4">
                <div
                  className="flex h-44 flex-col justify-between pb-6 text-right text-[10px] font-medium text-zinc-400 tabular-nums select-none"
                  aria-hidden
                >
                  {yAxisTicks.map((tick, tIdx) => (
                    <span key={`${tick.pct}-${tIdx}`}>{tick.label}</span>
                  ))}
                </div>
                <div className="relative flex-1 min-w-0">
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between"
                    aria-hidden
                  >
                    {yAxisTicks.map((tick, tIdx) => (
                      <div
                        key={`grid-${tick.pct}-${tIdx}`}
                        className={`w-full border-t ${
                          tick.pct === 0 ? 'border-zinc-200' : 'border-dashed border-zinc-200/80'
                        }`}
                      />
                    ))}
                  </div>
                  <div
                    className="relative flex h-44 items-end gap-1.5 sm:gap-3"
                    role="list"
                    aria-label="Daily revenue bars"
                  >
                    {trend.points.map((pt, idx) => {
                      const pct =
                        trend.maxRevenueCents > 0
                          ? pt.revenueCents > 0
                            ? Math.max(8, Math.round((pt.revenueCents / trend.maxRevenueCents) * 100))
                            : 3
                          : 3;
                      const isFocused = activeBarIndex === idx;
                      return (
                        <div
                          key={pt.date}
                          role="listitem"
                          className="flex flex-1 min-w-0 flex-col items-center gap-2 h-full justify-end"
                        >
                          <button
                            type="button"
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onFocus={() => setHoveredIdx(idx)}
                            onClick={() => setHoveredIdx(idx)}
                            aria-pressed={isFocused}
                            aria-label={`${pt.date}: ${formatMoneyCents(pt.revenueCents, store.currency)}, ${pt.orders} orders`}
                            className={`relative flex w-full flex-1 items-end rounded-md bg-transparent p-0.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                              isFocused ? 'bg-accent-soft/40' : 'hover:bg-zinc-100/60'
                            }`}
                          >
                            <motion.div
                              initial={prefersReducedMotion ? false : { height: '4%' }}
                              animate={{ height: `${pct}%` }}
                              transition={{
                                duration: 0.45,
                                delay: idx * 0.04,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className={`w-full rounded-t transition-colors ${
                                isFocused
                                  ? 'bg-accent shadow-xs'
                                  : pt.revenueCents > 0
                                    ? 'bg-zinc-800 hover:bg-accent-strong'
                                    : 'bg-zinc-300'
                              }`}
                            />
                          </button>
                          <span
                            className={`max-w-full truncate text-[10px] sm:text-[11px] tabular-nums ${
                              isFocused ? 'font-semibold text-zinc-900' : 'text-zinc-500'
                            }`}
                          >
                            {pt.date}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Storefront Conversion Funnel */}
          <div className="border-t border-zinc-100 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Conversion Funnel
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('analytics')}
                className="text-xs font-semibold text-accent hover:text-accent-strong cursor-pointer"
              >
                Full Analytics →
              </button>
            </div>
            <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3 xl:grid-cols-5">
              {funnelSteps.map((step) => {
                const widthPct = Math.max(6, Math.round((step.value / maxFunnel) * 100));
                return (
                  <div key={step.label} className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-2.5">
                    <div className="text-[11px] font-medium text-zinc-600 leading-tight">{step.label}</div>
                    <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
                      {step.value.toLocaleString()}
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-accent transition-all duration-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fulfillment Pipeline + Launch Checklist */}
        <div className="lg:col-span-5 space-y-6">
          {/* Fulfillment Pipeline */}
          <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900">Operations Pipeline</h2>
              <button
                type="button"
                onClick={() => onNavigateTab('orders')}
                className="text-xs font-semibold text-accent hover:text-accent-strong cursor-pointer"
              >
                Manage Orders →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  label: 'To Fulfill',
                  count: pipeline.awaitingFulfillment,
                  tone: pipeline.awaitingFulfillment > 0 ? 'border-amber-200 bg-amber-50/60 text-amber-900' : 'border-zinc-200 bg-zinc-50 text-zinc-700',
                },
                {
                  label: 'Processing',
                  count: pipeline.processing,
                  tone: pipeline.processing > 0 ? 'border-accent-border bg-accent-soft text-accent-strong' : 'border-zinc-200 bg-zinc-50 text-zinc-700',
                },
                {
                  label: 'Shipped',
                  count: pipeline.shipped,
                  tone: 'border-zinc-200 bg-zinc-50 text-zinc-800',
                },
                {
                  label: 'Returns / Quotes',
                  count: pipeline.returnsOpen + pipeline.quotesPending,
                  tone:
                    pipeline.returnsOpen + pipeline.quotesPending > 0
                      ? 'border-amber-200 bg-amber-50/60 text-amber-900'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700',
                },
              ].map((stage) => (
                <button
                  key={stage.label}
                  type="button"
                  onClick={() => onNavigateTab('orders')}
                  className={`rounded-lg border p-3 text-left transition hover:border-zinc-400 cursor-pointer ${stage.tone}`}
                >
                  <div className="text-[11px] font-medium opacity-80">{stage.label}</div>
                  <div className="mt-1 text-xl font-semibold tabular-nums">{stage.count}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Launch Checklist */}
          <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">Launch Checklist</h2>
                <p className="text-[11px] text-zinc-500">
                  {checklist.completed} of {checklist.total} steps completed
                </p>
              </div>
              <span className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-accent">
                {checklist.pct}%
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
              <motion.div
                initial={prefersReducedMotion ? false : { width: 0 }}
                animate={{ width: `${checklist.pct}%` }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full bg-accent"
              />
            </div>

            <div className="space-y-2">
              {bundle.overview.checklist.map((chk) => (
                <button
                  key={chk.id}
                  type="button"
                  onClick={() => onNavigateTab((chk.targetTab as SellerTab) || 'home')}
                  className="flex w-full items-center justify-between rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 text-left text-xs transition hover:border-zinc-300 hover:bg-white cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 font-medium text-zinc-800">
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        chk.done ? 'text-emerald-600' : 'text-zinc-300'
                      }`}
                      aria-hidden
                    />
                    <span className={chk.done ? 'text-zinc-500 line-through' : 'text-zinc-900'}>
                      {chk.label}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-accent">
                    {chk.done ? 'Review' : 'Complete →'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Top Products + Recent Orders */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Top Products</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('products')}
              className="text-xs font-semibold text-accent hover:text-accent-strong cursor-pointer"
            >
              View Catalog →
            </button>
          </div>
          {bundle.analytics.topProducts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
              No product sales recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {bundle.analytics.topProducts.slice(0, 4).map((item, idx) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-zinc-100 bg-zinc-50/60 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-[11px] font-semibold text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-zinc-900">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-zinc-500 tabular-nums">
                        {item.unitsSold} units sold
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-semibold tabular-nums text-zinc-900 shrink-0">
                    {formatMoneyCents(item.revenueCents, store.currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-zinc-200 bg-white p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Recent Orders</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="text-xs font-semibold text-accent hover:text-accent-strong cursor-pointer"
            >
              View All Orders →
            </button>
          </div>
          {bundle.orders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
              Orders placed on your storefront or marketplace appear here in real time.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {bundle.orders.slice(0, 5).map((ord) => {
                const badge = getOrderStatusBadgeTone(ord.status);
                const firstItem = ord.items[0]?.title ?? 'Order items';
                return (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
                        <ShoppingBag className="h-4 w-4" aria-hidden />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-zinc-900">
                            {ord.orderNumber}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-zinc-500">
                          {firstItem}
                          {ord.items.length > 1 ? ` +${ord.items.length - 1} more` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-semibold tabular-nums text-zinc-900">
                        {formatMoneyCents(ord.totalCents, store.currency)}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {new Date(ord.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock Advisory Banner (only when applicable) */}
      {catalog.outOfStockCount + catalog.lowStockCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden />
            <span>
              Inventory check: <strong>{catalog.outOfStockCount}</strong> out-of-stock and{' '}
              <strong>{catalog.lowStockCount}</strong> low-stock physical items need restocking.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('products')}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
          >
            <Package className="h-3.5 w-3.5" aria-hidden />
            <span>Review Inventory</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function KpiMetricCard({
  label,
  value,
  sublabel,
  trendUp,
  highlight = 'neutral',
  onClick,
  index,
  reducedMotion,
}: {
  label: string;
  value: string;
  sublabel: string;
  trendUp?: boolean;
  highlight?: 'neutral' | 'accent' | 'amber';
  onClick: () => void;
  index: number;
  reducedMotion: boolean;
}) {
  const pillStyle =
    highlight === 'accent'
      ? 'text-accent'
      : highlight === 'amber'
        ? 'text-amber-700'
        : 'text-zinc-500';

  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: index * 0.04, ease: [0.22, 1, 0.36, 1] }}
      className="card-lift group rounded-xl border border-zinc-200 bg-white p-5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-500">{label}</span>
        {trendUp !== undefined ? (
          trendUp ? (
            <TrendingUp className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
          ) : (
            <TrendingDown className="h-3.5 w-3.5 text-amber-600" aria-hidden />
          )
        ) : (
          <ArrowUpRight className="h-3.5 w-3.5 text-zinc-300 transition-colors group-hover:text-zinc-700" aria-hidden />
        )}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
        {value}
      </div>
      <div className={`mt-1 text-[11px] font-medium ${pillStyle}`}>{sublabel}</div>
    </motion.button>
  );
}
