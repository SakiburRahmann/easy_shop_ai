'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Scroll-triggered reveal.
 *
 * Content-first: the server HTML and first paint render VISIBLE. After mount,
 * only blocks proven to be below the fold are hidden and observed, then settle
 * in with a short rise once they enter the viewport. Below-fold content is
 * off-screen during the flip, so nothing flickers; crawlers and JS-off users
 * always get full content. Honors prefers-reduced-motion by short-circuiting
 * to visible without observing.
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

export function Reveal({ children, className, index = 0, staggerMs = 70, as = 'div' }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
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
    if (node.getBoundingClientRect().top <= window.innerHeight * 0.98) {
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
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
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
