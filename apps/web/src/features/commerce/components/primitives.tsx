'use client';

import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { AlertTriangle, ChevronDown, Loader2, Minus, Plus } from 'lucide-react';
import type { StatusTone } from '../order-status';
import { formatMoney } from '../format';

/**
 * Small presentational kit for the commerce screens. It deliberately lives in
 * this feature folder: the marketplace UI kit may replace these pieces
 * later without touching page logic.
 *
 * Every colour here comes from the DESIGN.md "Ink & Teal" tokens (ink for the
 * primary action, teal for the focus ring, zinc for surfaces) so the
 * transactional screens match the marketplace chrome around them.
 */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-pine text-paper hover:bg-pine-strong',
  secondary: 'border border-line-strong bg-paper text-ink hover:border-ink hover:bg-mist',
  ghost: 'text-ink hover:bg-zinc-100',
  danger: 'border border-red-200 bg-paper text-red-700 hover:bg-red-50',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading = false, className = '', children, disabled, ...rest }: ButtonProps) {
  // Min-height (not fixed height): a long label that wraps on a narrow phone
  // grows the button instead of clipping, while one-line labels still match
  // the 32/40/48px control heights of components/ui.tsx.
  const sizing = size === 'sm' ? 'min-h-9 px-3.5 py-1.5 text-[13px]' : size === 'lg' ? 'min-h-12 px-6 py-2.5 text-[15px]' : 'min-h-11 px-5 py-2 text-sm';
  return (
    <button
      type="button"
      className={`btn-motion inline-flex items-center justify-center gap-2 rounded-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50 ${BUTTON_VARIANTS[variant]} ${sizing} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 className={`animate-spin text-zinc-500 ${className}`} aria-label="Loading" />;
}

const inputClass =
  'w-full rounded-lg border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink placeholder:text-muted transition focus:border-pine focus:outline-none focus:ring-2 focus:ring-pine/15 disabled:bg-zinc-50 disabled:text-muted';

export function Input({ className = '', invalid = false, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={`${inputClass} ${invalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/10' : ''} ${className}`} {...rest} />;
}

export function Textarea({ className = '', invalid = false, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea aria-invalid={invalid || undefined} className={`${inputClass} min-h-24 resize-y ${invalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/10' : ''} ${className}`} {...rest} />;
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select className={`${inputClass} appearance-none pr-9 ${className}`} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
    </span>
  );
}

export function Field({ label, error, hint, htmlFor, children, className = '' }: { label?: string; error?: string; hint?: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-zinc-700">
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-zinc-500">{hint}</p>
      ) : null}
    </div>
  );
}

const BADGE_TONES: Record<StatusTone | 'brand', string> = {
  neutral: 'bg-zinc-100 text-ink ring-zinc-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  brand: 'bg-pine text-paper ring-pine',
};

export function Badge({ tone = 'neutral', className = '', children }: { tone?: StatusTone | 'brand'; className?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE_TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Money({ cents, currency, className = '' }: { cents: number; currency?: string | null; className?: string }) {
  return <span className={className}>{formatMoney(cents, currency)}</span>;
}

export function QuantityStepper({ value, onChange, min = 1, max = 999, disabled = false, label = 'Quantity' }: { value: number; onChange: (next: number) => void; min?: number; max?: number; disabled?: boolean; label?: string }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-line-strong bg-paper" role="group" aria-label={label}>
      <button
        type="button"
        className="grid h-9 w-9 place-items-center rounded-l-lg text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label="Decrease quantity"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-8 text-center text-sm font-medium tabular-nums text-zinc-900" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="grid h-9 w-9 place-items-center rounded-r-lg text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label="Increase quantity"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Shimmering placeholder rows while a commerce screen loads its data. */
export function LoadingBlock({ label = 'Loading…', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton h-20 rounded-lg" aria-hidden />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center" role="alert">
      <AlertTriangle className="h-5 w-5 shrink-0" />
      <p className="flex-1">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Line drawing of a shopping bag used when an empty state has no icon of its
 * own. Drawn with currentColor so it picks up the surrounding zinc tone and
 * stays decoration (aria-hidden): the title carries the meaning.
 */
function EmptyBagIllustration() {
  return (
    <svg
      viewBox="0 0 96 96"
      className="mx-auto mb-4 h-20 w-20 text-zinc-400"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 32h60l-5 48a6 6 0 0 1-6 5H29a6 6 0 0 1-6-5l-5-48Z" />
      <path d="M34 40V24a14 14 0 0 1 28 0v16" />
    </svg>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[28px] border border-dashed border-line-strong bg-paper px-6 py-14 text-center">
      {icon ? <div className="mb-4 text-muted [&>svg]:h-7 [&>svg]:w-7">{icon}</div> : <EmptyBagIllustration />}
      <h2 className="font-display text-[26px] leading-tight font-semibold text-ink">{title}</h2>
      {description ? <p className="mt-2 max-w-md text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ id, eyebrow, title, description, actions }: { id?: string; eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 rounded-[32px] border border-line bg-paper px-6 py-7 sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
      <div className="max-w-3xl">
        {eyebrow ? <p className="mb-2 text-[13px] font-medium text-muted">{eyebrow}</p> : null}
        <h1 id={id} className="font-display text-[36px] leading-[1.02] font-semibold tracking-[-0.03em] text-ink sm:text-[48px]">{title}</h1>
        {description ? <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function PageContainer({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-2 py-6 sm:py-8 ${className}`}>{children}</div>;
}
