'use client';

/**
 * Sign-in page. Google is the only method: Supabase OAuth sends the browser to
 * Google and back to /auth/callback, which returns the user to `next`. The
 * guest cart merge is handled by the shared auth-context.
 */

import { AuthSplitLayout } from '@/components/auth-split';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Check, Clock, MessageSquare, Store } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <GoogleSignIn />
    </Suspense>
  );
}

function GoogleSignIn() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') ?? '/';

  return (
    <AuthSplitLayout
      eyebrow="Welcome back to EasyShop AI"
      headline="Pick up right where you left off."
      bullets={[
        {
          icon: Clock,
          title: 'Your cart, wishlist and recently viewed',
          body: 'Everything you saved while browsing — synced the moment you sign in.',
        },
        {
          icon: MessageSquare,
          title: 'Your conversations with store concierges',
          body: 'Chat history with every store, plus human handoff when you ask for it.',
        },
        {
          icon: Store,
          title: 'Order tracking and seller tools',
          body: 'Live order status — and the full Seller Studio if you run a storefront.',
        },
      ]}
      chips={['One click with Google', 'Nothing to remember', 'Guest cart merges automatically']}
      form={
        <>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-pine font-display text-sm font-semibold text-paper">
              E
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">EasyShop AI</span>
          </div>

          <h1 className="mt-6 font-display text-[34px] leading-tight text-ink">Sign in</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
            Use your Google account. The first time, we create the account for you.
          </p>

          <div className="mt-7">
            <GoogleAuthButton nextPath={nextPath} size="lg" />
          </div>

          <ul className="mt-7 space-y-2.5 border-t border-line pt-5 text-[13px] text-zinc-600">
            {[
              'No password to create or remember',
              'Your name and photo come from Google',
              'One account to shop and to sell',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="mt-5 text-center text-xs leading-relaxed text-zinc-500">
            We only read your name, email address and profile photo from Google.
          </p>
        </>
      }
    />
  );
}
