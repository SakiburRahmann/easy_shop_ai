'use client';

/**
 * Sign-in page. After successful sign-in the guest cart merges server-side
 * (handled by the shared auth-context), then redirect to `next` or homepage.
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: signInError } = await signIn(email, password);
    if (signInError) {
      setError(mapAuthError(signInError));
      setBusy(false);
      return;
    }
    router.push(searchParams.get('next') ?? '/');
    router.refresh();
  }

  async function forgot(e: React.MouseEvent) {
    e.preventDefault();
    if (!email.trim()) {
      setError('Enter your email first, then click "Forgot password?".');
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
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
              placeholder="••••••••"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {notice && <p className="text-sm text-emerald-700">{notice}</p>}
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
