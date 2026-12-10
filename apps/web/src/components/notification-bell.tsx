'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/features/commerce/api';
import { safeHref } from '@/features/commerce/cart-actions';
import { formatDateTime, pluralize } from '@/features/commerce/format';
import { useRealtime } from '@/features/commerce/hooks';
import { normalizeNotifications, type NotificationDTO } from '@/features/commerce/normalize';
import {
  countUnreadNotifications,
  formatUnreadBadge,
  mergeNotification,
} from '@/features/commerce/notification-helpers';
import { useAuth } from '@/lib/auth-context';

export function NotificationBell() {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const list = await getNotifications();
      setItems(list);
      setLoaded(true);
    } catch {
      // Quietly keep existing items if background refresh fails
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setLoaded(false);
      setOpen(false);
      return;
    }
    void load();
  }, [user, load]);

  useRealtime(
    user?.id ? { table: 'notifications', event: '*', filter: `user_id=eq.${user.id}` } : null,
    (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        const parsed = normalizeNotifications([payload.new]);
        const entry = parsed[0];
        if (entry) {
          setItems((current) => mergeNotification(current, entry));
          return;
        }
      }
      void load();
    },
  );

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const unreadCount = countUnreadNotifications(items);
  const badgeText = formatUnreadBadge(unreadCount);

  async function handleSelect(entry: NotificationDTO) {
    setOpen(false);
    if (!entry.isRead) {
      setItems((current) => current.map((n) => (n.id === entry.id ? { ...n, isRead: true } : n)));
      try {
        await markNotificationRead(entry.id);
      } catch {
        // Re-syncs on next load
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

  async function handleMarkAll() {
    const unreadIds = items.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setMarkingAll(true);
    setItems((current) => current.map((n) => ({ ...n, isRead: true })));
    try {
      await markAllNotificationsRead(unreadIds);
    } catch {
      void load();
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void load();
        }}
        className="relative flex h-10 w-10 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100"
        aria-label={unreadCount > 0 ? `Notifications, ${pluralize(unreadCount, 'unread message')}` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell className="h-5 w-5" aria-hidden />
        {badgeText ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-md bg-ink px-1 text-[11px] font-bold text-white">
            {badgeText}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Recent notifications"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
            <span className="text-sm font-semibold text-zinc-900">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAll()}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden />
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {!loaded ? (
              <p className="px-4 py-6 text-center text-xs text-zinc-500">Loading notifications…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-zinc-500">
                No notifications yet. Order updates and store replies appear here live.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {items.slice(0, 6).map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => void handleSelect(entry)}
                      className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-zinc-50 ${
                        entry.isRead ? '' : 'bg-accent-soft/60'
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          entry.isRead ? 'bg-transparent' : 'bg-accent'
                        }`}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-zinc-900">{entry.title}</span>
                        {entry.body ? (
                          <span className="mt-0.5 line-clamp-2 block text-xs text-zinc-600">{entry.body}</span>
                        ) : null}
                        {entry.createdAt ? (
                          <span className="mt-1 block text-[11px] text-zinc-500">{formatDateTime(entry.createdAt)}</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-zinc-100 bg-zinc-50 px-4 py-2.5 text-center">
            <Link
              href="/account/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-accent hover:text-accent-strong"
            >
              View all notifications →
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
