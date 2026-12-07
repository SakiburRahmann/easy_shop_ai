'use client';

/**
 * Scroll-entrance motion system ("editorial motion" per DESIGN.md §2.4).
 *
 * Owner 2026-12-07 directive: the marketplace must feel designed, not
 * generated — animations, micro-interactions, a distinct modern language.
 * This component is the platform-wide primitive for that: elements reveal
 * with a short fade/rise as they enter the viewport, optionally staggered.
 *
 * Design rules (all guarded, see globals.css):
 *  - transform/opacity ONLY — no layout properties, so reveals never shift
 *    layout or affect CLS.
 *  - `prefers-reduced-motion: reduce` → everything renders visible with no
 *    motion (CSS override; this component still just toggles a class).
 *  - No-JS safe: initial hidden state is gated on `html.js-motion`, a class
 *    set by a 1-line inline script in layout.tsx BEFORE first paint. Without
 *    JS the content simply renders visible — nothing can ever be lost.
 *  - IntersectionObserver fires once per element then disconnects (no scroll
 *    listeners, no long-lived observers).
 *  - The LCP element on any page must NOT be wrapped in <Reveal>: an
 *    opacity-0 start delays the Largest Contentful Paint sample. Text or
 *    imagery that paints in the first viewport should stay static unless it
 *    is provably not the LCP element.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';

export type RevealVariant = 'fade-up' | 'fade' | 'scale';

/** Maximum stagger delay so long grids never feel sluggish (DESIGN.md: ≤0.5s). */
const MAX_DELAY_MS = 420;

export function Reveal({
  children,
  as: Tag = 'div',
  variant = 'fade-up',
  index,
  delayMs,
  className,
}: {
  children: ReactNode;
  /** Rendered element. */
  as?: 'div' | 'section' | 'li' | 'article' | 'aside';
  variant?: RevealVariant;
  /** Position within a grid/list — auto-computes a capped stagger delay. */
  index?: number;
  /** Explicit delay override (ms). */
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      // Ancient browsers / bots: show immediately, never lose content.
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const delay = delayMs ?? (index !== undefined ? Math.min(index * 55, MAX_DELAY_MS) : 0);

  return (
    <Tag
      ref={ref as never}
      data-motion={variant}
      style={delay ? ({ '--motion-delay': `${delay}ms` } as React.CSSProperties) : undefined}
      className={`${visible ? 'is-visible' : ''} ${className ?? ''}`.trim() || undefined}
    >
      {children}
    </Tag>
  );
}
