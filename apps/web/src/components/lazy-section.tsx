'use client';

/**
 * Renders below-the-fold sections only once they approach the viewport.
 *
 * The homepage ships up to 28 product/store cards in the initial render.
 * Deferring the grid bodies until they are ~400px from the viewport cuts the
 * first-render DOM + layout work on mobile roughly in half, and pairs with the
 * native `loading="lazy"` images so below-fold artwork is never fetched early.
 *
 * Fallback-safe: without IntersectionObserver (very old browsers, some bots)
 * the children render immediately, so nothing can ever be lost.
 */

import { useEffect, useRef, useState } from 'react';

export const LAZY_SECTION_ROOT_MARGIN = '400px 0px';

export function LazySection({
  children,
  minHeight = 320,
  className,
}: {
  children: React.ReactNode;
  /** Approximate rendered height, keeps the page from collapsing while deferred. */
  minHeight?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { rootMargin: LAZY_SECTION_ROOT_MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={className}>
      {revealed ? (
        children
      ) : (
        <div style={{ minHeight }} aria-hidden className="w-full" />
      )}
    </div>
  );
}
