'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Asterisk, Check } from 'lucide-react';
import { cx } from '@/lib/utils';

export interface AuthBullet {
  icon: LucideIcon;
  title: string;
  body: string;
}

/**
 * Split shell for the sign-in and sign-up pages: a soot editorial panel with
 * the value points beside the form card.
 */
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
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 py-8 lg:grid-cols-2 lg:gap-8 lg:py-12">
      <aside className="bg-dots-light relative hidden overflow-hidden rounded-[36px] bg-pine px-10 py-10 text-paper lg:block xl:px-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-20 h-64 w-64 rounded-full bg-ember/35 blur-3xl"
        />
        <div className="relative">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-paper/85">
            <Asterisk className="h-3.5 w-3.5 text-butter" aria-hidden />
            {eyebrow}
          </p>
          <h2 className="mt-6 max-w-[15ch] font-display text-[42px] leading-[0.98] font-semibold tracking-[-0.03em] text-paper">
            {headline}
          </h2>
          <ul className="mt-8 space-y-5">
            {bullets.map((b, i) => (
              <li key={b.title} className="flex gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 font-display text-sm text-butter italic">
                  {i + 1}
                </span>
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-paper">
                    <b.icon className="h-3.5 w-3.5 text-butter" aria-hidden />
                    {b.title}
                  </span>
                  <span className="mt-1 block text-[13px] leading-relaxed text-paper/65">{b.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-9 flex flex-wrap gap-2 border-t border-white/10 pt-6">
            {chips.map((chip) => (
              <span
                key={chip}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-paper/80"
              >
                <Check className="h-3 w-3 text-butter" aria-hidden />
                {chip}
              </span>
            ))}
          </div>
        </div>
      </aside>

      <div className="mx-auto w-full max-w-md lg:mx-0">
        <div className={cx('rounded-[36px] border border-line bg-paper p-7 shadow-lift sm:p-9')}>
          {form}
        </div>
      </div>
    </div>
  );
}
