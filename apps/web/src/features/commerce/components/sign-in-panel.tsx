'use client';

import { GoogleAuthButton } from '@/components/google-auth-button';

/**
 * Inline sign-in used at checkout and on account pages, so a guest never loses
 * the cart or the page they came for. Google (through Supabase Auth) is the only
 * method: the browser goes to Google and comes back to /auth/callback, so this
 * panel never sees a signed-in user.
 */
export function SignInPanel({
  title = 'Sign in to continue',
  description,
  headingAs = 'h3',
}: {
  title?: string;
  description?: string;
  headingAs?: 'h1' | 'h2' | 'h3';
}) {
  const Heading = headingAs;

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-6">
      <Heading className="font-display text-xl font-semibold tracking-tight text-zinc-900">{title}</Heading>
      {description ? <p className="mt-2 text-sm leading-relaxed text-zinc-600">{description}</p> : null}
      <div className="mt-5">
        <GoogleAuthButton size="lg" />
      </div>
      <p className="mt-4 text-xs leading-relaxed text-zinc-500">
        Google is the only sign-in method. The first time, we create your account for you.
      </p>
    </div>
  );
}
