import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Asterisk } from 'lucide-react';
import { AGENCY_TEMPLATES } from '@/lib/templates';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { ThemesGallery, type ThemeGalleryItem } from '@/components/themes/ThemesGallery';

export const metadata: Metadata = {
  title: 'Storefront themes',
  description:
    'Storefront designs across 13 business categories. Preview every one live with its real palette, typography and motion, then open your store on the same design.',
};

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

const FAN = AGENCY_TEMPLATES.slice(0, 3);
const FAN_POSITIONS = [
  'left-0 top-10 -rotate-6',
  'left-1/2 top-0 -translate-x-1/2 rotate-2',
  'right-0 top-14 rotate-6',
];

export default function ThemesPage() {
  return (
    <div className="space-y-14 py-4 sm:space-y-20 sm:py-6">
      <section className="relative overflow-hidden rounded-[36px] bg-ink px-6 py-12 text-paper sm:px-10 sm:py-16 lg:px-14">
        <div aria-hidden className="bg-dots-light pointer-events-none absolute inset-0 opacity-50" />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-32 h-[420px] w-[420px] rounded-full bg-butter/20 blur-3xl"
        />
        <div className="relative grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p
              data-hero
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-paper/85"
            >
              <Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />
              Theme store
            </p>
            <h1
              data-hero
              style={{ '--motion-delay': '70ms' } as React.CSSProperties}
              className="mt-6 max-w-[16ch] font-display text-[42px] leading-[0.96] font-semibold tracking-[-0.035em] text-paper sm:text-[62px] lg:text-[70px]"
            >
              Every design here is a real storefront, not a{' '}
              <em className="font-normal text-butter italic">mockup.</em>
            </h1>
            <p
              data-hero
              style={{ '--motion-delay': '140ms' } as React.CSSProperties}
              className="mt-6 max-w-2xl text-[15px] leading-relaxed text-paper/70 sm:text-base"
            >
              {AGENCY_TEMPLATES.length} designs across {BUSINESS_TAXONOMY.length} business categories, each with
              its own palette, typography and layout. Open any design in a full live preview at desktop
              or phone size with a working demo catalog.
            </p>
            <div
              data-hero
              style={{ '--motion-delay': '200ms' } as React.CSSProperties}
              className="mt-8 flex flex-wrap items-center gap-3"
            >
              <Link
                href="/sell"
                className="btn-motion group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-paper px-6 text-sm font-semibold text-ink hover:bg-butter"
              >
                Start a store with one of these
                <ArrowUpRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden
                />
              </Link>
              <Link
                href="/stores"
                className="btn-motion inline-flex h-12 items-center justify-center rounded-full border border-white/25 px-6 text-sm font-semibold text-paper hover:border-paper"
              >
                See live storefronts
              </Link>
            </div>
            <p
              data-hero
              style={{ '--motion-delay': '260ms' } as React.CSSProperties}
              className="mt-9 flex flex-wrap gap-2 text-xs text-paper/70"
            >
              <span className="rounded-full border border-white/15 px-3.5 py-1.5">Free with every store</span>
              <span className="rounded-full border border-white/15 px-3.5 py-1.5">Edit every section</span>
              <span className="rounded-full border border-white/15 px-3.5 py-1.5">Switch designs anytime</span>
            </p>
          </div>

          <div className="relative hidden h-[380px] lg:col-span-5 lg:block" aria-hidden>
            {FAN.map((tpl, i) => (
              <div
                key={tpl.id}
                className={`absolute w-[62%] overflow-hidden rounded-[22px] border-[6px] border-paper bg-mist shadow-float ${FAN_POSITIONS[i]}`}
              >
                <div className="aspect-[16/11] overflow-hidden">
                  <img
                    src={tpl.previewImageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            ))}
            <div className="absolute right-2 bottom-0 rounded-full bg-butter px-4 py-2 text-xs font-bold text-ink shadow-float">
              {AGENCY_TEMPLATES.length} live designs
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[36px] border border-line bg-paper px-4 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[13px] font-medium text-muted">Gallery</p>
            <h2 className="mt-1.5 font-display text-[32px] leading-[1.02] font-semibold tracking-[-0.03em] text-ink sm:text-[44px]">
              Browse all {AGENCY_TEMPLATES.length} designs
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-muted">
            Filter by your business category. Each card is a live rendering of the design, so what
            you see is what buyers get.
          </p>
        </div>
        <ThemesGallery templates={GALLERY_ITEMS} />
      </section>

      <section className="relative overflow-hidden rounded-[36px] bg-ember px-6 py-14 text-center text-paper sm:px-12 sm:py-16">
        <div aria-hidden className="bg-dots-light pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative">
          <Asterisk className="mx-auto h-8 w-8 text-butter" aria-hidden />
          <h2 className="mx-auto mt-4 max-w-[18ch] font-display text-[36px] leading-[0.98] font-semibold tracking-[-0.03em] text-paper sm:text-[52px]">
            Found your design? Your store is two minutes away.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-paper/95">
            Create a store, pick this design during setup, then edit every headline, photo and
            section in the visual editor.
          </p>
          <Link
            href="/seller"
            className="btn-motion group mt-8 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-paper px-7 text-sm font-semibold text-ink hover:bg-ink hover:text-paper"
          >
            Open Seller Studio
            <ArrowUpRight
              className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              aria-hidden
            />
          </Link>
        </div>
      </section>
    </div>
  );
}
