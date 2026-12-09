'use client';

import React, { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';

/**
 * Shared post-paint lazy loader for live template cards (maintainer).
 *
 * Bundle discipline (maintainer's #267 note): routes pass SLIM server-rendered
 * metadata; the full presets module + maintainer's TemplatePreviewCard (#260) load
 * as ONE async chunk AFTER first paint, so a route can render live cards
 * without pulling the presets module into its First Load JS. Used by the
 * public /themes gallery and the /sell seller-acquisition showcase.
 */

export interface LiveTemplateCardsState {
  /** True once the async chunk with the live card component has arrived. */
  ready: boolean;
  /** maintainer's live card component; null until the chunk loads (or on failure). */
  Card: React.ComponentType<{ template: AgencyTemplate; className?: string }> | null;
}

export function useLiveTemplateCards(): LiveTemplateCardsState {
  const [state, setState] = useState<LiveTemplateCardsState>({ ready: false, Card: null });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      import('@/lib/templates'),
      import('@/components/templates/TemplatePreview'),
    ])
      .then(([{ getTemplateById }, { TemplatePreviewCard }]) => {
        if (cancelled) return;
        // Warm the template resolver once so card lookups stay sync afterwards.
        void getTemplateById('');
        setState({ ready: true, Card: TemplatePreviewCard });
      })
      .catch(() => setState({ ready: false, Card: null }));
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

/** Aspect-ratio placeholder shown until the live card has hydrated. */
export function LiveCardPlaceholder({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse bg-zinc-100 ${className}`}
      aria-hidden
    />
  );
}

/** Preview chip overlay (matches the wizard/gallery affordance). */
export function LiveCardPreviewChip({
  onClick,
  label = 'Preview',
  busy = false,
}: {
  onClick: () => void;
  label?: string;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-stone-900 shadow-sm backdrop-blur transition hover:bg-white cursor-pointer"
    >
      <Eye className="h-3.5 w-3.5" aria-hidden />
      <span>{busy ? 'Loading preview…' : label}</span>
    </button>
  );
}

/**
 * Resolves a full AgencyTemplate by id from the lazy chunk and renders the
 * live card; shows the placeholder until both the chunk and the template
 * lookup have landed. Falls back cleanly (caller keeps its slim shell).
 */
export function LiveTemplateCardSlot({
  templateId,
  Card,
  className,
  children,
}: {
  templateId: string;
  Card: React.ComponentType<{ template: AgencyTemplate; className?: string }> | null;
  className?: string;
  children?: React.ReactNode;
}) {
  const [template, setTemplate] = useState<AgencyTemplate | null>(null);

  useEffect(() => {
    let cancelled = false;
    import('@/lib/templates').then(({ getTemplateById }) => {
      if (!cancelled) setTemplate(getTemplateById(templateId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  if (!Card || !template) return <>{children}</>;
  return <Card template={template} className={className} />;
}
