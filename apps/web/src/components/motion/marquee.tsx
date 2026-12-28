'use client';

import type { ReactNode } from 'react';
import { cx } from '@/lib/utils';

/**
 * Continuous horizontal ribbon. Two identical copies scroll by half the track
 * width. Pauses on hover. Under prefers-reduced-motion the copy is hidden and
 * the ribbon becomes a static row (see globals.css).
 */
export function Marquee({
  items,
  durationSeconds = 34,
  reverse = false,
  className,
  copyClassName,
  separator,
}: {
  items: ReactNode[];
  durationSeconds?: number;
  reverse?: boolean;
  className?: string;
  copyClassName?: string;
  separator?: ReactNode;
}) {
  const copy = (
    <>
      {items.map((item, i) => (
        <span key={i} className={cx('inline-flex shrink-0 items-center', copyClassName)}>
          {item}
          {separator ? (
            <span className="mx-5 inline-flex shrink-0 items-center sm:mx-7" aria-hidden>
              {separator}
            </span>
          ) : null}
        </span>
      ))}
    </>
  );
  return (
    <div className={cx('marquee', className)} data-reverse={reverse ? 'true' : undefined}>
      <div
        className="marquee-track"
        style={{ ['--marquee-duration' as string]: `${durationSeconds}s` } as React.CSSProperties}
      >
        <div className="marquee-copy">{copy}</div>
        <div className="marquee-copy" aria-hidden="true">
          {copy}
        </div>
      </div>
    </div>
  );
}
