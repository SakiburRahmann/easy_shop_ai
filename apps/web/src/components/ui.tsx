'use client';

import { cx } from '@/lib/utils';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50';

const variants: Record<ButtonVariant, string> = {
  // "Ink" primary (DESIGN.md): near-black commerce action, no gradient/purple.
  primary: 'bg-ink text-white hover:bg-ink-strong active:bg-ink',
  secondary: 'bg-accent text-white hover:bg-accent-strong',
  outline: 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50',
  ghost: 'text-zinc-700 hover:bg-zinc-100',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({ variant = 'primary', size = 'md', className, ...props }: ButtonProps) {
  return <button className={cx(base, variants[variant], sizes[size], className)} {...props} />;
}

interface ButtonLinkProps extends ComponentProps<typeof Link> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonLinkProps) {
  return <Link className={cx(base, variants[variant], sizes[size], className)} {...props} />;
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'slate' | 'green' | 'amber' | 'red';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-zinc-100 text-zinc-700',
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
  } as const;
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'rounded-lg border border-zinc-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-md', className)} aria-hidden />;
}

/**
 * Editorial section heading (owner 12-07 design directive): teal index
 * numeral + uppercase eyebrow + serif display title, separated by a hairline
 * rule, with an optional trailing link and data-driven `meta` count. Gives
 * every marketplace section the same human-made rhythm instead of bare bold
 * sans headings. Never filler: `meta` should carry live counts only.
 */
export function SectionHeading({
  index,
  eyebrow,
  title,
  meta,
  actionHref,
  actionLabel,
  id,
}: {
  index?: string;
  eyebrow?: string;
  title: string;
  meta?: string;
  actionHref?: string;
  actionLabel?: string;
  id?: string;
}) {
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        {index && (
          <span className="font-mono text-xs font-semibold tabular-nums text-accent" aria-hidden>
            {index}
          </span>
        )}
        {eyebrow && (
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
            {eyebrow}
          </span>
        )}
        <h2 id={id} className="font-display text-xl font-semibold tracking-tight text-zinc-900">
          {title}
        </h2>
        {meta && <span className="text-xs tabular-nums text-zinc-400">{meta}</span>}
        {actionHref && actionLabel && (
          <Link
            href={actionHref}
            className="link-underline ml-auto text-sm font-medium text-accent hover:text-accent-strong"
          >
            {actionLabel}
          </Link>
        )}
      </div>
      <div className="mt-2.5 h-px w-full bg-gradient-to-r from-zinc-200 via-zinc-200 to-transparent" />
    </div>
  );
}

export function StarRating({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 14 : 18;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Rated ${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg
          key={i}
          width={dim}
          height={dim}
          viewBox="0 0 20 20"
          className={i <= Math.round(rating) ? 'fill-amber-400' : 'fill-zinc-200'}
          aria-hidden
        >
          <path d="M10 1.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L10 14.9l-5.3 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
        </svg>
      ))}
    </span>
  );
}

/**
 * Default decorative illustration for empty states: a storefront shelving
 * motif drawn with currentColor strokes so it inherits the surrounding zinc
 * tone. Purely decorative (aria-hidden) — the title/description carry the
 * meaning; this just gives the eye an anchor instead of a bare wall of text.
 */
function EmptyStateIllustration() {
  return (
    <svg
      viewBox="0 0 120 72"
      className="mx-auto mb-4 h-20 w-32 text-zinc-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="18" y="10" width="34" height="24" rx="3" />
      <rect x="22" y="40" width="34" height="24" rx="3" />
      <rect x="64" y="24" width="36" height="40" rx="3" />
      <path d="M70 34h24M70 42h24M70 50h16" />
      <circle cx="35" cy="22" r="6" />
      <path d="M27 34c0-6 4-10 8-10s8 4 8 10" />
    </svg>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center">
      {icon ? <div className="mb-3 text-zinc-500">{icon}</div> : <EmptyStateIllustration />}
      {/* h2 not h3: empty states render directly under the page h1 on
      /compare, /orders etc. — an h3 there skipped a heading level. Same
      classes → zero visual change. */}
      <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-zinc-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 px-6 py-12 text-center"
    >
      <h2 className="text-base font-semibold text-red-800">Something went wrong</h2>
      <p className="mt-1 text-sm text-red-600">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Try again
        </button>
      )}
    </div>
  );
}
