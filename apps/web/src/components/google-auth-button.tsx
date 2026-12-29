'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { cx } from '@/lib/utils';

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.02-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.98 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.02-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.02 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

/**
 * Google sign-in button. Supabase OAuth sends the browser to Google and back
 * to /auth/callback, so a successful click never returns here — the spinner
 * stays on until the page unloads.
 */
export function GoogleAuthButton({
  nextPath,
  label = 'Continue with Google',
  size = 'md',
}: {
  /** Where to land after sign-in. Defaults to the current page. */
  nextPath?: string;
  label?: string;
  size?: 'md' | 'lg';
}) {
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const target = nextPath ?? window.location.pathname + window.location.search;
      const result = await signInWithGoogle(target);
      if (result.error) {
        setError(result.error);
        setBusy(false);
      }
    } catch {
      setError('We could not reach Google. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy}
        className={cx(
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent flex w-full items-center justify-center gap-2.5 rounded-lg border border-line-strong bg-paper font-medium text-ink transition hover:bg-mist disabled:opacity-60',
          size === 'lg' ? 'h-12 text-[15px]' : 'h-11 text-sm'
        )}
      >
        <GoogleGlyph />
        {busy ? 'Opening Google…' : label}
      </button>
      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
