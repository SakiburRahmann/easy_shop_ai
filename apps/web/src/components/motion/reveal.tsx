'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Scroll-triggered reveal (motion system v2).
 *
 * The CSS-only `rise-in`/`data-entrance` animations fire on page load even for
 * content below the fold, so the user never sees them. `Reveal` starts children
 * in a hidden state and adds `reveal-visible` the first time the block enters
 * the viewport — the standard editorial storefront pattern (Apple/Linear/Shopify
 * all ship this) — with optional per-item stagger for grids.
 *
 * Honors prefers-reduced-motion: the globals.css kill-switch disables the
 * transition, so content simply appears (no movement) — and JS also short-
 * circuits to visible without observing, saving the listener.
 */

type RevealProps = {
  children: ReactNode;
  /** Tailwind-style className for the wrapper. */
  className?: string;
  /**
   * Stagger index within a grid (0-based). Adds `transition-delay` via
   * `--reveal-delay` so sibling items cascade instead of blinking together.
   */
  index?: number;
  /** Caps computed delay for long lists so late rows don't feel laggy. */
  staggerMs?: number;
  as?: 'div' | 'section' | 'li' | 'article' | 'header' | 'footer' | 'aside' | 'p' | 'h1' | 'h2';
};

export function Reveal({ children, className, index = 0, staggerMs = 60, as = 'div' }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  // CONTENT-FIRST: the server HTML and first paint render VISIBLE. Only after
  // mount, if the block is proven to be below the fold, is it hidden and
  // observed — so crawlers, JS-off users and fast readers always get full
  // content (SEO), while scrolling users still get the entrance animation
  // (below-fold content is off-screen during the flip, so nothing flickers).
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    if (node.getBoundingClientRect().top <= window.innerHeight) {
      return; // already on screen at mount: keep it visible, skip the animation
    }
    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const delay = Math.min(index, 11) * staggerMs;
  const Tag = as;
  return (
    <Tag
      ref={ref as never}
      className={`reveal${visible ? ' reveal-visible' : ''}${className ? ` ${className}` : ''}`}
      style={delay > 0 ? ({ ['--reveal-delay' as string]: `${delay}ms` } as React.CSSProperties) : undefined}
    >
      {children}
    </Tag>
  );
}
