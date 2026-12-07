'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { Bell } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { errorMessage, getNotifications, markAllNotificationsRead, markNotificationRead } from '@/features/commerce/api';
import { safeHref } from '@/features/commerce/cart-actions';
import { formatUnreadCountLabel } from '@/features/commerce/checkout-presentation';
import { formatDateTime } from '@/features/commerce/format';
import { useRealtime, useResource } from '@/features/commerce/hooks';
import type { NotificationDTO } from '@/features/commerce/normalize';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

function NotificationsView() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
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
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium tabular-nums text-stone-500">{formatUnreadCountLabel(unread)}</span>
            <Button variant="secondary" loading={markingAll} onClick={() => void markAll()} disabled={unread === 0}>
              Mark all as read
            </Button>
          </div>
        }
      />

      {actionError ? (
        <p className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">
          {actionError}
        </p>
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={4} /> : null}

      {!loading && notifications.length === 0 ? (
        <EmptyState icon={<Bell className="h-5 w-5" />} title="No notifications yet" description="Order updates and store replies will show up here." />
      ) : (
        <ul className="divide-y divide-stone-200 rounded-lg border border-zinc-200 bg-white">
          {notifications.map((entry, idx) => (
            <motion.li
              key={entry.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.03 * Math.min(idx, 8), ease: [0.16, 1, 0.3, 1] }}
            >
              <button
                type="button"
                onClick={() => void open(entry)}
                className={`flex w-full items-start gap-3 px-5 py-4 text-left transition hover:bg-stone-50 ${entry.isRead ? '' : 'bg-stone-50/70'}`}
              >
                {!entry.isRead ? <span className="mt-0.5 shrink-0 text-xs font-semibold text-accent">Unread</span> : null}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-stone-950">{entry.title}</span>
                    {entry.createdAt ? <span className="text-xs tabular-nums text-stone-500">{formatDateTime(entry.createdAt)}</span> : null}
                  </span>
                  {entry.body ? <span className="mt-0.5 block text-sm text-stone-600">{entry.body}</span> : null}
                  {entry.link ? <span className="link-underline mt-1 inline-block text-xs text-stone-600">Open related page →</span> : null}
                </span>
              </button>
            </motion.li>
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
