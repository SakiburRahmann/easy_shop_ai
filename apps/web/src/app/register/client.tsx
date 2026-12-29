'use client';

import { AuthSplitLayout } from '@/components/auth-split';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Button } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import {
  errorMentions,
  isEmailExistsError,
  mapAuthError,
  normalizeAuthEmail,
  validateSignUpInput,
} from '@/lib/auth-utils';
import { Eye, EyeOff, ShieldCheck, Sparkles, Store } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

export default function RegisterPage() {
  const router = useRouter();
  const { signUp } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightRef.current) return;
    setError(null);

    const validationError = validateSignUpInput({ email, password, fullName });
    if (validationError) {
      setError(validationError);
      return;
    }

    inFlightRef.current = true;
    setBusy(true);
    try {
      const { error: signUpError } = await signUp(email, password, fullName);
      if (signUpError) {
        setError(mapAuthError(signUpError));
        return;
      }
      router.push('/');
      router.refresh();
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  const loginHref = email.trim()
    ? `/login?email=${encodeURIComponent(normalizeAuthEmail(email))}`
    : '/login';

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
          <p className="text-[13px] font-medium text-pine">EasyShop AI</p>
          <h1 className="mt-2 font-display text-[34px] leading-tight text-ink">Create your account</h1>
          <p className="mt-1.5 text-sm text-zinc-500">
            Shop the marketplace — and become a seller whenever you like.
          </p>
          <div className="mt-6">
            <GoogleAuthButton label="Sign up with Google" nextPath="/" />
          </div>
          <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="fullName" className="mb-1.5 block text-sm font-medium text-ink">
              Full name
            </label>
            <input
              id="fullName"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              aria-invalid={errorMentions(error, 'name') || undefined}
              className="h-11 w-full rounded-lg border border-line-strong px-3 text-sm text-ink outline-none transition focus:border-pine focus:ring-2 focus:ring-pine/15"
              placeholder="Alex Chen"
            />
          </div>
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
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errorMentions(error, 'password') || undefined}
                aria-describedby="password-hint"
                className="h-11 w-full rounded-lg border border-line-strong pr-10 pl-3 text-sm text-ink outline-none transition focus:border-pine focus:ring-2 focus:ring-pine/15"
                placeholder="At least 8 characters"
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
            <p id="password-hint" className="mt-1 text-xs text-zinc-500">Use at least 8 characters.</p>
          </div>
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              <p>{error}</p>
              {isEmailExistsError(error) && (
                <Link
                  href={loginHref}
                  className="mt-1 inline-block font-semibold text-accent-strong underline underline-offset-2"
                >
                  Sign in with this email instead →
                </Link>
              )}
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? 'Creating account…' : 'Create account'}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-zinc-500">
          Already have an account?{' '}
          <Link href={loginHref} className="font-medium text-pine hover:text-pine-strong">
            Sign in
          </Link>
        </p>
        </>
      }
    />
  );
}
