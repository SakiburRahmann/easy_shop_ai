'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowUpRight, Eye } from 'lucide-react';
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
    <section className="rounded-[36px] border border-line bg-paper px-6 py-10 sm:px-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[13px] font-medium text-ember">The themes businesses actually get</p>
          <h2 className="mt-2 font-display text-[32px] leading-[1.02] font-semibold tracking-[-0.03em] text-ink sm:text-[44px]">
            Pick your blueprint —{' '}
            <em className="font-normal text-ember italic">preview it live</em> before you commit.
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            Every category ships with professional storefront designs. Open any one in a full live
            preview — real palette, real typography, real section motion — with a demo catalog. Your
            products replace the sample data the moment you publish.
          </p>
        </div>
        <Link
          href="/themes"
          className="btn-motion group inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-line-strong bg-paper py-2 pr-2.5 pl-4 text-sm font-semibold text-ink hover:border-ink hover:bg-ink hover:text-paper sm:self-auto"
        >
          <span>Full theme gallery</span>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-paper transition-colors group-hover:bg-ember">
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        </Link>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((tpl) => (
          <article
            key={tpl.id}
            className="card-lift group flex flex-col justify-between overflow-hidden rounded-[26px] border border-line bg-paper p-2"
          >
            <div>
              <div className="relative aspect-[16/10] overflow-hidden rounded-[20px] border border-line/70 bg-mist">
                <div className="h-full w-full transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]">
                  <LiveTemplateCardSlot
                    templateId={tpl.id}
                    Card={cardsReady ? LiveCard : null}
                    className="h-auto w-full"
                  >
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
              <div className="flex flex-1 flex-col gap-1.5 px-2.5 pt-3.5">
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span>{tpl.badge}</span>
                  <span>{tpl.displayFont}</span>
                </div>
                <h3 className="font-display text-[22px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                  {tpl.name}
                </h3>
                <p className="line-clamp-2 text-[13px] leading-relaxed text-muted">{tpl.description}</p>
                <div className="flex items-center gap-1.5 pt-1">
                  <span
                    className="h-5 w-5 rounded-full border border-black/10"
                    title={`Primary palette color: ${tpl.palette.primary}`}
                    style={{ backgroundColor: tpl.palette.primary }}
                  />
                  <span
                    className="h-5 w-5 rounded-full border border-black/10"
                    title={`Accent palette color: ${tpl.palette.accent}`}
                    style={{ backgroundColor: tpl.palette.accent }}
                  />
                  <span
                    className="h-5 w-5 rounded-full border border-black/10"
                    title={`Background palette color: ${tpl.palette.background}`}
                    style={{ backgroundColor: tpl.palette.background }}
                  />
                </div>
              </div>
            </div>
            <div className="px-2.5 pt-3 pb-2">
              <button
                type="button"
                onClick={() => void handlePreview(tpl.id)}
                disabled={loadingId === tpl.id}
                className="btn-motion inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-line-strong bg-paper text-xs font-semibold text-ink hover:border-ink hover:bg-ink hover:text-paper disabled:opacity-60"
                aria-haspopup="dialog"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden />
                {loadingId === tpl.id ? 'Loading preview…' : 'Live preview'}
              </button>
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
    </section>
  );
}
