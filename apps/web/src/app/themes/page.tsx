import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { AGENCY_TEMPLATES } from '@/lib/templates';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { Reveal } from '@/components/motion/reveal';
import { ThemesGallery, type ThemeGalleryItem } from '@/components/themes/ThemesGallery';

export const metadata: Metadata = {
  title: 'Storefront themes',
  description:
    '39 professional storefront designs across 13 business categories — preview every one live with real palette, typography and motion, then open your store on the same design.',
};

/**
 * Public Theme Store (maintainer — owner 2026-12-09 directive: themes are the
 * platform's most important asset; sellers must be able to SEE them before
 * committing, exactly like shopify.com/themes).
 *
 * Bundle discipline follows the /sell route pattern: the server shell passes
 * slim metadata only; the presets + live-card module arrives as an async
 * chunk after first paint (see ThemesGallery), and the StorefrontRenderer
 * loads exclusively when a preview opens.
 */
const GALLERY_ITEMS: ThemeGalleryItem[] = AGENCY_TEMPLATES.map((t) => ({
  id: t.id,
  name: t.name,
  badge: t.badge,
  description: t.description,
  previewImageUrl: t.previewImageUrl,
  categoryId: t.categoryId,
  displayFont: t.theme.typography.displayFont,
  bodyFont: t.theme.typography.bodyFont,
  palette: {
    primary: t.theme.palette.primary,
    accent: t.theme.palette.accent,
    background: t.theme.palette.background,
  },
}));

export default function ThemesPage() {
  return (
    <div className="py-8">
      <section className="overflow-hidden rounded-lg border border-zinc-200 bg-ink px-6 py-14 text-white sm:px-12">
        <p
          data-hero
          style={{ ['--motion-delay' as string]: '0ms' } as React.CSSProperties}
          className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-soft"
        >
          Theme Store
        </p>
        <h1
          data-hero
          style={{ ['--motion-delay' as string]: '70ms' } as React.CSSProperties}
          className="mx-auto mt-4 max-w-3xl text-center font-display text-3xl font-semibold tracking-tight [text-wrap:balance] sm:text-4xl"
        >
          Every design here is a real storefront, not a mockup
        </h1>
        <p
          data-hero
          style={{ ['--motion-delay' as string]: '140ms' } as React.CSSProperties}
          className="mx-auto mt-4 max-w-2xl text-center text-zinc-300"
        >
          {AGENCY_TEMPLATES.length} professional designs across {BUSINESS_TAXONOMY.length} business categories —
          each with its own palette, typography and layout language. Open any of them in a full live
          preview at desktop or phone size, with a working demo catalog.
        </p>
        <div
          data-hero
          style={{ ['--motion-delay' as string]: '210ms' } as React.CSSProperties}
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
        >
          <Link
            href="/sell"
            className="group inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-7 text-sm font-semibold text-white transition hover:bg-accent-strong whitespace-nowrap"
          >
            Start selling with one of these
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
          <Link
            href="/stores"
            className="inline-flex h-11 items-center justify-center rounded-lg border border-white/30 px-7 text-sm font-semibold text-white transition hover:bg-white/10 whitespace-nowrap"
          >
            See live storefronts
          </Link>
        </div>
        <p
          data-hero
          style={{ ['--motion-delay' as string]: '280ms' } as React.CSSProperties}
          className="mt-6 text-center text-xs text-zinc-500"
        >
          Free to use on every store · edit every section in the visual editor · switch designs anytime
        </p>
      </section>

      <Reveal as="section" className="mt-10 rounded-lg border border-zinc-200 bg-white px-4 py-10 sm:px-10">
        <h2 className="text-center font-display text-2xl font-semibold tracking-tight text-zinc-900">
          Browse all {AGENCY_TEMPLATES.length} designs
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-sm leading-relaxed text-zinc-600">
          Filter by your business category. The cards below are live renderings of each design —
          what you see is exactly what buyers get. Open the full preview to walk the whole store.
        </p>
        <ThemesGallery templates={GALLERY_ITEMS} />
      </Reveal>

      <Reveal as="section" className="mt-10 rounded-lg border border-zinc-200 bg-white px-6 py-10 sm:px-10">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-900">
            Found your design? Your store is two minutes away.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600">
            Create a store, pick this design at setup, and customize every headline, photo and section
            in the visual editor — no code, no design skills required.
          </p>
          <Link
            href="/seller"
            className="group mt-6 inline-flex items-center gap-2 rounded-lg bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-ink-strong"
          >
            Open Seller Studio
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        </div>
      </Reveal>
    </div>
  );
}
