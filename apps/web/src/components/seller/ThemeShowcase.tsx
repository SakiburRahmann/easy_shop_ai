'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, Eye } from 'lucide-react';
import type { AgencyTemplate } from '@/lib/templates';
import {
  LiveCardPreviewChip,
  LiveTemplateCardSlot,
  useLiveTemplateCards,
} from '@/components/templates/useLiveTemplateCards';

const TemplatePreviewModal = dynamic(
  () => import('@/components/editor/TemplatePreviewModal').then((m) => m.TemplatePreviewModal),
  { ssr: false, loading: () => null },
);

/** Slim server-passed card data — keeps the full presets module out of this route's bundle. */
export interface ShowcaseTemplate {
  id: string;
  name: string;
  badge: string;
  description: string;
  previewImageUrl: string;
  displayFont: string;
  bodyFont: string;
  palette: { primary: string; accent: string; background: string };
}

/**
 * /sell theme showcase: the seller-acquisition page proves the theme quality
 * the owner calls the platform's most important asset. Cards reuse the
 * wizard/gallery hover pattern; Preview opens the SAME live TemplatePreviewModal
 * shipped in #248. The full AgencyTemplate (and the heavy StorefrontRenderer)
 * load on click only — keeping First Load JS lean per RFC 004.
 */
export function ThemeShowcase({ templates }: { templates: ShowcaseTemplate[] }) {
  const [previewed, setPreviewed] = useState<AgencyTemplate | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const { ready: cardsReady, Card: LiveCard } = useLiveTemplateCards();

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
    <section className="mt-10 rounded-lg border border-zinc-200 bg-white px-6 py-10 sm:px-10">
      <p className="text-center text-xs font-semibold uppercase tracking-[0.14em] text-accent">
        The themes businesses actually get
      </p>
      <h2 className="mt-2 text-center font-display text-2xl font-semibold tracking-tight text-zinc-900">
        Pick your blueprint — preview it live before you commit
      </h2>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm leading-relaxed text-zinc-600">
        Every category ships with professional storefront designs. Open any one in a full live
        preview — real palette, real typography, real section motion — with a demo catalog. Your
        products replace the sample data the moment you publish.
      </p>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((tpl) => (
          <article
            key={tpl.id}
            className="card-lift group flex flex-col justify-between overflow-hidden rounded-lg border border-zinc-200 bg-white transition-all duration-200"
          >
            <div className="relative aspect-[16/10] overflow-hidden border-b border-zinc-100 bg-zinc-100">
              <div className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]">
                <LiveTemplateCardSlot
                  templateId={tpl.id}
                  Card={cardsReady ? LiveCard : null}
                  className="h-auto w-full"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- remote Unsplash URLs, same pattern as the dashboard pickers */}
                  <img
                    src={tpl.previewImageUrl}
                    alt={`${tpl.name} storefront template`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </LiveTemplateCardSlot>
              </div>
              <LiveCardPreviewChip
                onClick={() => void handlePreview(tpl.id)}
                busy={loadingId === tpl.id}
              />
            </div>
            <div className="flex flex-1 flex-col gap-1.5 p-4">
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span className="font-mono uppercase tracking-wider">{tpl.badge}</span>
                <span>{tpl.displayFont}</span>
              </div>
              <h3 className="text-sm font-semibold text-zinc-900">{tpl.name}</h3>
              <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600">{tpl.description}</p>
              <div className="flex items-center gap-1.5 pt-1">
                <span
                  className="h-4 w-4 rounded border border-black/10"
                  title={`Primary palette color: ${tpl.palette.primary}`}
                  style={{ backgroundColor: tpl.palette.primary }}
                />
                <span
                  className="h-4 w-4 rounded border border-black/10"
                  title={`Accent palette color: ${tpl.palette.accent}`}
                  style={{ backgroundColor: tpl.palette.accent }}
                />
                <span
                  className="h-4 w-4 rounded border border-black/10"
                  title={`Background palette color: ${tpl.palette.background}`}
                  style={{ backgroundColor: tpl.palette.background }}
                />
              </div>
            </div>
            <div className="px-4 pb-4 pt-1">
              <button
                type="button"
                onClick={() => void handlePreview(tpl.id)}
                disabled={loadingId === tpl.id}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-ink hover:text-ink disabled:opacity-60 cursor-pointer"
                aria-haspopup="dialog"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden />
                {loadingId === tpl.id ? 'Loading preview…' : 'Live preview'}
              </button>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-8 text-center">
        <Link
          href="/themes"
          className="link-underline inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-strong"
        >
          <span>Browse full theme gallery</span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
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
    </section>
  );
}
