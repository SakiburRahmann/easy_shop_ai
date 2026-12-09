'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Eye, X } from 'lucide-react';
import type { ProductDTO } from '@easyshop/shared';
import type { CollectionDTO, StoreReviewDTO } from '@/lib/studio-api';
import { AGENCY_TEMPLATES, type AgencyTemplate } from '@/lib/templates';
import { countTemplateSections } from '@/lib/template-preview';
import { TemplatePreview } from './TemplatePreview';

export interface TemplateGalleryModalProps {
  isOpen: boolean;
  activeTemplateId: string;
  onApplyTemplate: (template: AgencyTemplate) => void;
  onClose: () => void;
  /** Seller branding for live previews — preview shows their name, not the template's. */
  storeName: string;
  tagline?: string;
  products?: ProductDTO[];
  collections?: CollectionDTO[];
  reviews?: StoreReviewDTO[];
}

/**
 * Honest style tile: drawn from the template's real palette, typography stack,
 * and hero layout instead of a raw category stock photo — the tile answers
 * "what does this design look like", the photo inside it answers "what imagery
 * does it ship with".
 */
function TemplateStyleTile({ template }: { template: AgencyTemplate }) {
  const { palette, typography } = template.theme;
  const serifStack = `"${typography.displayFont}", Georgia, serif`;
  const isOverlay = template.heroVariant === 'overlay';
  const isMinimal = template.heroVariant === 'minimal';

  return (
    <div
      className="flex aspect-[16/10] w-full flex-col overflow-hidden"
      style={{ backgroundColor: palette.background }}
      aria-hidden="true"
    >
      {/* Storefront header */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2"
        style={{ backgroundColor: palette.surface, borderColor: `${palette.muted}33` }}
      >
        <span
          className="truncate text-[10px] font-semibold"
          style={{ color: palette.text, fontFamily: serifStack }}
        >
          {template.name}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-[3px] w-4 rounded-full"
              style={{ backgroundColor: `${palette.muted}66` }}
            />
          ))}
          <span
            className="ml-1 h-3.5 w-3.5 rounded-full"
            style={{ backgroundColor: palette.accent }}
          />
        </span>
      </div>

      {/* Hero band */}
      <div
        className={`relative flex min-h-0 flex-1 items-center ${
          isOverlay ? 'justify-center' : template.heroVariant === 'centered' ? 'justify-center' : 'px-3 py-2'
        }`}
      >
        {!isMinimal ? (
          <div
            className="absolute inset-y-0 right-0 w-[45%] overflow-hidden"
            style={{ backgroundColor: `${palette.secondary}1A` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={template.previewImageUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={`h-full w-full object-cover ${isOverlay ? 'opacity-45' : 'opacity-90'}`}
            />
          </div>
        ) : null}

        <div
          className={`relative z-10 flex flex-col gap-1.5 ${
            isOverlay || template.heroVariant === 'centered'
              ? 'items-center px-6 text-center'
              : 'max-w-[58%] pr-2'
          }`}
        >
          <span
            className="text-[8px] font-semibold uppercase tracking-[0.18em]"
            style={{ color: palette.accent }}
          >
            {template.heroBadge}
          </span>
          <span
            className="line-clamp-2 text-[13px] font-semibold leading-tight"
            style={{ color: palette.text, fontFamily: serifStack }}
          >
            {template.heroHeadline}
          </span>
          <span
            className="line-clamp-1 text-[8px]"
            style={{ color: palette.muted }}
          >
            {template.heroSubheadline}
          </span>
          <span className="mt-1 flex items-center gap-1.5">
            <span
              className="rounded px-2 py-1 text-[8px] font-semibold"
              style={{ backgroundColor: palette.primary, color: palette.surface }}
            >
              Shop Collection
            </span>
            <span
              className="rounded border px-2 py-1 text-[8px] font-semibold"
              style={{ borderColor: `${palette.muted}55`, color: palette.text }}
            >
              Our Story
            </span>
          </span>
        </div>
      </div>

      {/* Product rail */}
      <div className="flex shrink-0 gap-1.5 border-t px-3 py-2" style={{ borderColor: `${palette.muted}22` }}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-5 flex-1 rounded-sm"
            style={{
              backgroundColor: i === 0 ? `${palette.accent}26` : `${palette.secondary}1F`,
              borderRadius: template.theme.radius === 'none' ? 0 : 4,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function TemplateGalleryModal({
  isOpen,
  activeTemplateId,
  onApplyTemplate,
  onClose,
  storeName,
  tagline,
  products,
  collections,
  reviews,
}: TemplateGalleryModalProps) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [previewTemplate, setPreviewTemplate] = useState<AgencyTemplate | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(AGENCY_TEMPLATES.map((t) => t.categoryId)));
    return ['all', ...unique];
  }, []);

  const filtered = useMemo(() => {
    if (selectedCategory === 'all') return AGENCY_TEMPLATES;
    return AGENCY_TEMPLATES.filter((t) => t.categoryId === selectedCategory);
  }, [selectedCategory]);

  const handleApply = (tpl: AgencyTemplate) => {
    setPreviewTemplate(null);
    onApplyTemplate(tpl);
    onClose();
  };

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
          className="relative w-full max-w-6xl max-h-[90vh] flex flex-col bg-[#FAF9F6] border border-[#E5E4DF] rounded-xl shadow-2xl overflow-hidden text-[#141413]"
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
              <p className="mt-1 text-xs text-[#5C5B57]">
                Every blueprint renders with your store name and catalog before you commit — preview
                it live, then apply.
              </p>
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
                const sectionCount = countTemplateSections(tpl);
                return (
                  <article
                    key={tpl.id}
                    className={`flex flex-col justify-between bg-white border rounded-xl overflow-hidden transition-all ${
                      isCurrent ? 'border-[#141413] ring-1 ring-[#141413]' : 'border-[#E5E4DF] hover:border-[#141413]'
                    }`}
                  >
                    <div>
                      <div className="relative border-b border-[#E5E4DF]">
                        <button
                          type="button"
                          onClick={() => setPreviewTemplate(tpl)}
                          aria-label={`Preview ${tpl.name} template`}
                          className="block w-full cursor-pointer text-left"
                        >
                          <TemplateStyleTile template={tpl} />
                        </button>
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
                        <p className="text-[11px] text-[#5C5B57]">
                          {sectionCount} homepage sections · {tpl.theme.typography.displayFont} +{' '}
                          {tpl.theme.typography.bodyFont}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-1 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewTemplate(tpl)}
                        className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border border-[#E5E4DF] text-[#141413] hover:border-[#141413] transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Live Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApply(tpl)}
                        className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium bg-[#141413] text-white hover:bg-[#2C2C2A] transition-colors cursor-pointer"
                      >
                        <span>{isCurrent ? 'Reset to Blueprint' : 'Use Blueprint'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {previewTemplate ? (
        <TemplatePreview
          template={previewTemplate}
          storeName={storeName}
          tagline={tagline}
          products={products}
          collections={collections}
          reviews={reviews}
          isActive={previewTemplate.id === activeTemplateId}
          onApply={handleApply}
          onClose={() => setPreviewTemplate(null)}
        />
      ) : null}
    </>
  );
}
