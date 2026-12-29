'use client';

import { useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { useAuth } from '@/lib/auth-context';
import {
  isEmailExistsError,
  mapAuthError,
  normalizeAuthEmail,
  validateSignInInput,
  validateSignUpInput,
} from '@/lib/auth-utils';
import { Button, Field, Input } from './primitives';

export type SignInMode = 'signin' | 'signup';

/**
 * Inline sign-in / sign-up used at checkout and on account pages, so a guest
 * never loses the cart or the page they came for. Authentication is Supabase
 * Auth; the access token it stores is what `apiRequest` sends as bearer.
 */
export function SignInPanel({
  title = 'Sign in to continue',
  description,
  defaultMode = 'signin',
  headingAs = 'h3',
  onSignedIn,
}: {
  title?: string;
  description?: string;
  defaultMode?: SignInMode;
  headingAs?: 'h1' | 'h2' | 'h3';
  onSignedIn?: () => void;
}) {
  const Heading = headingAs;
  const { signIn, signUp, resetPassword } = useAuth();
  const [mode, setMode] = useState<SignInMode>(defaultMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  function switchMode(next: SignInMode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlightRef.current) return;
    setError(null);
    setNotice(null);

    const validationError =
      mode === 'signin'
        ? validateSignInInput(email, password)
        : validateSignUpInput({ email, password, confirmPassword, fullName });

    if (validationError) {
      setError(validationError);
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const result = await signIn(email, password);
        if (result.error) {
          setError(mapAuthError(result.error));
          return;
        }
        onSignedIn?.();
        return;
      }
      const result = await signUp(email, password, fullName);
      if (result.error) {
        setError(mapAuthError(result.error));
        return;
      }
      onSignedIn?.();
    } catch {
      setError('We could not reach the sign-in service. Please try again.');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleForgot() {
    if (inFlightRef.current) return;
    const cleanEmail = normalizeAuthEmail(email);
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Enter your email address first, then click "Forgot password?".');
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await resetPassword(cleanEmail);
      if (result.error) {
        setError(mapAuthError(result.error));
        return;
      }
      setNotice(`If an account exists for ${cleanEmail}, a reset link is on its way.`);
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-6">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <Heading className="font-display text-xl font-semibold tracking-tight text-zinc-900">{title}</Heading>
        <button
          type="button"
          className="link-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded text-xs font-medium text-zinc-600 hover:text-zinc-900"
          onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
        >
          {mode === 'signin' ? 'Create account' : 'Sign in instead'}
        </button>
      </div>
      {description ? <p className="mb-5 text-sm text-zinc-600">{description}</p> : null}
      <div className="mb-5">
        <GoogleAuthButton />
      </div>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {mode === 'signup' ? (
          <Field label="Full name" htmlFor={`signin-full-name-${mode}`}>
            <Input
              id={`signin-full-name-${mode}`}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </Field>
        ) : null}
        <Field label="Email" htmlFor={`signin-email-${mode}`}>
          <Input
            id={`signin-email-${mode}`}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field
          label="Password"
          htmlFor={`signin-password-${mode}`}
          hint={mode === 'signup' ? 'At least 8 characters' : undefined}
        >
          <div className="relative">
            <Input
              id={`signin-password-${mode}`}
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="focus-visible:outline-2 focus-visible:outline-accent absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-800"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        {mode === 'signup' ? (
          <Field label="Confirm password" htmlFor={`signin-confirm-${mode}`}>
            <Input
              id={`signin-confirm-${mode}`}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </Field>
        ) : null}
        {error ? (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <p>{error}</p>
            {mode === 'signup' && isEmailExistsError(error) ? (
          <button
            type="button"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded font-semibold underline underline-offset-2"
            onClick={() => switchMode('signin')}
          >
            Switch to Sign in →
          </button>
            ) : null}
          </div>
        ) : null}
        {notice ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </Button>
      </form>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
        <span>
          {mode === 'signin' ? 'New to EasyShop AI? ' : 'Already have an account? '}
          <button
            type="button"
            className="link-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded hover:text-zinc-900"
            onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
          >
            {mode === 'signin' ? 'Create an account' : 'Sign in'}
          </button>
        </span>
        {mode === 'signin' ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleForgot()}
            className="link-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded hover:text-zinc-900 disabled:opacity-50"
          >
            Forgot password?
          </button>
        ) : null}
      </div>
    </div>
  );
}
