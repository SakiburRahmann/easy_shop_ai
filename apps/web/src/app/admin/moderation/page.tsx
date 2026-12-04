'use client';

import { useState } from 'react';
import { Check, EyeOff, Flag, Star } from 'lucide-react';
import { errorMessage, getAdminModeration, moderateContent } from '@/features/commerce/api';
import { formatDateTime } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import type { ModerationItem } from '@/features/commerce/normalize';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock } from '@/features/commerce/components/primitives';

type Tab = 'reviews' | 'questions';

function ModerationView() {
  const { data, loading, error, reload, setData } = useResource(getAdminModeration, []);
  const [tab, setTab] = useState<Tab>('reviews');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function decide(item: ModerationItem, status: 'published' | 'hidden', message: string) {
    setBusyId(item.id);
    setNotice(null);
    try {
      await moderateContent(item.kind, item.id, { status });
      setData((current) =>
        current
          ? {
              reviews: current.reviews.filter((entry) => entry.id !== item.id),
              questions: current.questions.filter((entry) => entry.id !== item.id),
            }
          : current,
      );
      setNotice(message);
    } catch (err) {
      setNotice(errorMessage(err, 'The decision could not be saved.'));
    } finally {
      setBusyId(null);
    }
  }

  const items = tab === 'reviews' ? data?.reviews ?? [] : data?.questions ?? [];
  const counts = { reviews: data?.reviews.length ?? 0, questions: data?.questions.length ?? 0 };
  const flagged = {
    reviews: (data?.reviews ?? []).filter((entry) => entry.status === 'flagged').length,
    questions: (data?.questions ?? []).filter((entry) => entry.status === 'flagged').length,
  };
  const flaggedTotal = flagged.reviews + flagged.questions;

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2" role="tablist">
        {(Object.keys(counts) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition ${
              tab === key ? 'bg-stone-950 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:ring-stone-400'
            }`}
          >
            {key === 'reviews' ? 'Product reviews' : 'Product questions'} ({counts[key]}
            {flagged[key] > 0 ? `, ${flagged[key]} flagged` : ''})
          </button>
        ))}
      </div>
      {!loading && flaggedTotal > 0 ? (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900" role="status">
          {flaggedTotal} {flaggedTotal === 1 ? 'item needs' : 'items need'} a decision: publish it to clear the flag, or hide it from shoppers.
        </p>
      ) : null}
      {notice ? (
        <p className="mb-4 rounded-xl bg-stone-100 px-4 py-2 text-sm text-stone-700" role="status">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={3} /> : null}
      {!loading && items.length === 0 ? (
        <EmptyState icon={<Check className="h-5 w-5" />} title="Nothing to review" description="No published or flagged content is waiting in this queue." />
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.rating !== null ? (
                      <span className="inline-flex items-center gap-1 text-sm text-stone-900">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {item.rating}
                      </span>
                    ) : null}
                    <span className="text-sm font-medium text-stone-950">{item.title || (item.kind === 'product-review' ? 'Review' : 'Question')}</span>
                    <Badge tone={item.status === 'flagged' ? 'warning' : item.status === 'hidden' ? 'neutral' : 'success'}>
                      {item.status === 'flagged' ? <Flag className="h-3 w-3" /> : null} {item.status}
                    </Badge>
                  </div>
                  {item.body ? <p className="mt-1.5 text-sm text-stone-700">{item.body}</p> : null}
                  <p className="mt-2 text-xs text-stone-500">
                    {item.authorName ?? 'Anonymous'}
                    {item.productName ? ` · on ${item.productName}` : ''} · {item.createdAt ? formatDateTime(item.createdAt) : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {item.status !== 'published' ? (
                    <Button size="sm" disabled={busyId === item.id} onClick={() => void decide(item, 'published', 'Content published.')}>
                      <Check className="h-3.5 w-3.5" /> Publish
                    </Button>
                  ) : null}
                  <Button size="sm" variant="danger" disabled={busyId === item.id} onClick={() => void decide(item, 'hidden', 'Content hidden from shoppers.')}>
                    <EyeOff className="h-3.5 w-3.5" /> Hide
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function AdminModerationPage() {
  return (
    <CommercePage>
      <AdminShell title="Moderation" description="Reviews and product questions flagged by customers or stores. Publish them or hide them from shoppers.">
        <ModerationView />
      </AdminShell>
    </CommercePage>
  );
}
