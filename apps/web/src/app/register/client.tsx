'use client';

/**
 * Create-account page. Google is the only method: Supabase OAuth signs the
 * visitor in with Google and the `handle_new_user` trigger creates the profile
 * in the same step, so there is no form to fill in.
 */

import { AuthSplitLayout } from '@/components/auth-split';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Check, ShieldCheck, Sparkles, Store } from 'lucide-react';
import Link from 'next/link';

export default function RegisterPage() {
  return (
    <AuthSplitLayout
      eyebrow="EasyShop AI — join free"
      headline="One account to shop everything — and to launch your own store."
      bullets={[
        {
          icon: Store,
          title: 'Shop 13 categories of independent goods',
          body: 'Physical products, digital downloads, and bookable services — all from independent sellers with real storefronts.',
        },
        {
          icon: Sparkles,
          title: 'An AI concierge on every store',
          body: 'Ask about stock, sizing, shipping — get answers instantly. Escalate to the human owner whenever you prefer.',
        },
        {
          icon: ShieldCheck,
          title: 'Seller-ready whenever you are',
          body: 'The same account becomes a full Seller Studio: visual storefront editor, orders, discounts, analytics.',
        },
      ]}
      chips={['Free to start', 'No listing fees', 'Guest checkout', 'Secure by design']}
      form={
        <>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-pine font-display text-sm font-semibold text-paper">
              E
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">EasyShop AI</span>
          </div>

          <h1 className="mt-6 font-display text-[34px] leading-tight text-ink">Create your account</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
            Continue with Google. Your profile is ready in one step — no form, no password.
          </p>

          <div className="mt-7">
            <GoogleAuthButton label="Continue with Google" nextPath="/" size="lg" />
          </div>

          <ul className="mt-7 space-y-2.5 border-t border-line pt-5 text-[13px] text-zinc-600">
            {[
              'Your name and photo come from Google',
              'No password to create or remember',
              'Shop right away — open a store whenever you like',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="mt-5 text-center text-sm text-zinc-500">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-pine hover:text-pine-strong">
              Sign in
            </Link>
          </p>
        </>
      }
    />
  );
}
