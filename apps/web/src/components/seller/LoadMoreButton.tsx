'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import type { LoadMoreHandle } from '@/lib/studio-api';

/**
 * Quiet "Load more" control for paginated seller dashboard lists.
 * Deliberately understated (owner's anti-slop directive): a bordered button
 * with an explicit loading state — no gradient, no bounce, no emoji.
 */
export function LoadMoreButton({ handle, label }: { handle: LoadMoreHandle; label: string }) {
  if (!handle.available) return null;
  return (
    <div className="flex justify-center pt-1">
      <button
        type="button"
        disabled={handle.loading}
        onClick={handle.onLoadMore}
        className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 shadow-sm transition hover:border-stone-300 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
      >
        {handle.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        <span>{handle.loading ? 'Loading…' : `Load more ${label}`}</span>
      </button>
    </div>
  );
}
