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
 * this feature folder: Lane 3a owns the marketplace UI kit and may replace
 * these pieces later without touching page logic.
 */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-stone-950 text-white hover:bg-stone-800 focus-visible:ring-stone-900 disabled:hover:bg-stone-950',
  secondary:
    'border border-stone-300 bg-white text-stone-900 hover:border-stone-500 focus-visible:ring-stone-500 disabled:hover:border-stone-300',
  ghost: 'text-stone-700 hover:bg-stone-100 hover:text-stone-950 focus-visible:ring-stone-500',
  danger:
    'border border-red-200 bg-white text-red-700 hover:bg-red-50 focus-visible:ring-red-500 disabled:hover:bg-white',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading = false, className = '', children, disabled, ...rest }: ButtonProps) {
  const sizing = size === 'sm' ? 'px-3.5 py-1.5 text-xs' : size === 'lg' ? 'px-7 py-3 text-base' : 'px-5 py-2.5 text-sm';
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANTS[variant]} ${sizing} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 className={`animate-spin text-stone-500 ${className}`} aria-label="Loading" />;
}

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 transition focus:border-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/10 disabled:bg-stone-50 disabled:text-stone-500';

export function Input({ className = '', invalid = false, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={`${inputClass} ${invalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/10' : ''} ${className}`} {...rest} />;
}

export function Textarea({ className = '', invalid = false, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea aria-invalid={invalid || undefined} className={`${inputClass} min-h-24 resize-y ${invalid ? 'border-red-400' : ''} ${className}`} {...rest} />;
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select className={`${inputClass} appearance-none pr-9 ${className}`} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" aria-hidden />
    </span>
  );
}

export function Field({ label, error, hint, htmlFor, children, className = '' }: { label?: string; error?: string; hint?: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-500">
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-stone-500">{hint}</p>
      ) : null}
    </div>
  );
}

const BADGE_TONES: Record<StatusTone | 'brand', string> = {
  neutral: 'bg-stone-100 text-stone-700 ring-stone-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  brand: 'bg-stone-950 text-white ring-stone-950',
};

export function Badge({ tone = 'neutral', className = '', children }: { tone?: StatusTone | 'brand'; className?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE_TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Money({ cents, currency, className = '' }: { cents: number; currency?: string | null; className?: string }) {
  return <span className={className}>{formatMoney(cents, currency)}</span>;
}

export function QuantityStepper({ value, onChange, min = 1, max = 999, disabled = false, label = 'Quantity' }: { value: number; onChange: (next: number) => void; min?: number; max?: number; disabled?: boolean; label?: string }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-stone-300 bg-white" role="group" aria-label={label}>
      <button
        type="button"
        className="grid h-9 w-9 place-items-center rounded-l-lg text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label="Decrease quantity"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-8 text-center text-sm font-medium tabular-nums text-stone-900" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="grid h-9 w-9 place-items-center rounded-r-lg text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label="Increase quantity"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

export function LoadingBlock({ label = 'Loading…', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-2xl bg-stone-100" style={{ animationDelay: `${index * 120}ms` }} />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 sm:flex-row sm:items-center" role="alert">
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

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
      {icon ? <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-stone-100 text-stone-500">{icon}</div> : null}
      {/* h2 not h3: these panels render under a page h1 (checkout, orders,
      account) — h3 skipped a level; same classes, zero visual change. */}
      <h2 className="font-serif text-xl text-stone-950">{title}</h2>
      {description ? <p className="mt-2 max-w-md text-sm text-stone-600">{description}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="mb-2 text-xs font-medium uppercase tracking-[0.2em] text-stone-500">{eyebrow}</p> : null}
        <h1 className="font-serif text-3xl tracking-tight text-stone-950 sm:text-4xl">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function PageContainer({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-2 py-6 sm:py-8 ${className}`}>{children}</div>;
}
