'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Monitor, Smartphone, X } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';
import type { StorefrontPayload } from '@/lib/studio-api';

// The storefront renderer is a heavy 2k-line tree; keep it out of the
// wizard/gallery bundle and load it only when a preview actually opens.
const StorefrontRenderer = dynamic(
  () => import('@/components/storefront/StorefrontRenderer').then((m) => m.StorefrontRenderer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-stone-100">
        <div className="flex items-center gap-2 text-xs font-medium text-stone-500">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-stone-300 border-t-stone-600" />
          Rendering live preview…
        </div>
      </div>
    ),
  },
);

export interface TemplatePreviewModalProps {
  template: AgencyTemplate | null;
  /** Store name shown in the preview (e.g. the name being typed in the wizard). */
  storeName?: string;
  /** CTA label in the top bar; defaults to "Use this template". */
  applyLabel?: string;
  onApply?: (template: AgencyTemplate) => void;
  onClose: () => void;
}

type Viewport = 'desktop' | 'mobile';

/**
 * Full-screen LIVE preview of a storefront blueprint: renders the template's
 * real AST through StorefrontRenderer (palette, typography, header/hero
 * variants, section motion) instead of the static preview photo — the
 * Shopify theme-store pattern ("try before you apply"). Demo-catalog data
 * fills product cards; the seller's real catalog replaces it after apply.
 */
export function TemplatePreviewModal({
  template,
  storeName,
  applyLabel = 'Use this template',
  onApply,
  onClose,
}: TemplatePreviewModalProps) {
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [payload, setPayload] = useState<StorefrontPayload | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Bundle discipline: the payload builder pulls the full presets catalog +
  // demo data, so it loads on first preview click instead of living in every
  // host route (wizard / gallery / /sell) bundle.
  useEffect(() => {
    if (!template) {
      setPayload(null);
      return;
    }
    let cancelled = false;
    void import('@/lib/template-preview').then(({ buildTemplatePreviewPayload: build }) => {
      if (!cancelled) setPayload(build(template, { storeName }));
    });
    return () => {
      cancelled = true;
    };
  }, [template, storeName]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  useEffect(() => {
    if (!template) return;
    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // A11y: move focus into the dialog and keep it there while open (Tab wraps
    // within the dialog), then restore it to the trigger on close — the modal
    // hosts (wizard/gallery/sell showcase) are inert backdrop underneath.
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const focusables = dialog
      ? Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        )
      : [];
    focusables[focusables.length - 1]?.focus(); // close (X) button is the last control
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
    // payload is included: focus must move in only after the dialog actually renders
  }, [template, payload, handleKeyDown]);

  // Tab wrap: keyboard focus must not reach the page behind the overlay.
  const trapTab = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusables.length === 0) return;
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }, []);

  if (!template || !payload) return null;

  const ast = payload.website?.ast ?? null;
  if (!ast) return null;

  return (
    <div
      ref={dialogRef}
      onKeyDown={trapTab}
      className="page-fade fixed inset-0 z-[60] flex flex-col bg-stone-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-preview-title"
    >
      {/* Top bar: identity + viewport toggle + actions */}
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-800 bg-stone-900 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Live preview
            </span>
            <h2 id="template-preview-title" className="truncate text-sm font-semibold text-stone-100">
              {template.name}
            </h2>
            <span className="hidden shrink-0 text-[11px] font-medium text-stone-400 sm:inline">
              {template.badge}
            </span>
          </div>
          <p className="mt-0.5 hidden text-[11px] text-stone-400 md:block">
            {template.theme.typography.displayFont} · {template.theme.typography.bodyFont} · demo catalog
            data — your products replace these after apply
          </p>
        </div>

        <div
          className="flex shrink-0 items-center rounded-lg border border-stone-700 bg-stone-800 p-0.5"
          role="group"
          aria-label="Preview viewport"
        >
          {(
            [
              { id: 'desktop', icon: Monitor, label: 'Desktop' },
              { id: 'mobile', icon: Smartphone, label: 'Mobile' },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewport(id)}
              aria-pressed={viewport === id}
              aria-label={`${label} preview`}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                viewport === id ? 'bg-stone-100 text-stone-900' : 'text-stone-300 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        {onApply ? (
          <button
            type="button"
            onClick={() => {
              onApply(template);
              onClose();
            }}
            className="shrink-0 rounded-lg bg-stone-100 px-4 py-2 text-xs font-semibold text-stone-900 transition-colors hover:bg-white cursor-pointer"
          >
            {applyLabel}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="shrink-0 rounded-lg p-2 text-stone-300 transition-colors hover:bg-stone-800 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Stage: scrollable storefront, device-framed on mobile viewport */}
      <div className="flex-1 overflow-y-auto bg-stone-950 p-3 sm:p-6">
        <div
          className={`mx-auto overflow-hidden rounded-xl border border-stone-800 bg-white shadow-2xl transition-[max-width] duration-300 ${
            viewport === 'mobile' ? 'max-w-[390px]' : 'max-w-[1280px]'
          }`}
        >
          <StorefrontRenderer
            store={payload.store}
            ast={ast}
            products={payload.products}
            collections={payload.collections}
            reviews={payload.reviews}
            activePageSlug="home"
            onChangePage={() => undefined}
            onAddToCart={async () => undefined}
            cartCount={0}
            demoMode
            isMobilePreview={viewport === 'mobile'}
          />
        </div>
      </div>
    </div>
  );
}
