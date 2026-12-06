'use client';

/**
 * Sign-in page. After successful sign-in the guest cart merges server-side
 * (handled by the shared auth-context), then redirect to `next` or homepage.
 * Also handles Supabase `PASSWORD_RECOVERY` callback sessions cleanly.
 */
import { Button, Card } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import {
  errorMentions,
  mapAuthError,
  normalizeAuthEmail,
  validateSignInInput,
} from '@/lib/auth-utils';
import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

const INPUT_CLASS =
  'h-11 w-full rounded-md border border-[#dcdad2] bg-white px-3 text-sm text-[#141413] placeholder:text-stone-400 outline-none transition focus:border-[#141413] focus:ring-2 focus:ring-[#141413]/15';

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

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
      <div className="mx-auto max-w-md py-12 sm:py-16">
        <Card className="p-7 sm:p-9">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#14533C] uppercase">
            Account Security
          </p>
          <h1 className="mt-2 font-display text-2xl font-medium tracking-tight text-[#141413]">
            Set a new password
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Choose a strong new password for your EasyShop account.
          </p>

          <form onSubmit={submitNewPassword} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="newPassword" className="mb-1.5 block text-sm font-medium text-[#141413]">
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
                className={INPUT_CLASS}
                placeholder="At least 8 characters"
              />
            </div>

            <div>
              <label htmlFor="confirmNewPassword" className="mb-1.5 block text-sm font-medium text-[#141413]">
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
                className={INPUT_CLASS}
                placeholder="Repeat new password"
              />
            </div>

            {error && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-[#14533C]" role="status">
                {notice}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Saving password…' : 'Update password'}
            </Button>

            <button
              type="button"
              onClick={clearPasswordRecovery}
              className="w-full text-center text-xs font-medium text-stone-500 hover:text-[#141413]"
            >
              Back to standard sign in
            </button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-12 sm:py-16">
      <Card className="p-7 sm:p-9">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-[#14533C] uppercase">
          Member Access
        </p>
        <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#141413]">
          Welcome back
        </h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Sign in to check out, message independent stores, and track your orders.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#141413]">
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
              className={INPUT_CLASS}
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#141413]">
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
                className={`${INPUT_CLASS} pr-10`}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-400 hover:text-[#141413]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-[#14533C]" role="status">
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
              className="text-sm font-medium text-[#14533C] underline-offset-4 hover:underline disabled:opacity-50"
            >
              Forgot password?
            </button>
          </div>
        </form>

        <p className="mt-6 border-t border-[#e4e2dc] pt-5 text-center text-sm text-stone-600">
          New to EasyShop?{' '}
          <Link href="/register" className="font-semibold text-[#141413] underline underline-offset-4 hover:text-[#14533C]">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}
