'use client';

/**
 * Floating compare tray (Backlog #3: "compare-bar persistence polish").
 *
 * Toggling compare on a product card previously gave NO visible feedback —
 * the selection lived in localStorage and users had to find /compare on
 * their own. This tray persists across pages, shows the live selection
 * count, links into the side-by-side comparison, and offers a one-click
 * clear. Sits bottom-LEFT so it never collides with the Platform AI widget
 * (bottom-right); hidden on /compare itself and on full-bleed routes.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { COMPARE_CHANGED_EVENT, clearCompare, readCompareIds } from '@/lib/compare-storage';

export function CompareTray() {
  const pathname = usePathname() ?? '/';
  const [count, setCount] = useState(0);

  useEffect(() => {
    const sync = () => setCount(readCompareIds().length);
    sync();
    window.addEventListener(COMPARE_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COMPARE_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // The /compare page IS the tray's destination; full-bleed storefront/seller
  // routes render without marketplace chrome at all (note: '/stores' is the
  // marketplace directory and KEEPS the tray — /store/* are the storefronts).
  if (count === 0 || pathname.startsWith('/compare')) return null;
  const isStorefront = pathname === '/store' || pathname.startsWith('/store/');
  if (isStorefront || pathname.startsWith('/seller')) return null;

  return (
    <div
      role="region"
      aria-label={`Product comparison tray, ${count} ${count === 1 ? 'item' : 'items'}`}
      className="compare-tray-anchor fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl border border-zinc-200 bg-white/95 py-1.5 pl-3 pr-1.5 shadow-lg backdrop-blur-sm rise-in sm:bottom-5 sm:left-5"
    >
      <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 sm:text-sm">
        <ArrowLeftRight className="h-4 w-4 text-accent" aria-hidden />
        {/*
          Compact on <sm: at 390px the full label pushes the pill's right edge
          to ~281px, underneath the Platform AI widget FAB (left edge 222px,
          z-50) — measured on production, the FAB paints over the Compare CTA.
          Icon + CTA keep the pill at ~154px wide (68px clearance). The count
          stays available to assistive tech via the region aria-label above.
        */}
        {/* key={count} replays bubble-in on every add/remove so the tray gives
            visible feedback for each selection change, not just text swapping.
            240ms, transform/opacity only (no CLS); aria-live announces the new
            count for screen readers since the region aria-label is static. */}
        <span className="hidden sm:block" aria-live="polite">
          <span key={count} className="bubble-in inline-block tabular-nums">
            {count} {count === 1 ? 'item' : 'items'} to compare
          </span>
        </span>
      </span>
      <Link
        href="/compare"
        className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-ink-strong sm:text-sm"
      >
        Compare
      </Link>
      <button
        type="button"
        onClick={() => clearCompare()}
        aria-label="Clear comparison selection"
        title="Clear comparison"
        className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-700"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
