'use client';

import { cx } from '@/lib/utils';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { resolveErrorTitle, type AlertTone } from './ui-helpers';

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

const fieldControlBase =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-500 focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-500';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      className={cx('block text-xs font-medium tracking-wide text-zinc-700', className)}
      {...props}
    />
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(fieldControlBase, 'h-10', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cx(fieldControlBase, 'min-h-[88px] py-2.5', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cx(fieldControlBase, 'h-10', className)} {...props} />;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx('space-y-1.5', className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required ? (
          <span className="ml-0.5 text-red-600" aria-hidden>
            *
          </span>
        ) : null}
      </Label>
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-zinc-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Alert({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const toneStyles: Record<AlertTone, { box: string; iconColor: string; Icon: typeof Info }> = {
    info: {
      box: 'border-zinc-200 bg-zinc-50 text-zinc-800',
      iconColor: 'text-accent',
      Icon: Info,
    },
    success: {
      box: 'border-emerald-200 bg-emerald-50 text-emerald-900',
      iconColor: 'text-emerald-700',
      Icon: CheckCircle2,
    },
    warning: {
      box: 'border-amber-200 bg-amber-50 text-amber-900',
      iconColor: 'text-amber-700',
      Icon: AlertTriangle,
    },
    danger: {
      box: 'border-red-200 bg-red-50 text-red-900',
      iconColor: 'text-red-700',
      Icon: AlertCircle,
    },
  };
  const { box, iconColor, Icon } = toneStyles[tone];
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-lg border px-4 py-3 text-sm', box, className)}
    >
      <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', iconColor)} aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-xs leading-relaxed opacity-90">{children}</div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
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
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
            {eyebrow}
          </span>
        )}
        <h2 id={id} className="font-display text-xl font-semibold tracking-tight text-zinc-900">
          {title}
        </h2>
        {meta && <span className="text-xs tabular-nums text-zinc-500">{meta}</span>}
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
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]';
  const filledCount = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Rated ${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cx(
            iconClass,
            i <= filledCount
              ? 'fill-amber-400 text-amber-400'
              : 'fill-zinc-200 text-zinc-200',
          )}
          aria-hidden
        />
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
      classes -> zero visual change. */}
      <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-zinc-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 px-6 py-12 text-center"
    >
      <AlertCircle className="mb-2.5 h-6 w-6 text-red-600" aria-hidden />
      <h2 className="text-base font-semibold text-red-900">{resolveErrorTitle(title)}</h2>
      <p className="mt-1 max-w-md text-sm text-red-700">{message}</p>
      {onRetry && (
        <Button type="button" variant="danger" size="md" onClick={onRetry} className="mt-4">
          Try again
        </Button>
      )}
    </div>
  );
}
