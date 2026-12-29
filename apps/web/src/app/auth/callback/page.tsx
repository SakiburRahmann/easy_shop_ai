'use client';

/**
 * Landing page for the Supabase → app redirect of the Google OAuth flow.
 *
 * Google returns to Supabase (`/auth/v1/callback`), Supabase returns here with
 * the session in the URL (`#access_token=…` or `?code=…`). `detectSessionInUrl`
 * in lib/supabase.ts consumes it while the client starts, so this page only
 * waits for the session, then sends the user back where they started.
 */

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { loadSupabaseClient } from '@/lib/supabase';

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <Shell>
          <p className="text-sm text-zinc-500">Finishing sign-in…</p>
        </Shell>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}

function CallbackInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const nextParam = params.get('next');
    const next = nextParam && nextParam.startsWith('/') ? nextParam : '/';

    void (async () => {
      try {
        const supabase = await loadSupabaseClient();
        // The URL exchange runs during client start-up. Poll briefly so a slow
        // device does not route to the login page before the session lands.
        for (let attempt = 0; attempt < 20; attempt += 1) {
          const { data } = await supabase.auth.getSession();
          if (cancelled) return;
          if (data.session) {
            router.replace(next);
            router.refresh();
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      } catch {
        // Fall through to the error state below.
      }
      if (!cancelled) setFailed(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [params, router]);

  if (failed) {
    return (
      <Shell>
        <h1 className="font-display text-2xl text-ink">Google sign-in did not finish</h1>
        <p className="mt-2 text-sm text-zinc-600">
          The sign-in window closed before Google returned your account. Please try again, or use
          your email and password.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex h-11 items-center justify-center rounded-lg bg-ink px-5 text-sm font-medium text-white"
        >
          Back to sign in
        </Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="text-sm text-zinc-500">Finishing sign-in…</p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-24">
      <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center">{children}</div>
    </div>
  );
}
