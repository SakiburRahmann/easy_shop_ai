'use client';

import { ShieldCheck, Store } from 'lucide-react';
import { errorMessage, getAdminOverview } from '@/features/commerce/api';
import { formatMoney } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { ErrorState, LoadingBlock } from '@/features/commerce/components/primitives';
import type { StatusTone } from '@/features/commerce/order-status';

function OverviewView() {
  const { data, loading, error, reload } = useResource(getAdminOverview, []);

  const metrics = data
    ? [
        { label: 'Users', value: data.totalUsers.toLocaleString(), tone: 'neutral' as StatusTone },
        { label: 'Stores', value: `${data.activeStores.toLocaleString()} active of ${data.totalStores.toLocaleString()}`, tone: 'info' as StatusTone },
        { label: 'Orders', value: data.totalOrders.toLocaleString(), tone: 'neutral' as StatusTone },
        { label: 'Gross merchandise value', value: formatMoney(data.totalGmvCents), tone: 'success' as StatusTone },
        { label: 'Flagged reviews', value: data.flaggedReviewsCount.toLocaleString(), tone: data.flaggedReviewsCount > 0 ? ('warning' as StatusTone) : ('neutral' as StatusTone) },
        { label: 'Flagged questions', value: data.flaggedQnaCount.toLocaleString(), tone: data.flaggedQnaCount > 0 ? ('warning' as StatusTone) : ('neutral' as StatusTone) },
      ]
    : [];

  if (loading && !data) return <LoadingBlock rows={4} />;

  return (
    <>
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-2xl border border-stone-200 bg-white p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">{metric.label}</p>
            <p className="mt-2 font-serif text-3xl text-stone-950 tabular-nums">{metric.value}</p>
          </div>
        ))}
      </div>
      {data && (data.flaggedReviewsCount > 0 || data.flaggedQnaCount > 0) ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm text-amber-900">
            {data.flaggedReviewsCount + data.flaggedQnaCount} piece{data.flaggedReviewsCount + data.flaggedQnaCount === 1 ? '' : 's'} of customer content need
            a moderation decision.
          </p>
          <a href="/admin/moderation" className="rounded-full bg-stone-950 px-4 py-2 text-xs font-medium text-white">
            Review queue
          </a>
        </div>
      ) : null}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <ShieldCheck className="h-5 w-5 text-stone-500" />
          <h2 className="mt-3 font-serif text-lg text-stone-950">Curate the marketplace</h2>
          <p className="mt-1 text-sm text-stone-600">Feature the best stores and products on the homepage, or suspend listings that break the rules.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/admin/stores" className="rounded-full border border-stone-300 px-4 py-2 text-xs font-medium text-stone-900 hover:border-stone-500">
              Manage stores
            </a>
            <a href="/admin/products" className="rounded-full border border-stone-300 px-4 py-2 text-xs font-medium text-stone-900 hover:border-stone-500">
              Manage products
            </a>
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <Store className="h-5 w-5 text-stone-500" />
          <h2 className="mt-3 font-serif text-lg text-stone-950">Moderation</h2>
          <p className="mt-1 text-sm text-stone-600">Reviews and product questions flagged by customers or the stores wait in the queue until you publish or hide them.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/admin/moderation" className="rounded-full border border-stone-300 px-4 py-2 text-xs font-medium text-stone-900 hover:border-stone-500">
              Open moderation queue
            </a>
          </div>
        </div>
      </div>
    </>
  );
}

export default function AdminOverviewPage() {
  return (
    <CommercePage>
      <AdminShell title="Platform overview" description="Marketplace health at a glance. Figures come straight from the platform database.">
        <OverviewView />
      </AdminShell>
    </CommercePage>
  );
}
