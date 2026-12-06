'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { errorMessage, getNotifications, markAllNotificationsRead, markNotificationRead } from '@/features/commerce/api';
import { formatDateTime } from '@/features/commerce/format';
import { useRealtime, useResource } from '@/features/commerce/hooks';
import type { NotificationDTO } from '@/features/commerce/normalize';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';
import { safeHref } from '@/features/commerce/cart-actions';

function NotificationsView() {
  const router = useRouter();
  const { user } = useAuth();
  const { data, loading, error, reload, setData } = useResource(getNotifications, []);
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const live = useRealtime(
    user?.id ? { table: 'notifications', event: '*', filter: `user_id=eq.${user.id}` } : null,
    () => void reload(),
  );

  const notifications = data ?? [];
  const unread = notifications.filter((entry) => !entry.isRead).length;

  async function open(entry: NotificationDTO) {
    if (!entry.isRead) {
      setData((current) => (current ?? []).map((candidate) => (candidate.id === entry.id ? { ...candidate, isRead: true } : candidate)));
      try {
        await markNotificationRead(entry.id);
      } catch {
        // The row is still marked locally; the next refresh re-syncs it.
      }
    }
    if (!entry.link) return;
    if (entry.link.startsWith('/')) {
      router.push(entry.link);
      return;
    }
    const href = safeHref(entry.link);
    if (href) window.open(href, '_blank', 'noopener,noreferrer');
  }

  async function markAll() {
    const ids = notifications.filter((entry) => !entry.isRead).map((entry) => entry.id);
    if (ids.length === 0) return;
    setMarkingAll(true);
    setActionError(null);
    setData((current) => (current ?? []).map((entry) => ({ ...entry, isRead: true })));
    try {
      await markAllNotificationsRead(ids);
    } catch (err) {
      setActionError(errorMessage(err, 'Could not mark all notifications as read.'));
      void reload();
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Notifications"
        description={
          live
            ? 'Order updates and replies from stores, delivered live while you are signed in.'
            : 'Order updates and replies from stores.'
        }
        actions={
          <Button variant="secondary" loading={markingAll} onClick={() => void markAll()} disabled={unread === 0}>
            Mark all as read
          </Button>
        }
      />

      {actionError ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">
          {actionError}
        </p>
      ) : null}
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={4} /> : null}

      {!loading && notifications.length === 0 ? (
        <EmptyState icon={<Bell className="h-5 w-5" />} title="No notifications yet" description="Order updates and store replies will show up here." />
      ) : (
        <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
          {notifications.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => void open(entry)}
                className={`flex w-full items-start gap-3 px-5 py-4 text-left transition hover:bg-stone-50 ${entry.isRead ? '' : 'bg-stone-50/60'}`}
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${entry.isRead ? 'bg-transparent' : 'bg-stone-950'}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-stone-950">{entry.title}</span>
                    {entry.createdAt ? <span className="text-xs text-stone-500">{formatDateTime(entry.createdAt)}</span> : null}
                  </span>
                  {entry.body ? <span className="mt-0.5 block text-sm text-stone-600">{entry.body}</span> : null}
                  {entry.link ? <span className="mt-1 block text-xs text-stone-500">Open related page →</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function NotificationsPage() {
  return (
    <CommercePage>
      <RequireSignedIn title="Sign in to see your notifications">
        <NotificationsView />
      </RequireSignedIn>
    </CommercePage>
  );
}
