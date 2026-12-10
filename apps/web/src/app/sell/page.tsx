import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MessageSquareText, Package, Store } from 'lucide-react';
import { Reveal } from '@/components/motion/reveal';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { AGENCY_TEMPLATES } from '@/lib/templates';
import { ThemeShowcase, type ShowcaseTemplate } from '@/components/seller/ThemeShowcase';

export const metadata: Metadata = { title: 'Become a seller' };

/** Slim card payload for the client showcase — full template data stays server-side. */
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

/**
 * Seller onboarding landing (PRD 3.4): explains the value, then hands off to
 * the seller dashboard. Motion: data-hero staggered hero + Reveal sections
 * (motion system v2/#170) — transform/opacity only, reduced-motion safe.
 */
export default function SellPage() {
  return (
    <div className="py-8">
      <section className="overflow-hidden rounded-lg border border-zinc-200 bg-ink px-6 py-14 text-center text-white sm:px-12">
        <p
          data-hero
          style={{ ['--motion-delay' as string]: '0ms' } as React.CSSProperties}
          className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-soft"
        >
          Seller Studio — free to start
        </p>
        <h1
          data-hero
          style={{ ['--motion-delay' as string]: '70ms' } as React.CSSProperties}
          className="mx-auto mt-4 max-w-2xl font-display text-3xl font-semibold tracking-tight [text-wrap:balance] sm:text-4xl"
        >
          Open your store. Keep it yours.
        </h1>
        <p
          data-hero
          style={{ ['--motion-delay' as string]: '140ms' } as React.CSSProperties}
          className="mx-auto mt-4 max-w-xl text-zinc-300"
        >
          Create multiple stores under one account, pick from curated storefront templates, customize
          every section in the visual editor, and let your Store AI assistant answer customers.
        </p>
        <div
          data-hero
          style={{ ['--motion-delay' as string]: '210ms' } as React.CSSProperties}
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
        >
          <Link
            href="/seller"
            className="group inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-7 text-sm font-semibold text-white transition hover:bg-accent-strong whitespace-nowrap"
          >
            Go to seller dashboard
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
          <Link
            href="/seller?demo=1"
            className="inline-flex h-11 items-center justify-center rounded-lg border border-white/35 bg-white/10 px-7 text-sm font-semibold text-white transition hover:bg-white/20 whitespace-nowrap"
          >
            Try interactive demo
          </Link>
          <Link
            href="/themes"
            className="inline-flex h-11 items-center justify-center rounded-lg border border-white/25 px-7 text-sm font-semibold text-white transition hover:bg-white/10 whitespace-nowrap"
          >
            Explore themes
          </Link>
        </div>
        <p
          data-hero
          style={{ ['--motion-delay' as string]: '280ms' } as React.CSSProperties}
          className="mt-6 text-xs text-zinc-500"
        >
          {AGENCY_TEMPLATES.length} curated storefront templates · {BUSINESS_TAXONOMY.length} business categories · no listing fees
        </p>
      </section>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            icon: Store,
            title: `${BUSINESS_TAXONOMY.length} business categories`,
            body: 'From fashion to food to bookable services — pick your category and subcategory when you create a store.',
          },
          {
            icon: Package,
            title: 'Sell anything',
            body: 'Physical products with shipping, instant digital downloads, or bookable services with date & time slots.',
          },
          {
            icon: MessageSquareText,
            title: 'AI that works for you',
            body: 'Configure your Store AI persona, rules and FAQs. It chats with customers and hands off to you when needed.',
          },
        ].map((f, i) => (
          <Reveal key={f.title} index={i} className="h-full">
            <div className="card-lift h-full rounded-lg border border-zinc-200 bg-white p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <f.icon className="h-5 w-5" aria-hidden />
              </span>
              <h2 className="mt-4 text-base font-semibold text-zinc-900">{f.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{f.body}</p>
            </div>
          </Reveal>
        ))}
      </div>

      <ThemeShowcase templates={SHOWCASE_TEMPLATES} />

      <Reveal as="section" className="mt-10 rounded-lg border border-zinc-200 bg-white px-6 py-10 sm:px-10">
        <h2 className="text-center font-display text-2xl font-semibold tracking-tight text-zinc-900">
          Live in three steps
        </h2>
        <ol className="mx-auto mt-8 grid max-w-3xl grid-cols-1 gap-6 sm:grid-cols-3">
          {[
            { n: '01', title: 'Create your store', body: 'Name it, pick the category, write the tagline — two minutes, no code.' },
            { n: '02', title: 'Design in the editor', body: 'Start from a curated template, then edit every headline, photo and section inline.' },
            { n: '03', title: 'Publish with Store AI', body: 'Go live in one click and let your AI concierge handle questions around the clock.' },
          ].map((step) => (
            <li key={step.n} className="text-center sm:text-left">
              <span className="font-display text-sm font-semibold text-accent">{step.n}</span>
              <h3 className="mt-1 text-base font-semibold text-zinc-900">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-9 text-center">
          <Link
            href="/seller"
            className="group inline-flex items-center gap-2 rounded-lg bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-ink-strong"
          >
            Start selling
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        </div>
      </Reveal>
    </div>
  );
}
