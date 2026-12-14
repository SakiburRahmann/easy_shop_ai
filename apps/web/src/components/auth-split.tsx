'use client';

/**
 * Editorial split-screen shell for the auth pages (register / login) —
 * motion wave 3 (builds on motion v2 from #157/#158, DESIGN.md §2.4).
 *
 * Left: flat ink editorial panel — serif display headline, value bullets that
 * cascade in via the shared <Reveal> stagger, trust chips. Right: the form
 * column. The panel is hidden below `lg` where the form simply centers,
 * matching the mobile-first marketplace.
 *
 * Pure presentation: all auth logic stays in the page clients. No gradients,
 * no glass — flat ink + accent per DESIGN.md.
 */

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Check } from 'lucide-react';
import { Reveal } from '@/components/motion/reveal';
import { cx } from '@/lib/utils';

export interface AuthBullet {
  icon: LucideIcon;
  title: string;
  body: string;
}

export function AuthSplitLayout({
  eyebrow,
  headline,
  bullets,
  chips,
  form,
}: {
  eyebrow: string;
  headline: string;
  bullets: AuthBullet[];
  chips: string[];
  form: ReactNode;
}) {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-0 py-10 lg:grid-cols-2 lg:py-16">
      {/* Editorial panel (lg+ only) */}
      <Reveal
        as="aside"
        className="mr-0 hidden rounded-2xl bg-ink px-10 py-10 text-white lg:mr-6 lg:block lg:rounded-r-none xl:px-12"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-soft">
          {eyebrow}
        </p>
        <h2 className="mt-4 font-display text-3xl font-semibold leading-tight tracking-tight">
          {headline}
        </h2>
        <ul className="mt-8 space-y-6">
          {bullets.map((b, i) => (
            <Reveal key={b.title} index={i + 1} as="li" className="flex gap-3.5">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-accent-soft">
                <b.icon className="h-4 w-4" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{b.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-zinc-400">{b.body}</span>
              </span>
            </Reveal>
          ))}
        </ul>
        <div className="mt-9 flex flex-wrap gap-2">
          {chips.map((chip) => (
            <span
              key={chip}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-zinc-300"
            >
              <Check className="h-3 w-3 text-accent-soft" aria-hidden />
              {chip}
            </span>
          ))}
        </div>
        <p className="mt-10 border-t border-white/10 pt-6 font-display text-sm italic text-zinc-400">
          “Set up the shop in an afternoon — the AI concierge answered customer questions the same
          night.” — atelier-kuro, ceramics studio
        </p>
      </Reveal>

      {/* Form column */}
      <div className="rise-in mx-auto w-full max-w-md lg:mx-0">
        <div
          className={cx(
            'rounded-2xl border border-zinc-200 bg-white p-8 shadow-[0_1px_2px_rgb(0_0_0/0.04)]',
            'lg:rounded-l-none lg:rounded-r-2xl',
          )}
        >
          {form}
        </div>
      </div>
    </div>
  );
}
