import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Asterisk } from 'lucide-react';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { AGENCY_TEMPLATES } from '@/lib/templates';
import { ThemeShowcase, type ShowcaseTemplate } from '@/components/seller/ThemeShowcase';
import { Marquee } from '@/components/motion/marquee';
import { Reveal } from '@/components/motion/reveal';

export const metadata: Metadata = { title: 'Become a seller' };

const SHOWCASE_TEMPLATES: ShowcaseTemplate[] = AGENCY_TEMPLATES.map((t) => ({
  id: t.id,
  name: t.name,
  badge: t.badge,
  description: t.description,
  previewImageUrl: t.previewImageUrl,
  displayFont: t.theme.typography.displayFont,
  bodyFont: t.theme.typography.bodyFont,
  palette: {
    primary: t.theme.palette.primary,
    accent: t.theme.palette.accent,
    background: t.theme.palette.background,
  },
}));

export default function SellPage() {
  return (
    <div className="space-y-14 py-4 sm:space-y-20 sm:py-6">
      <section className="relative overflow-hidden rounded-[36px] bg-ink text-paper">
        <div aria-hidden className="bg-dots-light pointer-events-none absolute inset-0 opacity-50" />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 -left-24 h-[380px] w-[380px] rounded-full bg-ember/30 blur-3xl"
        />
        <div className="relative grid lg:grid-cols-12">
          <div className="px-6 py-12 sm:px-10 sm:py-16 lg:col-span-7 lg:px-14 lg:py-20">
            <p
              data-hero
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-paper/85"
            >
              <Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />
              Seller Studio, free to start
            </p>
            <h1
              data-hero
              style={{ '--motion-delay': '70ms' } as React.CSSProperties}
              className="mt-6 max-w-[13ch] font-display text-[48px] leading-[0.94] font-semibold tracking-[-0.035em] text-paper sm:text-[68px] lg:text-[80px]"
            >
              Open your shop. Keep it{' '}
              <em className="font-normal text-butter italic">yours.</em>
            </h1>
            <p
              data-hero
              style={{ '--motion-delay': '140ms' } as React.CSSProperties}
              className="mt-6 max-w-lg text-[15px] leading-relaxed text-paper/70 sm:text-base"
            >
              Run as many stores as you need from one account. Pick a storefront design, edit
              every section visually, and let your store AI answer customers from your live catalog.
            </p>
            <div
              data-hero
              style={{ '--motion-delay': '200ms' } as React.CSSProperties}
              className="mt-8 flex flex-wrap items-center gap-3"
            >
              <Link
                href="/seller"
                className="btn-motion group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-paper px-6 text-sm font-semibold text-ink hover:bg-butter"
              >
                Go to Seller Studio
                <ArrowUpRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden
                />
              </Link>
              <Link
                href="/seller?demo=1"
                className="btn-motion inline-flex h-12 items-center justify-center rounded-full border border-white/25 px-6 text-sm font-semibold text-paper hover:border-paper"
              >
                Try the demo
              </Link>
              <Link href="/themes" className="link-underline px-1 text-sm font-semibold text-paper">
                Explore themes
              </Link>
            </div>
            <p
              data-hero
              style={{ '--motion-delay': '260ms' } as React.CSSProperties}
              className="mt-9 flex flex-wrap gap-2 text-xs text-paper/70"
            >
              <span className="rounded-full border border-white/15 px-3.5 py-1.5">
                {AGENCY_TEMPLATES.length} storefront designs
              </span>
              <span className="rounded-full border border-white/15 px-3.5 py-1.5">
                {BUSINESS_TAXONOMY.length} business categories
              </span>
              <span className="rounded-full border border-white/15 px-3.5 py-1.5">
                No listing fees
              </span>
            </p>
          </div>

          <div className="relative hidden p-4 sm:block lg:col-span-5 lg:py-8 lg:pr-8">
            <div className="relative h-full min-h-[420px] overflow-hidden rounded-[28px] border border-white/10">
              <img
                src="/images/atelier-seller-desk.jpg"
                alt="A seller packing orders at a warm wooden desk"
                width={1248}
                height={832}
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <span className="absolute bottom-4 left-4 rounded-full bg-paper/95 px-4 py-2 text-xs font-semibold text-ink shadow-float">
                Most stores launch the same day
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="overflow-hidden rounded-full border border-line bg-paper py-3">
        <Marquee
          durationSeconds={34}
          items={[
            `${AGENCY_TEMPLATES.length} storefront designs`,
            `${BUSINESS_TAXONOMY.length} business categories`,
            'Physical goods',
            'Digital downloads',
            'Bookable services',
            'No listing fees',
          ]}
          separator={<Asterisk className="h-4 w-4 text-ember" aria-hidden />}
          copyClassName="px-2 text-[13px] font-semibold text-ink"
        />
      </div>

      <section aria-label="What Seller Studio gives you" className="grid gap-4 md:grid-cols-3">
        {[
          {
            title: `${BUSINESS_TAXONOMY.length} business categories`,
            body: 'Fashion, food, electronics, services and more. Pick your category and subcategory when you open the store.',
          },
          {
            title: 'Sell anything',
            body: 'Physical products with shipping, instant digital downloads, or bookable services with date and time slots.',
          },
          {
            title: 'An AI assistant that sells',
            body: 'Set the Store AI persona, rules and FAQs. It chats with buyers and hands over to you when needed.',
          },
        ].map((f, i) => (
          <Reveal key={f.title} index={i} className="h-full">
            <div className="card-lift flex h-full flex-col rounded-[26px] border border-line bg-paper p-6 sm:p-7">
              <span className="font-display text-[18px] leading-none text-ember italic">
                0{i + 1}
              </span>
              <h2 className="mt-8 font-display text-[27px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                {f.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
            </div>
          </Reveal>
        ))}
      </section>

      <ThemeShowcase templates={SHOWCASE_TEMPLATES} />

      <section className="relative overflow-hidden rounded-[36px] border border-line bg-paper px-6 py-12 sm:px-12 sm:py-16">
        <div
          aria-hidden
          className="bg-dots pointer-events-none absolute inset-0 opacity-40"
        />
        <div className="relative">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[13px] font-medium text-muted">Getting started</p>
              <h2 className="mt-2 font-display text-[36px] leading-[1.0] font-semibold tracking-[-0.03em] text-ink sm:text-[50px]">
                Live in three moves.
              </h2>
            </div>
            <p className="text-sm text-muted">Most stores launch the same day.</p>
          </div>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3">
            {[
              { n: '01', title: 'Create your store', body: 'Name it, choose the category, write the tagline. No code.' },
              { n: '02', title: 'Shape the storefront', body: 'Start from a design, then edit every headline, photo and section inline.' },
              { n: '03', title: 'Publish and sell', body: 'Go live in one click and let Store AI handle questions around the clock.' },
            ].map((step) => (
              <li key={step.n} className="border-t-2 border-ink pt-5">
                <span className="font-display text-[56px] leading-none font-semibold text-ember italic">
                  {step.n}
                </span>
                <h3 className="mt-4 font-display text-[24px] leading-tight font-semibold text-ink">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10">
            <Link
              href="/seller"
              className="btn-motion group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-7 text-sm font-semibold text-paper hover:bg-ember"
            >
              Start selling
              <ArrowUpRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden
              />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
