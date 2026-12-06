'use client';

/**
 * Floating compare tray (HANDOFF_LOG backlog #3 "compare-bar persistence").
 *
 * Toggling Compare on a product card used to give zero feedback — the selection
 * sat invisible in localStorage until the user found /compare. This bar floats
 * bottom-left (the AI widget owns bottom-right), persists the live selection,
 * announces count changes politely to screen readers, and can be dismissed for
 * the session; a NEW selection always brings it back.
 */

import { compareCountLabel, clearCompareIds, readCompareIds } from '@/lib/compare-store';
import { COMPARE_CHANGED_EVENT } from '@/lib/compare-store';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export function CompareBar() {
  const pathname = usePathname() ?? '/';
  const [count, setCount] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const sync = () => setCount(readCompareIds().length);
    sync();
    window.addEventListener(COMPARE_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COMPARE_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // A fresh selection re-opens the bar after a manual dismissal.
  useEffect(() => {
    if (count > 0) setDismissed(false);
  }, [count]);

  const hidden = !mounted || count === 0 || dismissed || pathname.startsWith('/compare');

  return (
    <>
      {hidden ? null : (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-4 right-4 z-40 sm:right-auto sm:bottom-5 sm:left-5"
        >
          <div className="flex max-w-fit items-center gap-2 rounded-full border border-zinc-200 bg-white/95 py-2 pr-2 pl-4 shadow-lg backdrop-blur">
            <span className="text-xs font-medium whitespace-nowrap text-zinc-700 sm:text-sm">
              {compareCountLabel(count)}
            </span>
            <Link
              href="/compare"
              className="rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-indigo-700 sm:text-sm"
            >
              Compare now
            </Link>
            <button
              type="button"
              onClick={clearCompareIds}
              className="rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap text-zinc-500 hover:text-zinc-800"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Hide the compare bar"
              className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
