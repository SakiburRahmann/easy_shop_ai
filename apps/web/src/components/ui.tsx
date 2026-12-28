'use client';

import { cx } from '@/lib/utils';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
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
  'btn-motion inline-flex items-center justify-center gap-2 rounded-full font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ember',
  secondary: 'bg-ember text-white hover:bg-ember-strong',
  outline: 'border border-line-strong bg-paper text-ink hover:border-ink',
  ghost: 'text-ink hover:bg-ink/5',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-4 text-[13px]',
  md: 'h-11 px-5 text-sm',
  lg: 'h-13 px-7 text-[15px]',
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
  'w-full rounded-2xl border border-line-strong bg-paper px-4 text-sm text-ink outline-none transition placeholder:text-zinc-400 focus:border-ink focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-muted';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cx('block text-[13px] font-medium text-ink', className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(fieldControlBase, 'h-11 rounded-full px-4', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cx(fieldControlBase, 'min-h-[96px] py-3', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cx(fieldControlBase, 'h-11 rounded-full px-4', className)} {...props} />;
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
          <span className="ml-0.5 text-accent" aria-hidden>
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
        <p className="text-xs text-muted">{hint}</p>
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
      box: 'border-line bg-paper text-ink',
      iconColor: 'text-ink',
      Icon: Info,
    },
    success: {
      box: 'border-butter/60 bg-butter/15 text-ink',
      iconColor: 'text-clay',
      Icon: CheckCircle2,
    },
    warning: {
      box: 'border-butter/60 bg-butter/15 text-ink',
      iconColor: 'text-clay',
      Icon: AlertTriangle,
    },
    danger: {
      box: 'border-ember-border bg-ember-soft text-ember-strong',
      iconColor: 'text-ember',
      Icon: AlertCircle,
    },
  };
  const { box, iconColor, Icon } = toneStyles[tone];
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm', box, className)}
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
    neutral: 'bg-ink text-paper',
    slate: 'bg-zinc-200 text-ink-soft',
    green: 'bg-butter/40 text-ink',
    amber: 'bg-butter/40 text-ink',
    red: 'bg-ember-soft text-ember-strong',
  } as const;
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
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
    <div className={cx('rounded-[28px] border border-line bg-paper', className)}>{children}</div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-2xl', className)} aria-hidden />;
}

/**
 * Section heading: an oversized Fraunces title with an optional index number,
 * count pill and round action link. `eyebrow` stays accepted for call-site
 * compatibility and renders as a small plain label.
 */
export function SectionHeading({
  eyebrow,
  title,
  meta,
  actionHref,
  actionLabel,
  id,
  index,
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
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {(index || eyebrow) && (
          <p className="mb-2 flex items-center gap-2.5 text-[13px] font-medium text-muted">
            {index ? (
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-2 text-[11px] font-semibold text-paper tabular-nums">
                {index}
              </span>
            ) : null}
            {eyebrow}
          </p>
        )}
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2
            id={id}
            className="font-display text-[32px] leading-[1.04] font-semibold tracking-[-0.025em] text-ink sm:text-[44px]"
          >
            {title}
          </h2>
          {meta && (
            <span className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-medium text-muted tabular-nums">
              {meta}
            </span>
          )}
        </div>
      </div>
      {actionHref && actionLabel && (
        <Link
          href={actionHref}
          className="btn-motion group inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-paper py-2 pr-2.5 pl-4 text-sm font-semibold text-ink hover:border-ink hover:bg-ink hover:text-paper"
        >
          {actionLabel}
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-paper transition-colors group-hover:bg-ember">
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        </Link>
      )}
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
            i <= filledCount ? 'fill-butter text-butter' : 'fill-zinc-300 text-zinc-300',
          )}
          aria-hidden
        />
      ))}
    </span>
  );
}

function EmptyStateIllustration() {
  return (
    <svg
      viewBox="0 0 120 72"
      className="mx-auto mb-4 h-20 w-32 text-zinc-400"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="18" y="10" width="34" height="24" rx="8" />
      <rect x="22" y="40" width="34" height="24" rx="8" />
      <rect x="64" y="24" width="36" height="40" rx="10" />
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
    <div className="flex flex-col items-center justify-center rounded-[28px] border border-dashed border-line-strong bg-paper px-6 py-16 text-center">
      {icon ? <div className="mb-3 text-muted">{icon}</div> : <EmptyStateIllustration />}
      <h2 className="font-display text-[24px] leading-tight font-semibold text-ink">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{description}</p>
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
      className="flex flex-col items-center justify-center rounded-[28px] border border-ember-border bg-ember-soft px-6 py-12 text-center"
    >
      <AlertCircle className="mb-2.5 h-6 w-6 text-ember" aria-hidden />
      <h2 className="font-display text-[24px] leading-tight font-semibold text-ink">
        {resolveErrorTitle(title)}
      </h2>
      <p className="mt-1 max-w-md text-sm text-ink-soft/80">{message}</p>
      {onRetry && (
        <Button type="button" variant="danger" size="md" onClick={onRetry} className="mt-4">
          Try again
        </Button>
      )}
    </div>
  );
}
