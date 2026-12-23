'use client';

import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  formatRouteTagLabel,
  getAdminAIUsage,
  orderedRouteEntries,
  routeShare,
  usagePercent,
  type AdminAIUsage,
  type AISpendMode,
} from '@/features/commerce/admin-ai-usage';
import { useResource } from '@/features/commerce/hooks';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { Badge, ErrorState, LoadingBlock } from '@/features/commerce/components/primitives';

/** The §9.8 ladder reads as operator guidance, not jargon: what the
 *  platform is doing right now and what changed at each threshold. */
const MODE_META: Record<AISpendMode, { label: string; tone: 'success' | 'warning' | 'danger'; hint: string }> = {
  normal: { label: 'Normal', tone: 'success', hint: 'AI requests run on the full model chain.' },
  economy: {
    label: 'Economy',
    tone: 'warning',
    hint: 'Soft budget reached — the cheapest capable model runs first until the UTC reset.',
  },
  exhausted: {
    label: 'Exhausted',
    tone: 'danger',
    hint: 'Daily budget spent — AI surfaces degrade to the constant AI-busy message until the UTC reset.',
  },
};

const BAR_TONE: Record<AISpendMode, string> = {
  normal: 'bg-zinc-900',
  economy: 'bg-amber-500',
  exhausted: 'bg-red-600',
};

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-1 font-display text-2xl text-zinc-950 tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-zinc-500">{hint}</p> : null}
    </div>
  );
}

function UsageView({ usage, reload }: { usage: AdminAIUsage; reload: () => void }) {
  const mode = MODE_META[usage.breakerState];
  const percent = usagePercent(usage.tokensUsed, usage.budget);
  const routes = orderedRouteEntries(usage.byRoute);

  return (
    <>
      {usage.ledgerDegraded ? (
        <div className="mb-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            The spend ledger backend is unreachable right now, so the figures below are a degraded
            zero-spend snapshot — they may understate real usage. Nothing was lost; the ledger resumes
            when the backend recovers.
          </span>
        </div>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Tokens today"
          value={usage.tokensUsed.toLocaleString()}
          hint={`${percent.toFixed(1).replace(/\.0$/, '')}% of the daily budget`}
        />
        <StatTile label="Hard budget" value={usage.budget.toLocaleString()} hint="Exhausted at this line" />
        <StatTile label="Soft budget" value={usage.softBudget.toLocaleString()} hint="Economy mode from this line" />
        <StatTile label="Ledger day (UTC)" value={usage.day} hint="Resets at 00:00 UTC" />
      </div>

      <div className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg text-zinc-950">Budget ladder</h2>
            <p className="mt-1 text-sm text-zinc-600">{mode.hint}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={mode.tone}>{mode.label}</Badge>
            <button
              type="button"
              onClick={() => void reload()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:border-zinc-500"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Refresh
            </button>
          </div>
        </div>
        <div
          className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100"
          role="progressbar"
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Daily AI token budget used: ${percent.toFixed(1)}%`}
        >
          <div className={`h-full rounded-full ${BAR_TONE[usage.breakerState]}`} style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-xs text-zinc-500 tabular-nums">
          {usage.tokensUsed.toLocaleString()} / {usage.budget.toLocaleString()} tokens used today
        </p>
      </div>

      <div className="mt-6 rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="font-display text-lg text-zinc-950">Per-surface split</h2>
        <p className="mt-1 text-sm text-zinc-600">
          Where today&apos;s tokens were spent, by the route tag recorded at the AI choke point.
        </p>
        {routes.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-600">No AI usage recorded for {usage.day} yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50">
                <tr className="text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
                  <th scope="col" className="px-3 py-2">Surface</th>
                  <th scope="col" className="px-3 py-2 text-right">Tokens</th>
                  <th scope="col" className="px-3 py-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {routes.map(([tag, tokens]) => (
                  <tr key={tag} className="text-zinc-800">
                    <td className="px-3 py-2 font-medium">{formatRouteTagLabel(tag)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{tokens.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right text-zinc-600 tabular-nums">{routeShare(tokens, usage.tokensUsed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export default function AdminAIUsagePage() {
  const { data, loading, error, reload } = useResource(() => getAdminAIUsage(), []);

  return (
    <AdminShell
      title="AI usage"
      description="Daily AI token spend against the platform budget — the §9.7 founder view behind the AI-spend breaker."
    >
      {loading && !data ? (
        <LoadingBlock rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void reload()} />
      ) : data ? (
        <UsageView usage={data} reload={() => void reload()} />
      ) : null}
    </AdminShell>
  );
}
