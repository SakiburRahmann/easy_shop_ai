'use client';

/**
 * Scroll-entrance wrapper — the platform-wide motion primitive.
 *
 * Content-first by design: the element renders VISIBLE in the server HTML and
 * on first paint. Only after mount, if it is actually below the fold, is it
 * hidden and observed — so crawlers, fast readers and JS-disabled users never
 * lose content, while scrolling users get a GPU-cheap fade+rise entrance
 * (`.reveal-*` tokens in globals.css). Fires once; respects
 * `prefers-reduced-motion` via CSS, so no JS media-query checks are needed.
 *
 * `stagger` adds per-child entrance delays for grid/list children
 * (see `.reveal-in.stagger > *` rules in globals.css).
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cx } from '@/lib/utils';

export const REVEAL_ROOT_MARGIN = '0px 0px -8% 0px';

export function Reveal({
  children,
  className,
  delayMs = 0,
  stagger = false,
  minHeight,
  testId,
}: {
  children: ReactNode;
  className?: string;
  /** Entrance delay in ms (use for hand-tuned hero beats). */
  delayMs?: number;
  /** Give each direct child an incremental entrance delay. */
  stagger?: boolean;
  /** Optional min-height so delayed reveals never collapse the page. */
  minHeight?: number;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(true);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') return; // bots/old browsers: stay visible

    // Only animate what the user actually has to scroll to.
    if (node.getBoundingClientRect().top <= window.innerHeight) return;

    setRevealed(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: REVEAL_ROOT_MARGIN, threshold: 0.08 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const style = {
    '--motion-delay': `${delayMs}ms`,
    ...(minHeight ? { minHeight: `${minHeight}px` } : {}),
  } as CSSProperties;

  return (
    <div
      ref={ref}
      data-testid={testId}
      style={style}
      className={cx('reveal-root', revealed ? 'reveal-in' : 'reveal-init', stagger && 'stagger', className)}
    >
      {children}
    </div>
  );
}
