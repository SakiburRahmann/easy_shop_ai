'use client';

/**
 * Sign-in page. After successful sign-in the guest cart merges server-side
 * (handled by the shared auth-context), then redirect to `next` or homepage.
 * Also handles Supabase `PASSWORD_RECOVERY` callback sessions cleanly.
 */

import { AuthSplitLayout } from '@/components/auth-split';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Button, Card } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import {
  errorMentions,
  mapAuthError,
  normalizeAuthEmail,
  validateSignInInput,
} from '@/lib/auth-utils';
import { Clock, Eye, EyeOff, KeyRound, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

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
  const { signIn, resetPassword, passwordRecovery, updatePassword, clearPasswordRecovery } = useAuth();
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const paramEmail = searchParams.get('email');
    if (paramEmail && !email) {
      setEmail(paramEmail);
    }
  }, [searchParams, email]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightRef.current) return;
    setError(null);
    setNotice(null);

    const validationError = validateSignInInput(email, password);
    if (validationError) {
      setError(validationError);
      return;
    }

    inFlightRef.current = true;
    setBusy(true);
    try {
      const { error: signInError } = await signIn(email, password);
      if (signInError) {
        setError(mapAuthError(signInError));
        return;
      }
      router.push(searchParams.get('next') ?? '/');
      router.refresh();
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function forgot() {
    if (inFlightRef.current) return;
    const cleanEmail = normalizeAuthEmail(email);
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Enter your email address above first, then click "Forgot password?".');
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: resetError } = await resetPassword(cleanEmail);
      if (resetError) {
        setError(mapAuthError(resetError));
        return;
      }
      setNotice(
        `If an account exists for ${cleanEmail}, a password reset link is on its way. Check your inbox and spam folder.`
      );
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightRef.current) return;
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('The two passwords do not match.');
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    try {
      const { error: updateErr } = await updatePassword(newPassword);
      if (updateErr) {
        setError(mapAuthError(updateErr));
        return;
      }
      setNotice('Password updated cleanly. Redirecting you to the marketplace…');
      router.push(searchParams.get('next') ?? '/');
      router.refresh();
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  if (passwordRecovery) {
    return (
      <div className="mx-auto max-w-md py-14">
        <Card className="p-8">
          <h1 className="font-display text-[34px] leading-tight text-ink">Set a new password</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Choose a strong new password for your EasyShop AI account.
          </p>
          <form onSubmit={submitNewPassword} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="newPassword" className="mb-1.5 block text-sm font-medium text-ink">
                New password
              </label>
              <input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-invalid={errorMentions(error, 'password') || undefined}
                className="h-11 w-full rounded-lg border border-line-strong px-3 text-sm text-ink outline-none transition focus:border-pine focus:ring-2 focus:ring-pine/15"
                placeholder="At least 8 characters"
              />
            </div>
            <div>
              <label htmlFor="confirmNewPassword" className="mb-1.5 block text-sm font-medium text-ink">
                Confirm password
              </label>
              <input
                id="confirmNewPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                aria-invalid={errorMentions(error, 'password') || undefined}
                className="h-11 w-full rounded-lg border border-line-strong px-3 text-sm text-ink outline-none transition focus:border-pine focus:ring-2 focus:ring-pine/15"
                placeholder="Repeat new password"
              />
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
            {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">{notice}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Saving password…' : 'Update password'}
            </Button>
            <button
              type="button"
              onClick={clearPasswordRecovery}
              className="w-full text-center text-xs font-medium text-zinc-500 hover:text-zinc-800"
            >
              Back to standard sign in
            </button>
          </form>
        </Card>
      </div>
    );
  }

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
          icon: KeyRound,
          title: 'Order tracking and seller tools',
          body: 'Live order status — and the full Seller Studio if you run a storefront.',
        },
      ]}
      chips={['Guest cart merges automatically', 'Password recovery built in']}
      form={
        <>
          <p className="text-[13px] font-medium text-pine">EasyShop AI</p>
          <h1 className="mt-2 font-display text-[34px] leading-tight text-ink">Welcome back</h1>
          <p className="mt-1.5 text-sm text-zinc-500">
            Sign in to check out, chat with stores, and manage your orders.
          </p>
          <div className="mt-6">
            <GoogleAuthButton nextPath={searchParams.get('next') ?? '/'} />
          </div>
          <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-ink">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={errorMentions(error, 'email') || undefined}
              className="h-11 w-full rounded-lg border border-line-strong px-3 text-sm text-ink outline-none transition focus:border-pine focus:ring-2 focus:ring-pine/15"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errorMentions(error, 'password') || undefined}
                className="h-11 w-full rounded-lg border border-line-strong pr-10 pl-3 text-sm text-ink outline-none transition focus:border-pine focus:ring-2 focus:ring-pine/15"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-zinc-500 hover:text-zinc-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">
              {notice}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <div className="text-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => void forgot()}
              className="text-sm font-medium text-pine hover:text-pine-strong disabled:opacity-50"
            >
              Forgot password?
            </button>
          </div>
        </form>
        <p className="mt-4 text-center text-sm text-zinc-500">
          New here?{' '}
          <Link href="/register" className="font-medium text-pine hover:text-pine-strong">
            Create an account
          </Link>
        </p>
        </>
      }
    />
  );
}
