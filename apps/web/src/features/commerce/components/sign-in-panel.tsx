'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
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
  onSignedIn,
}: {
  title?: string;
  description?: string;
  defaultMode?: SignInMode;
  onSignedIn?: () => void;
}) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<SignInMode>(defaultMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationNeeded, setConfirmationNeeded] = useState(false);

  function switchMode(next: SignInMode) {
    setMode(next);
    setError(null);
    setConfirmationNeeded(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Use a password with at least 6 characters.');
      return;
    }
    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (mode === 'signup' && password !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const result = await signIn(email.trim(), password);
        if (result.error) {
          setError(result.error);
          return;
        }
        onSignedIn?.();
        return;
      }
      const result = await signUp(email.trim(), password, fullName.trim());
      if (result.error) {
        setError(result.error);
        return;
      }
      // With email confirmation enabled Supabase creates the account without a
      // session; say so instead of pretending the shopper is signed in.
      const { data } = await getSupabaseClient().auth.getSession();
      if (!data.session) {
        setConfirmationNeeded(true);
        return;
      }
      onSignedIn?.();
    } catch {
      setError('We could not reach the sign-in service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmationNeeded) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
        <h3 className="mt-3 font-serif text-xl text-stone-950">Check your inbox</h3>
        <p className="mt-2 text-sm text-stone-600">
          We sent a confirmation link to {email.trim()}. Open it to activate your account; your cart is saved and will be
          waiting here.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-6">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h3 className="font-serif text-xl text-stone-950">{title}</h3>
        <button
          type="button"
          className="text-xs font-medium text-stone-600 underline-offset-4 hover:text-stone-950 hover:underline"
          onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
        >
          {mode === 'signin' ? 'Create account' : 'Sign in instead'}
        </button>
      </div>
      {description ? <p className="mb-5 text-sm text-stone-600">{description}</p> : null}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {mode === 'signup' ? (
          <Field label="Full name" htmlFor={`signin-full-name-${mode}`}>
            <Input id={`signin-full-name-${mode}`} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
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
        <Field label="Password" htmlFor={`signin-password-${mode}`}>
          <Input
            id={`signin-password-${mode}`}
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {mode === 'signup' ? (
          <Field label="Confirm password" htmlFor={`signin-confirm-${mode}`}>
            <Input
              id={`signin-confirm-${mode}`}
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </Field>
        ) : null}
        {error ? (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </Button>
      </form>
      <p className="mt-4 text-xs text-stone-500">
        {mode === 'signin' ? 'New to EasyShop AI? ' : 'Already have an account? '}
        <button
          type="button"
          className="underline underline-offset-4 hover:text-stone-900"
          onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
        >
          {mode === 'signin' ? 'Create an account' : 'Sign in'}
        </button>
      </p>
    </div>
  );
}
