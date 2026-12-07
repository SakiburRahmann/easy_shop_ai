'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, EyeOff, Flag, Star } from 'lucide-react';
import { errorMessage, getAdminModeration, moderateContent } from '@/features/commerce/api';
import { formatDateTime } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import type { ModerationItem } from '@/features/commerce/normalize';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock } from '@/features/commerce/components/primitives';

type Tab = 'reviews' | 'storeReviews' | 'questions';
type StatusFilter = 'all' | 'flagged' | 'published' | 'hidden';

function ModerationView() {
  const { data, loading, error, reload, setData } = useResource(() => getAdminModeration(), []);
  const [tab, setTab] = useState<Tab>('reviews');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  async function decide(item: ModerationItem, status: 'published' | 'hidden', message: string) {
    setBusyId(item.id);
    setNotice(null);
    try {
      await moderateContent(item.kind, item.id, { status });
      const patchList = (list: ModerationItem[]) =>
        list.map((entry) => (entry.id === item.id ? { ...entry, status } : entry));
      setData((current) =>
        current
          ? {
              reviews: patchList(current.reviews),
              storeReviews: patchList(current.storeReviews),
              questions: patchList(current.questions),
            }
          : current,
      );
      setNotice({ text: message, tone: 'info' });
    } catch (err) {
      setNotice({ text: errorMessage(err, 'The decision could not be saved.'), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  const allInTab =
    tab === 'reviews'
      ? data?.reviews ?? []
      : tab === 'storeReviews'
        ? data?.storeReviews ?? []
        : data?.questions ?? [];
  const items = statusFilter === 'all' ? allInTab : allInTab.filter((entry) => entry.status === statusFilter);

  const counts: Record<Tab, number> = {
    reviews: data?.reviews.length ?? 0,
    storeReviews: data?.storeReviews.length ?? 0,
    questions: data?.questions.length ?? 0,
  };
  const flagged: Record<Tab, number> = {
    reviews: (data?.reviews ?? []).filter((entry) => entry.status === 'flagged').length,
    storeReviews: (data?.storeReviews ?? []).filter((entry) => entry.status === 'flagged').length,
    questions: (data?.questions ?? []).filter((entry) => entry.status === 'flagged').length,
  };
  const flaggedTotal = flagged.reviews + flagged.storeReviews + flagged.questions;

  const tabLabels: Record<Tab, string> = {
    reviews: 'Product reviews',
    storeReviews: 'Store reviews',
    questions: 'Product questions',
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-3">
        <div className="flex flex-wrap gap-5" role="tablist" aria-label="Moderation queues">
          {(Object.keys(counts) as Tab[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`border-b-2 pb-2 text-sm font-medium tabular-nums transition-colors ${
                tab === key
                  ? 'border-accent text-zinc-950'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900'
              }`}
            >
              {tabLabels[key]} ({counts[key]}
              {flagged[key] > 0 ? `, ${flagged[key]} flagged` : ''})
            </button>
          ))}
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 p-1" role="group" aria-label="Filter by status">
          {(['all', 'flagged', 'published', 'hidden'] as StatusFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                statusFilter === key
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
      {!loading && flaggedTotal > 0 ? (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900" role="status">
          {flaggedTotal} {flaggedTotal === 1 ? 'item needs' : 'items need'} a decision: publish it to clear the flag, or hide it from shoppers.
        </p>
      ) : null}

      {notice ? (
        <p
          className={`mb-4 rounded-xl px-4 py-2 text-sm ${
            notice.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-stone-100 text-stone-700'
          }`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={3} /> : null}

      {!loading && items.length === 0 ? (
        <EmptyState icon={<Check className="h-5 w-5" />} title="Nothing to review" description="No reviews or questions match this filter." />
      ) : (
        <ul className="space-y-4">
          {items.map((item) => {
            const targetHref =
              item.kind === 'store-review' && item.storeSlug
                ? `/store/${item.storeSlug}`
                : item.productSlug
                  ? `/product/${item.productSlug}`
                  : null;
            return (
              <li key={item.id} className="rounded-lg border border-zinc-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.rating !== null ? (
                        <span className="inline-flex items-center gap-1 text-sm text-stone-900">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {item.rating}
                        </span>
                      ) : null}
                      <span className="text-sm font-medium text-stone-950">
                        {item.title || (item.kind === 'product-review' ? 'Product review' : item.kind === 'store-review' ? 'Store review' : 'Question')}
                      </span>
                      <Badge tone={item.status === 'flagged' ? 'warning' : item.status === 'hidden' ? 'neutral' : 'success'}>
                        {item.status === 'flagged' ? <Flag className="h-3 w-3" /> : null} {item.status}
                      </Badge>
                    </div>
                    {item.body ? <p className="mt-1.5 text-sm text-stone-700">{item.body}</p> : null}
                    <p className="mt-2 text-xs text-stone-500">
                      {item.authorName ?? 'Anonymous'}
                      {item.productName ? ` · on ${item.productName}` : item.storeName ? ` · for ${item.storeName}` : ''}
                      {item.createdAt ? ` · ${formatDateTime(item.createdAt)}` : ''}
                      {targetHref ? (
                        <>
                          {' · '}
                          <Link href={targetHref} className="underline hover:text-stone-900">
                            View listing
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    {item.status !== 'published' ? (
                      <Button size="sm" disabled={busyId === item.id} onClick={() => void decide(item, 'published', 'Content published.')}>
                        <Check className="h-3.5 w-3.5" /> Publish
                      </Button>
                    ) : null}
                    {item.status !== 'hidden' ? (
                      <Button size="sm" variant="danger" disabled={busyId === item.id} onClick={() => void decide(item, 'hidden', 'Content hidden from shoppers.')}>
                        <EyeOff className="h-3.5 w-3.5" /> Hide
                      </Button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function AdminModerationPage() {
  return (
    <CommercePage>
      <AdminShell title="Moderation" description="Product reviews, store reviews, and Q&A. Publish cleared items or hide policy violations.">
        <ModerationView />
      </AdminShell>
    </CommercePage>
  );
}
