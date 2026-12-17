'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, ShieldCheck, Store, Users } from 'lucide-react';
import {
  getAdminOverview,
  getAdminOverviewTrends,
  type AdminOverviewRangeDays,
} from '@/features/commerce/api';
import {
  formatActionLabel,
  formatEntityKind,
  getAdminActionLog,
  shortId,
} from '@/features/commerce/admin-action-log';
import { exportAdminOverviewCsv } from '@/features/commerce/admin-csv';
import { formatDateTime, formatMoney } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { ErrorState, LoadingBlock } from '@/features/commerce/components/primitives';
import type { StatusTone } from '@/features/commerce/order-status';

const RANGE_PRESETS: { days: AdminOverviewRangeDays; label: string }[] = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

/** Daily platform activity for a preset range, with a CSV download of the
 *  exact same series — the numbers on screen and in the file can never drift. */
function TrendsPanel() {
  const [days, setDays] = useState<AdminOverviewRangeDays>(30);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { data, loading, error, reload } = useResource(() => getAdminOverviewTrends(days), [days]);

  const series = data?.series ?? [];
  const rangeOrders = series.reduce((sum, point) => sum + point.orders, 0);
  const rangeGmvCents = series.reduce((sum, point) => sum + point.gmvCents, 0);

  const downloadCsv = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await exportAdminOverviewCsv(days);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `admin-overview-last-${days}-days.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed. Try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mt-6 rounded-lg border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg text-zinc-950">Daily activity</h2>
          <p className="mt-1 text-sm text-zinc-600">
            {series.length > 0
              ? `${rangeOrders.toLocaleString()} orders · ${formatMoney(rangeGmvCents)} in revenue-grade GMV over the last ${days} days.`
              : 'Orders, revenue and signups per UTC day for the selected range.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-zinc-300 p-0.5" role="group" aria-label="Date range">
            {RANGE_PRESETS.map((preset) => (
              <button
                key={preset.days}
                type="button"
                onClick={() => setDays(preset.days)}
                aria-pressed={days === preset.days}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  days === preset.days ? 'bg-ink text-white' : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void downloadCsv()}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </div>

      {exportError ? (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{exportError}</p>
      ) : null}

      {loading && !data ? (
        <LoadingBlock rows={3} />
      ) : error ? (
        <div className="mt-4">
          <ErrorState message={error} onRetry={() => void reload()} />
        </div>
      ) : series.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-600">No daily activity recorded for this range yet.</p>
      ) : (
        <div className="mt-4 max-h-80 overflow-y-auto rounded-lg border border-zinc-200">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-zinc-50">
              <tr className="text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
                <th scope="col" className="px-3 py-2">Day (UTC)</th>
                <th scope="col" className="px-3 py-2 text-right">Orders</th>
                <th scope="col" className="px-3 py-2 text-right">GMV</th>
                <th scope="col" className="px-3 py-2 text-right">New users</th>
                <th scope="col" className="px-3 py-2 text-right">New stores</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {[...series].reverse().map((point) => (
                <tr key={point.day} className="text-zinc-800">
                  <td className="px-3 py-2 tabular-nums">{point.day}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{point.orders.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(point.gmvCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{point.newUsers.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{point.newStores.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Latest super-admin mutations on the console home: the same append-only
 *  trail /admin/action-log serves, surfaced so "who did what just now" is
 *  visible without leaving the overview. */
function RecentActivityCard() {
  const { data, loading, error, reload } = useResource(() => getAdminActionLog({ page: 1, limit: 8 }), []);
  const entries = data?.items ?? [];

  return (
    <div className="mt-6 rounded-lg border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg text-zinc-950">Recent admin activity</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Latest recorded super-admin mutations, newest first. The trail is append-only.
          </p>
        </div>
        <Link
          href="/admin/action-log"
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:border-zinc-500"
        >
          View full trail
        </Link>
      </div>

      {loading && !data ? (
        <LoadingBlock rows={2} />
      ) : error ? (
        <div className="mt-4">
          <ErrorState message={error} onRetry={() => void reload()} />
        </div>
      ) : entries.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-600">No super-admin mutations recorded yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-zinc-100">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span className="text-sm font-medium text-zinc-900">{formatActionLabel(entry.action)}</span>
              <span className="text-xs text-zinc-500">
                {formatEntityKind(entry.entityKind)}
                {entry.entityId ? (
                  <>
                    {' '}
                    <span title={entry.entityId}>{shortId(entry.entityId)}</span>
                  </>
                ) : null}
                {' · '}
                <span title={entry.actorId}>{shortId(entry.actorId)}</span>
                {' · '}
                {formatDateTime(entry.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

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
          <div key={metric.label} className="rounded-lg border border-zinc-200 bg-white p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{metric.label}</p>
            <p className="mt-2 font-display text-3xl text-zinc-950 tabular-nums">{metric.value}</p>
          </div>
        ))}
      </div>

      <TrendsPanel />

      <RecentActivityCard />

      {data && (data.flaggedReviewsCount > 0 || data.flaggedQnaCount > 0) ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm text-amber-900">
            {data.flaggedReviewsCount + data.flaggedQnaCount} piece{data.flaggedReviewsCount + data.flaggedQnaCount === 1 ? '' : 's'} of customer content need
            a moderation decision.
          </p>
          <Link href="/admin/moderation" className="rounded-lg bg-ink px-4 py-2 text-xs font-medium text-white hover:bg-ink-strong">
            Review queue
          </Link>
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <ShieldCheck className="h-5 w-5 text-zinc-500" />
          <h2 className="mt-3 font-display text-lg text-zinc-950">Curate the marketplace</h2>
          <p className="mt-1 text-sm text-zinc-600">Feature standout stores and products on the homepage, or suspend policy-violating listings.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/stores" className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-900 hover:border-zinc-500">
              Manage stores
            </Link>
            <Link href="/admin/products" className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-900 hover:border-zinc-500">
              Manage products
            </Link>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <Store className="h-5 w-5 text-zinc-500" />
          <h2 className="mt-3 font-display text-lg text-zinc-950">Moderation</h2>
          <p className="mt-1 text-sm text-zinc-600">Review product reviews, store reviews, and Q&amp;A. Publish cleared content or hide violations.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/moderation" className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-900 hover:border-zinc-500">
              Open moderation queue
            </Link>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <Users className="h-5 w-5 text-zinc-500" />
          <h2 className="mt-3 font-display text-lg text-zinc-950">Users &amp; roles</h2>
          <p className="mt-1 text-sm text-zinc-600">Browse registered accounts, inspect store and order counts, and manage seller or admin roles.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/users" className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-900 hover:border-zinc-500">
              Manage users
            </Link>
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
