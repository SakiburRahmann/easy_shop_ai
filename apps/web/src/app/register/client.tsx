'use client';

import { Button, Card } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import {
  errorMentions,
  isEmailExistsError,
  mapAuthError,
  normalizeAuthEmail,
  validateSignUpInput,
} from '@/lib/auth-utils';
import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

const INPUT_CLASS =
  'h-11 w-full rounded-md border border-[#dcdad2] bg-white px-3 text-sm text-[#141413] placeholder:text-stone-400 outline-none transition focus:border-[#141413] focus:ring-2 focus:ring-[#141413]/15';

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
    <div className="mx-auto max-w-md py-12 sm:py-16">
      <Card className="p-7 sm:p-9">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-[#14533C] uppercase">
          Join EasyShop
        </p>
        <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#141413]">
          Create your account
        </h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Shop independent brands in one bag — and open your own storefront whenever you&apos;re ready.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="fullName" className="mb-1.5 block text-sm font-medium text-[#141413]">
              Full name
            </label>
            <input
              id="fullName"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              aria-invalid={errorMentions(error, 'name') || undefined}
              className={INPUT_CLASS}
              placeholder="Alex Chen"
            />
          </div>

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
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errorMentions(error, 'password') || undefined}
                aria-describedby="password-hint"
                className={`${INPUT_CLASS} pr-10`}
                placeholder="At least 8 characters"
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
            <p id="password-hint" className="mt-1.5 text-xs text-stone-500">
              Use at least 8 characters.
            </p>
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              <p>{error}</p>
              {isEmailExistsError(error) && (
                <Link
                  href={loginHref}
                  className="mt-1 inline-block font-semibold text-[#14533C] underline underline-offset-2"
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

        <p className="mt-6 border-t border-[#e4e2dc] pt-5 text-center text-sm text-stone-600">
          Already have an account?{' '}
          <Link href={loginHref} className="font-semibold text-[#141413] underline underline-offset-4 hover:text-[#14533C]">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
