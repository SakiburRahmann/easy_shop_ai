'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Eye } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';
import {
  LiveCardPreviewChip,
  LiveTemplateCardSlot,
  useLiveTemplateCards,
} from '@/components/templates/useLiveTemplateCards';
import { filterThemesByCategory, formatThemeCategoryLabel } from './themes-helpers';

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
              className={`press cursor-pointer rounded-full border px-4 py-2 text-[13px] font-medium whitespace-nowrap ${
                active
                  ? 'border-ink bg-ink text-paper'
                  : 'border-line bg-paper text-ink hover:border-ink'
              }`}
            >
              {formatThemeCategoryLabel(cat)}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted tabular-nums">
        <span>
          Showing {filtered.length} of {templates.length} designs
          {activeCategory !== 'all' ? ` in ${formatThemeCategoryLabel(activeCategory)}` : ''}
        </span>
        {activeCategory !== 'all' && (
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className="cursor-pointer font-semibold text-ember hover:underline"
          >
            Clear filter
          </button>
        )}
      </div>

      <div key={activeCategory} className="tab-fade mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="card-lift group flex flex-col overflow-hidden rounded-[26px] border border-line bg-paper p-2"
            aria-label={`${item.name} theme`}
          >
            <div className="relative overflow-hidden rounded-[20px] border border-line/70">
              <div className="aspect-[16/10] overflow-hidden bg-mist">
                <LiveTemplateCardSlot
                  templateId={item.id}
                  Card={cardsReady ? CardComponent : null}
                  className="h-auto w-full"
                >
                  <img
                    src={item.previewImageUrl}
                    alt={`${item.name} storefront theme`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </LiveTemplateCardSlot>
              </div>
              <LiveCardPreviewChip
                onClick={() => handlePreview(item.id)}
                busy={loadingId === item.id}
              />
            </div>
            <div className="flex flex-1 flex-col px-2.5 pt-3.5 pb-3">
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span>{formatThemeCategoryLabel(item.categoryId)}</span>
                <span>{item.displayFont}</span>
              </div>
              <h2 className="mt-1.5 font-display text-[22px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                {item.name}
              </h2>
              <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{item.description}</p>
              <div className="mt-4 flex items-center gap-1.5 pt-1">
                <span
                  className="h-5 w-5 rounded-full border border-black/10"
                  title={`Primary palette color: ${item.palette.primary}`}
                  style={{ backgroundColor: item.palette.primary }}
                />
                <span
                  className="h-5 w-5 rounded-full border border-black/10"
                  title={`Accent palette color: ${item.palette.accent}`}
                  style={{ backgroundColor: item.palette.accent }}
                />
                <span
                  className="h-5 w-5 rounded-full border border-black/10"
                  title={`Background palette color: ${item.palette.background}`}
                  style={{ backgroundColor: item.palette.background }}
                />
                <button
                  type="button"
                  onClick={() => handlePreview(item.id)}
                  className="btn-motion ml-auto inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper hover:bg-ember"
                  aria-haspopup="dialog"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                  <span>Live preview</span>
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
