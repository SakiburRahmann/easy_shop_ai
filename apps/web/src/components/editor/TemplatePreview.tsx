'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import type { CollectionDTO, StoreReviewDTO } from '@/lib/studio-api';
import { StorefrontRenderer } from '@/components/storefront/StorefrontRenderer';
import type { AgencyTemplate } from '@/lib/templates';
import {
  TEMPLATE_PREVIEW_VIEWPORTS,
  buildTemplatePreviewPayload,
  getTemplatePreviewViewport,
  type TemplatePreviewViewport,
} from '@/lib/template-preview';

export interface TemplatePreviewProps {
  template: AgencyTemplate;
  /** Seller-entered store name so the preview shows their branding, not the template's. */
  storeName?: string;
  tagline?: string;
  products?: ProductDTO[];
  collections?: CollectionDTO[];
  reviews?: StoreReviewDTO[];
  /** When true the Apply CTA is replaced by an active badge. */
  isActive?: boolean;
  /** Label for the active badge (gallery: "Current theme", wizard: "Selected theme"). */
  activeLabel?: string;
  onApply: (template: AgencyTemplate) => void;
  onClose: () => void;
}

const VIEWPORT_ICON: Record<TemplatePreviewViewport['id'], React.ComponentType<{ className?: string }>> = {
  desktop: Monitor,
  tablet: Tablet,
  mobile: Smartphone,
};

const CANVAS_WIDTH_CLASS: Record<TemplatePreviewViewport['id'], string> = {
  desktop: 'w-full',
  tablet: 'w-[780px] max-w-full',
  mobile: 'w-[390px] max-w-full',
};

/**
 * Full-screen live theme preview — renders the candidate template through the
 * same StorefrontRenderer shoppers get, with the seller's own branding and
 * catalog (demo catalog when the store is still empty). All interactions stay
 * local (demoMode): nothing inside a preview can mutate store data.
 */
export function TemplatePreview({
  template,
  storeName,
  tagline,
  products,
  collections,
  reviews,
  isActive = false,
  activeLabel = 'Current theme',
  onApply,
  onClose,
}: TemplatePreviewProps) {
  const [viewportId, setViewportId] = useState<TemplatePreviewViewport['id']>('desktop');
  const closeRef = useRef<HTMLButtonElement>(null);

  const payload = useMemo(
    () => buildTemplatePreviewPayload(template, { storeName, tagline, products, collections, reviews }),
    [template, storeName, tagline, products, collections, reviews]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const viewport = getTemplatePreviewViewport(viewportId);

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-[#141413]/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-preview-title"
    >
      {/* Top bar */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#1C1B19] px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Back to template gallery"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-medium text-white/90 hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Gallery</span>
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white" id="template-preview-title">
              {template.name}
              <span className="ml-2 text-[11px] font-medium uppercase tracking-[0.12em] text-white/50">
                {template.badge}
              </span>
            </p>
            <p className="hidden truncate text-[11px] text-white/50 sm:block">{template.description}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Device toggle */}
          <div
            className="flex items-center gap-0.5 rounded-lg border border-white/15 bg-white/5 p-0.5"
            role="group"
            aria-label="Preview device width"
          >
            {TEMPLATE_PREVIEW_VIEWPORTS.map((vp) => {
              const Icon = VIEWPORT_ICON[vp.id];
              const selected = vp.id === viewportId;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setViewportId(vp.id)}
                  aria-pressed={selected}
                  aria-label={`${vp.label} preview`}
                  title={vp.label}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    selected ? 'bg-white text-[#141413]' : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{vp.label}</span>
                </button>
              );
            })}
          </div>

          {/* Palette identity */}
          <div className="hidden items-center gap-1 lg:flex" aria-hidden="true">
            {[template.theme.palette.primary, template.theme.palette.accent, template.theme.palette.background].map(
              (c, i) => (
                <span
                  key={i}
                  className="h-4 w-4 rounded border border-white/20"
                  style={{ backgroundColor: c }}
                />
              )
            )}
          </div>

          {isActive ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              {activeLabel}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onApply(template)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-[#141413] hover:bg-white/90 cursor-pointer"
            >
              Use this template
            </button>
          )}
        </div>
      </div>

      {/* Live canvas */}
      <div className="flex-1 overflow-y-auto bg-[#141413] p-3 sm:p-5">
        <div className="mx-auto">
          <div
            className={`mx-auto overflow-hidden rounded-xl border border-white/10 bg-white shadow-2xl transition-all duration-200 ${CANVAS_WIDTH_CLASS[viewportId]}`}
          >
            <StorefrontRenderer
              store={payload.store}
              ast={payload.ast}
              products={payload.products}
              collections={payload.collections}
              reviews={payload.reviews}
              activePageSlug="home"
              onChangePage={() => {}}
              demoMode
              interactiveEditorMode={false}
              isMobilePreview={viewport.id === 'mobile'}
            />
          </div>
          <p className="mx-auto mt-3 max-w-[720px] text-center text-[11px] text-white/40">
            {viewport.label} preview rendered at {viewport.width}px with the template&apos;s real palette,
            typography, and sections. Demo catalog shown when the store has no products yet — applying
            keeps your current content.
          </p>
        </div>
      </div>

      {/* Close affordance for pointer users on the canvas edge */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close preview"
        className="absolute right-3 top-16 rounded-full p-1.5 text-white/60 hover:text-white cursor-pointer"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
