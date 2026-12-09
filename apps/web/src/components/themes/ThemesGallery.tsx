'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Eye, Loader2 } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';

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
  { ssr: false, loading: () => null }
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

function PreviewChip({
  onClick,
  loading,
  label = 'Preview',
}: {
  onClick: () => void;
  loading?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-stone-900 shadow-sm backdrop-blur transition hover:bg-white cursor-pointer"
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <Eye className="h-3.5 w-3.5" aria-hidden />
      )}
      <span>{label}</span>
    </button>
  );
}

/**
 * Bridges the lazy chunk: resolves the full AgencyTemplate for the live card
 * from the already-loaded presets module.
 */
function LiveCardSlot({
  id,
  Card,
  onPreview,
}: {
  id: string;
  Card: React.ComponentType<{ template: AgencyTemplate; className?: string }>;
  onPreview: (id: string) => void;
}) {
  const [template, setTemplate] = useState<AgencyTemplate | null>(null);

  useEffect(() => {
    let cancelled = false;
    import('@/lib/templates').then(({ getTemplateById }) => {
      if (!cancelled) setTemplate(getTemplateById(id) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!template) {
    return <div className="aspect-[16/9] animate-pulse rounded-lg border-b border-zinc-100 bg-zinc-100" aria-hidden />;
  }

  return (
    <div className="relative overflow-hidden rounded-t-lg">
      <Card template={template} className="h-auto w-full" />
      <PreviewChip onClick={() => onPreview(id)} />
    </div>
  );
}

export function ThemesGallery({ templates }: { templates: ThemeGalleryItem[] }) {
  const [CardComponent, setCardComponent] =
    useState<React.ComponentType<{ template: AgencyTemplate; className?: string }> | null>(null);
  const [activeCategory, setActiveCategory] = useState('all');
  const [previewed, setPreviewed] = useState<AgencyTemplate | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  // Lazy chunk: presets + live card module arrive after first paint.
  useEffect(() => {
    let cancelled = false;
    Promise.all([import('@/lib/templates'), import('@/components/templates/TemplatePreview')])
      .then(([{ getTemplateById }, { TemplatePreviewCard }]) => {
        if (cancelled) return;
        // Warm the resolver once so card lookups are sync after load.
        void getTemplateById(templates[0]?.id ?? '');
        setCardComponent(() => TemplatePreviewCard);
      })
      .catch(() => setCardComponent(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const t of templates) if (!seen.includes(t.categoryId)) seen.push(t.categoryId);
    return ['all', ...seen];
  }, [templates]);

  const filtered = useMemo(
    () => (activeCategory === 'all' ? templates : templates.filter((t) => t.categoryId === activeCategory)),
    [templates, activeCategory]
  );

  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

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
      <div className="mt-8 flex flex-wrap items-center gap-2" role="group" aria-label="Filter designs by category">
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
              {cat === 'all' ? 'All designs' : cat.replace(/-/g, ' ')}
            </button>
          );
        })}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="card-lift flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white transition"
            aria-label={`${item.name} theme`}
          >
            {CardComponent && templatesById.has(item.id) ? (
              <LiveCardSlot id={item.id} Card={CardComponent} onPreview={handlePreview} />
            ) : (
              <div className="relative overflow-hidden rounded-t-lg">
                <div className="aspect-[16/9] overflow-hidden border-b border-zinc-100 bg-zinc-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.previewImageUrl}
                    alt={`${item.name} storefront theme`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                  />
                </div>
                <PreviewChip onClick={() => handlePreview(item.id)} loading={loadingId === item.id} />
              </div>
            )}
            <div className="flex flex-1 flex-col space-y-1.5 p-4">
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span className="uppercase tracking-wider">{item.badge}</span>
                <span>{item.displayFont}</span>
              </div>
              <h2 className="text-sm font-semibold text-zinc-900">{item.name}</h2>
              <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600">{item.description}</p>
              <div className="mt-auto flex items-center gap-1.5 pt-2">
                <span className="h-4 w-4 rounded border border-black/10" style={{ backgroundColor: item.palette.primary }} />
                <span className="h-4 w-4 rounded border border-black/10" style={{ backgroundColor: item.palette.accent }} />
                <span className="h-4 w-4 rounded border border-black/10" style={{ backgroundColor: item.palette.background }} />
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
