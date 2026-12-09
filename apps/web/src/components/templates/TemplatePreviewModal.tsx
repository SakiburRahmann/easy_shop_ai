'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Monitor, Smartphone, X } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';
import { instantiateTemplateAst } from '@/lib/templates';
import { TemplatePreviewFrame, TemplatePreviewSurface, usePreviewFonts } from './TemplatePreview';
import { PREVIEW_DESKTOP_WIDTH, PREVIEW_MOBILE_WIDTH } from './template-preview-helpers';

export interface TemplatePreviewModalProps {
  template: AgencyTemplate | null;
  activeTemplateId?: string;
  actionLabel?: string;
  onUseTemplate?: (template: AgencyTemplate) => void;
  onClose: () => void;
}

/**
 * Full-screen live preview of a template — desktop or mobile-width render,
 * with the theme facts (palette, typography, motion) alongside so sellers can
 * actually SEE the design before choosing it (owner directive).
 */
export function TemplatePreviewModal({
  template,
  activeTemplateId,
  actionLabel = 'Use This Template',
  onUseTemplate,
  onClose,
}: TemplatePreviewModalProps) {
  const [view, setView] = useState<'desktop' | 'mobile'>('desktop');
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!template) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [template, onClose]);

  const ast = useMemo(
    () => (template ? instantiateTemplateAst(template, { storeName: template.name }) : null),
    [template]
  );
  usePreviewFonts(template?.id ?? '', ast?.theme.typography.displayFont, ast?.theme.typography.bodyFont);

  if (!template || !ast) return null;

  const palette = ast.theme.palette;
  const isCurrent = template.id === activeTemplateId;
  const imagery = [template.previewImageUrl, template.storyImageUrl].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-preview-title"
      onClick={onClose}
    >
      <div
        className="flex h-full max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] text-[#141413] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E4DF] bg-white px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
              Live Template Preview
            </p>
            <h2 id="template-preview-title" className="truncate text-base font-semibold">
              {template.name}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-[#E5E4DF] p-0.5" role="tablist" aria-label="Preview viewport">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'desktop'}
                onClick={() => setView('desktop')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  view === 'desktop' ? 'bg-[#141413] text-white' : 'text-[#5C5B57] hover:text-[#141413]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Desktop</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'mobile'}
                onClick={() => setView('mobile')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  view === 'mobile' ? 'bg-[#141413] text-white' : 'text-[#5C5B57] hover:text-[#141413]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mobile</span>
              </button>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close template preview"
              className="rounded-lg p-1.5 text-[#5C5B57] hover:bg-stone-100 hover:text-[#141413] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Preview stage */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#EDEBE6] p-3 sm:p-5">
            {view === 'desktop' ? (
              <TemplatePreviewFrame
                designWidth={PREVIEW_DESKTOP_WIDTH}
                className="mx-auto w-full overflow-visible rounded-lg shadow-sm ring-1 ring-black/10"
              >
                <TemplatePreviewSurface ast={ast} imagery={imagery} />
              </TemplatePreviewFrame>
            ) : (
              <div className="mx-auto w-full max-w-[300px] rounded-[2rem] border-[6px] border-[#141413] bg-[#141413] shadow-xl">
                <div className="overflow-hidden rounded-[1.6rem] bg-white">
                  <TemplatePreviewFrame designWidth={PREVIEW_MOBILE_WIDTH} className="w-full overflow-visible">
                    <TemplatePreviewSurface ast={ast} imagery={imagery} mobile />
                  </TemplatePreviewFrame>
                </div>
              </div>
            )}
          </div>

          {/* Theme facts sidebar */}
          <aside className="shrink-0 border-t border-[#E5E4DF] bg-white lg:w-72 lg:border-l lg:border-t-0">
            <div className="space-y-5 p-5">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
                  {template.badge}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#5C5B57]">{template.description}</p>
              </div>

              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">Palette</p>
                <div className="mt-2 flex gap-2">
                  {(
                    [
                      ['Primary', palette.primary],
                      ['Accent', palette.accent],
                      ['Background', palette.background],
                      ['Surface', palette.surface],
                    ] as Array<[string, string]>
                  ).map(([label, hex]) => (
                    <div key={label} className="flex flex-col items-center gap-1" title={`${label} ${hex}`}>
                      <span
                        className="h-8 w-8 rounded-full border border-black/10"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="text-[9px] text-[#5C5B57]">{label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">Typography</p>
                <p className="mt-1 text-sm">
                  <span className="font-semibold">{ast.theme.typography.displayFont}</span> display ·{' '}
                  {ast.theme.typography.bodyFont} body
                </p>
              </div>

              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">Design</p>
                <p className="mt-1 text-sm capitalize">
                  {ast.theme.animationPreset} motion · {ast.theme.spacing} spacing · {ast.theme.radius === 'none' ? 'sharp corners' : `${ast.theme.radius} corners`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  onUseTemplate?.(template);
                  onClose();
                }}
                disabled={isCurrent}
                className={`w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-medium cursor-pointer transition-colors ${
                  isCurrent
                    ? 'border border-[#E5E4DF] bg-stone-100 text-[#5C5B57]'
                    : 'bg-[#141413] text-white hover:bg-[#2C2C2A]'
                }`}
              >
                {isCurrent ? (
                  <>
                    <Check className="h-4 w-4" /> Current Template
                  </>
                ) : (
                  actionLabel
                )}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
