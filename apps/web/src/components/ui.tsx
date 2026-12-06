'use client';

import { cx } from '@/lib/utils';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 disabled:pointer-events-none disabled:opacity-50';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-stone-950 text-white hover:bg-stone-800',
  secondary: 'bg-[#14533C] text-white hover:bg-[#0F3F2D]',
  outline: 'border border-stone-300 bg-white text-stone-900 hover:border-stone-900 hover:bg-stone-50',
  ghost: 'text-stone-700 hover:bg-stone-200/60 hover:text-stone-950',
  danger: 'bg-red-700 text-white hover:bg-red-800',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs sm:text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-sm sm:text-base',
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
  tone?: 'neutral' | 'indigo' | 'green' | 'amber' | 'red';
  className?: string;
}) {
  const tones = {
    neutral: 'border-stone-200 bg-stone-100 text-stone-700',
    indigo: 'border-emerald-900/15 bg-emerald-950/[0.06] text-[#14533C]',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    red: 'border-red-200 bg-red-50 text-red-800',
  } as const;
  return (
    <span
      className={cx(
        'inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap',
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
        'rounded-lg border border-[#E4E2DC] bg-white',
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
          className={i <= Math.round(rating) ? 'fill-amber-600' : 'fill-stone-200'}
          aria-hidden
        >
          <path d="M10 1.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L10 14.9l-5.3 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
        </svg>
      ))}
    </span>
  );
}

function EmptyStateIllustration() {
  return (
    <svg
      viewBox="0 0 120 72"
      className="mx-auto mb-4 h-16 w-28 text-stone-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="18" y="10" width="34" height="24" rx="2" />
      <rect x="22" y="40" width="34" height="24" rx="2" />
      <rect x="64" y="24" width="36" height="40" rx="2" />
      <path d="M70 34h24M70 42h24M70 50h16" />
      <circle cx="35" cy="22" r="5" />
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
    <div className="flex flex-col items-center justify-center rounded-lg border border-[#E4E2DC] bg-white px-6 py-16 text-center">
      {icon ? <div className="mb-3 text-stone-400">{icon}</div> : <EmptyStateIllustration />}
      <h3 className="font-display text-lg font-semibold text-stone-950">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-stone-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50 px-6 py-12 text-center"
    >
      <h3 className="text-base font-semibold text-red-900">Something went wrong</h3>
      <p className="mt-1 text-sm text-red-700">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
        >
          Try again
        </button>
      )}
    </div>
  );
}
