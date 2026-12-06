'use client';

/**
 * Sign-in page. After successful sign-in the guest cart merges server-side
 * (handled by the shared auth-context), then redirect to `next` or homepage.
 *
 * UX hardening (2026-12-06): after repeated failures the page stops being a
 * dead-end — it surfaces a password-reset path inline, shows what was typed
 * (show-password toggle), and accepts `?email=` prefill from the register
 * page's "already has an account" panel.
 */

import { Button, Card } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

function mapAuthError(msg: string): string {
  if (/email not confirmed/i.test(msg)) {
    return 'Your email is not confirmed yet. Please confirm via the link we emailed you, then try again — or use "Forgot password?" below.';
  }
  if (/invalid login credentials/i.test(msg)) {
    return 'Wrong email or password. Double-check them, or use "Forgot password?" below.';
  }
  if (/rate limit|too many/i.test(msg)) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  return msg;
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signIn, resetPassword } = useAuth();
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [resetOpen, setResetOpen] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: signInError, code } = await signIn(email.trim(), password);
    if (signInError) {
      setError(mapAuthError(signInError));
      const next = failedAttempts + 1;
      setFailedAttempts(next);
      // After two failures, stop asking people to retype the same thing:
      // open the guided reset path (the most common root cause is a
      // forgotten/mismatched password — reported by the owner 2026-12-06).
      if (next >= 2 || code === 'EMAIL_NOT_CONFIRMED') setResetOpen(true);
      setBusy(false);
      return;
    }
    router.push(searchParams.get('next') ?? '/');
    router.refresh();
  }

  async function forgot(e: React.MouseEvent) {
    e.preventDefault();
    if (!email.trim()) {
      setResetOpen(true);
      setError('Enter your email first, then click "Email me a reset link".');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: resetError } = await resetPassword(email.trim());
    setBusy(false);
    if (resetError) {
      setError(mapAuthError(resetError));
      return;
    }
    setNotice(
      `If an account exists for ${email.trim()}, a password reset link is on its way. Check your inbox (and spam) — it can take a few minutes.`
    );
  }

  return (
    <div className="mx-auto max-w-md py-14">
      <Card className="p-8">
        <h1 className="text-2xl font-bold text-zinc-900">Welcome back</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Sign in to check out, chat with stores, and manage your orders.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-zinc-700">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-zinc-300 px-3 pr-16 text-sm outline-none focus:border-indigo-500"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-zinc-500 hover:text-zinc-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {notice && <p className="text-sm text-emerald-700">{notice}</p>}
          {resetOpen && !notice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-medium text-zinc-800">Having trouble signing in?</p>
              <p className="mt-1 text-sm text-zinc-600">
                Check for typos and caps lock (use {showPassword ? 'Hide' : 'Show'} to verify), then
                reset your password if needed.
              </p>
              <Button
                type="button"
                variant="outline"
                size="md"
                className="mt-3 w-full"
                onClick={(e: React.MouseEvent) => void forgot(e)}
                disabled={busy}
              >
                Email me a password reset link
              </Button>
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <div className="text-center">
            <a
              href="#"
              onClick={forgot}
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              Forgot password?
            </a>
          </div>
        </form>
        <p className="mt-4 text-center text-sm text-zinc-500">
          New here?{' '}
          <Link href="/register" className="font-medium text-indigo-600 hover:text-indigo-700">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}
