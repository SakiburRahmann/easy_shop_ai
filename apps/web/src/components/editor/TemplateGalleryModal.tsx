'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Eye, X } from 'lucide-react';
import { AGENCY_TEMPLATES, type AgencyTemplate } from '@/lib/templates';
import { TemplatePreviewModal } from './TemplatePreviewModal';

export interface TemplateGalleryModalProps {
  isOpen: boolean;
  activeTemplateId: string;
  onApplyTemplate: (template: AgencyTemplate) => void;
  onClose: () => void;
}

export function TemplateGalleryModal({
  isOpen,
  activeTemplateId,
  onApplyTemplate,
  onClose,
}: TemplateGalleryModalProps) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [previewed, setPreviewed] = useState<AgencyTemplate | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(AGENCY_TEMPLATES.map((t) => t.categoryId)));
    return ['all', ...unique];
  }, []);

  const filtered = useMemo(() => {
    if (selectedCategory === 'all') return AGENCY_TEMPLATES;
    return AGENCY_TEMPLATES.filter((t) => t.categoryId === selectedCategory);
  }, [selectedCategory]);

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-gallery-modal-title"
        onClick={onClose}
      >
      <div
        className="relative w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#FAF9F6] border border-[#E5E4DF] rounded-xl shadow-2xl overflow-hidden text-[#141413]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-white border-b border-[#E5E4DF] flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5C5B57]">
              Storefront Blueprints · {AGENCY_TEMPLATES.length} Designs
            </p>
            <h2 id="template-gallery-modal-title" className="text-base font-semibold mt-0.5">
              Choose a Storefront Template
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template gallery"
            className="p-1.5 rounded-lg text-[#5C5B57] hover:text-[#141413] hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 bg-white border-b border-[#E5E4DF] flex items-center gap-1.5 overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#141413] text-white'
                  : 'text-[#5C5B57] hover:text-[#141413] hover:bg-stone-100'
              }`}
            >
              {cat === 'all' ? 'All Blueprints' : cat.replace(/-/g, ' ')}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((tpl) => {
              const isCurrent = tpl.id === activeTemplateId;
              return (
                <article
                  key={tpl.id}
                  className={`group flex flex-col justify-between bg-white border rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-xl ${
                    isCurrent ? 'border-[#141413] ring-1 ring-[#141413]' : 'border-[#E5E4DF] hover:border-[#141413]'
                  }`}
                >
                  <div>
                    <div className="relative aspect-[16/10] bg-stone-100 overflow-hidden">
                      <img
                        src={tpl.previewImageUrl}
                        alt={tpl.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      <div
                        className="absolute bottom-2.5 left-2.5 flex items-center gap-1 bg-white/95 px-2 py-1 rounded border border-[#E5E4DF]"
                        aria-hidden="true"
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/10"
                          style={{ backgroundColor: tpl.theme.palette.primary }}
                        />
                        <span
                          className="w-3 h-3 rounded-full border border-black/10"
                          style={{ backgroundColor: tpl.theme.palette.accent }}
                        />
                        <span
                          className="w-3 h-3 rounded-full border border-black/10"
                          style={{ backgroundColor: tpl.theme.palette.background }}
                        />
                      </div>
                      {isCurrent ? (
                        <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 bg-[#141413] text-white text-[10px] font-medium px-2 py-0.5 rounded">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      ) : null}
                    </div>
                    <div className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C5B57]">
                        <span className="uppercase tracking-wider font-mono">{tpl.badge}</span>
                        <span>{tpl.theme.typography.displayFont}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#141413]">{tpl.name}</h3>
                      <p className="text-xs text-[#5C5B57] line-clamp-2 leading-relaxed">
                        {tpl.description}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-1">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewed(tpl)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border border-[#E5E4DF] bg-white text-[#141413] hover:border-[#141413] transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyTemplate(tpl);
                          onClose();
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-[#141413] text-white hover:bg-[#2C2C2A] transition-colors cursor-pointer"
                      >
                        <span>{isCurrent ? 'Reset to Blueprint' : 'Use Blueprint'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
      </div>

      {previewed ? (
        <TemplatePreviewModal
          template={previewed}
          applyLabel="Use Blueprint"
          onApply={onApplyTemplate}
          onClose={() => setPreviewed(null)}
        />
      ) : null}
    </>
  );
}
