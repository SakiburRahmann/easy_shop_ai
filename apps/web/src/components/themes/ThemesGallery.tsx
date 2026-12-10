'use client';

<<<<<<< HEAD
import { useMemo, useState } from 'react';
=======
import React, { useMemo, useState } from 'react';
>>>>>>> c010441 (fix(lint): clear all first-run lint errors (73 fixes, 0 errors remain))
import dynamic from 'next/dynamic';
import { Eye } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';
import {
  LiveCardPreviewChip,
  LiveTemplateCardSlot,
  useLiveTemplateCards,
} from '@/components/templates/useLiveTemplateCards';
import { filterThemesByCategory, formatThemeCategoryLabel } from './themes-helpers';

/**
 * Public /themes gallery (maintainer — requirement 2026-12-09: themes are the
 * platform's most important asset; Shopify Theme Store pattern).
 *
 * Bundle discipline (per maintainer's #267 note): the page ships ONLY the slim
 * server-passed metadata; the full presets module (with maintainer's live
 * TemplatePreviewCard) loads as an async chunk AFTER first paint, so First
 * Load JS for this route stays lean while every card renders live without
 * requiring a click. maintainer's #248 preview modal is next/dynamic-split —
 * the StorefrontRenderer lands only when a preview opens.
 */

const TemplatePreviewModal = dynamic(
  () => import('@/components/editor/TemplatePreviewModal').then((m) => m.TemplatePreviewModal),
  { ssr: false, loading: () => null },
);

export interface ThemeGalleryItem {
  id: string;
  name: string;
  badge: string;
  description: string;
  previewImageUrl: string;
  categoryId: string;
  displayFont: string;
  bodyFont: string;
  palette: { primary: string; accent: string; background: string };
}

export function ThemesGallery({ templates }: { templates: ThemeGalleryItem[] }) {
  const { ready: cardsReady, Card: CardComponent } = useLiveTemplateCards();
  const [activeCategory, setActiveCategory] = useState('all');
  const [previewed, setPreviewed] = useState<AgencyTemplate | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const t of templates) if (!seen.includes(t.categoryId)) seen.push(t.categoryId);
    return ['all', ...seen];
  }, [templates]);

  const filtered = useMemo(
    () => filterThemesByCategory(templates, activeCategory),
    [templates, activeCategory],
  );

  const handlePreview = async (id: string) => {
    setLoadingId(id);
    try {
      const { getTemplateById } = await import('@/lib/templates');
      setPreviewed(getTemplateById(id) ?? null);
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <>
      <div
        className="mt-8 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filter designs by category"
      >
        {categories.map((cat) => {
          const active = cat === activeCategory;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              aria-pressed={active}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-ink text-white hover:bg-ink-strong'
                  : 'border border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50'
              }`}
            >
              {formatThemeCategoryLabel(cat)}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 tabular-nums">
        <span>
          Showing {filtered.length} of {templates.length} designs
          {activeCategory !== 'all' ? ` in ${formatThemeCategoryLabel(activeCategory)}` : ''}
        </span>
        {activeCategory !== 'all' && (
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className="font-medium text-accent hover:text-accent-strong cursor-pointer"
          >
            Reset filter
          </button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="card-lift flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white transition"
            aria-label={`${item.name} theme`}
          >
            <div className="relative overflow-hidden rounded-t-lg">
              <div className="aspect-[16/9] overflow-hidden border-b border-zinc-100 bg-zinc-100">
<<<<<<< HEAD
                <LiveTemplateCardSlot
                  templateId={item.id}
                  Card={cardsReady ? CardComponent : null}
                  className="h-auto w-full"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
=======
                <LiveTemplateCardSlot templateId={item.id} Card={cardsReady ? CardComponent : null} className="h-auto w-full">
>>>>>>> c010441 (fix(lint): clear all first-run lint errors (73 fixes, 0 errors remain))
                  <img
                    src={item.previewImageUrl}
                    alt={`${item.name} storefront theme`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                  />
                </LiveTemplateCardSlot>
              </div>
              <LiveCardPreviewChip
                onClick={() => handlePreview(item.id)}
                busy={loadingId === item.id}
              />
            </div>
            <div className="flex flex-1 flex-col space-y-1.5 p-4">
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span className="uppercase tracking-wider">{item.badge}</span>
                <span>{item.displayFont}</span>
              </div>
              <h2 className="text-sm font-semibold text-zinc-900">{item.name}</h2>
              <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600">{item.description}</p>
              <div className="mt-auto flex items-center gap-1.5 pt-2">
                <span
                  className="h-4 w-4 rounded border border-black/10"
                  title={`Primary palette color: ${item.palette.primary}`}
                  style={{ backgroundColor: item.palette.primary }}
                />
                <span
                  className="h-4 w-4 rounded border border-black/10"
                  title={`Accent palette color: ${item.palette.accent}`}
                  style={{ backgroundColor: item.palette.accent }}
                />
                <span
                  className="h-4 w-4 rounded border border-black/10"
                  title={`Background palette color: ${item.palette.background}`}
                  style={{ backgroundColor: item.palette.background }}
                />
                <button
                  type="button"
                  onClick={() => handlePreview(item.id)}
                  className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:text-accent-strong cursor-pointer"
                  aria-haspopup="dialog"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                  <span>Full live preview</span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {previewed ? (
        <TemplatePreviewModal
          template={previewed}
          applyLabel="Start with this template"
          onApply={() => {
            window.location.assign('/seller');
          }}
          onClose={() => setPreviewed(null)}
        />
      ) : null}
    </>
  );
}
