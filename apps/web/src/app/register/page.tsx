'use client';

import { Button, Card } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function RegisterPage() {
  const router = useRouter();
  const { signUp, resetPassword } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingEmail, setExistingEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function sendReset(address: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: resetError } = await resetPassword(address.trim());
    setBusy(false);
    if (resetError) {
      setError(
        `Could not send the reset email: ${resetError}. You can also sign in with the password you already have.`
      );
      return;
    }
    setNotice(
      `If an account exists for ${address.trim()}, a password reset link is on its way. Check your inbox (and spam) — it can take a few minutes.`
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setExistingEmail(null);
    const { error: signUpError, code } = await signUp(email.trim(), password, fullName.trim());
    if (signUpError) {
      if (code === 'EMAIL_EXISTS') {
        // Not a dead end: the email is registered, so guide the user to the
        // two working paths instead of a generic error line.
        setExistingEmail(email.trim());
        setNotice(null);
        setBusy(false);
        return;
      }
      setError(signUpError);
      setBusy(false);
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-md py-14">
      <Card className="p-8">
        <h1 className="text-2xl font-bold text-zinc-900">Create your account</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Shop the marketplace — and become a seller whenever you like.
        </p>
        {existingEmail ? (
          <div className="mt-6 space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm text-zinc-800">
              <span className="font-semibold">{existingEmail}</span> already has an account, so you
              can sign in directly — no need to create a new one.
            </p>
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => router.push(`/login?email=${encodeURIComponent(existingEmail)}`)}
                size="md"
                className="w-full"
              >
                Sign in with this email
              </Button>
              <Button
                variant="outline"
                onClick={() => void sendReset(existingEmail)}
                size="md"
                className="w-full"
                disabled={busy}
              >
                {busy ? 'Sending…' : 'Email me a password reset link'}
              </Button>
            </div>
            <button
              type="button"
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
              onClick={() => {
                setExistingEmail(null);
                setError(null);
                setNotice(null);
              }}
            >
              Use a different email instead
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="fullName" className="mb-1.5 block text-sm font-medium text-zinc-700">
                Full name
              </label>
              <input
                id="fullName"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-11 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
                placeholder="Alex Chen"
              />
            </div>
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
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
                placeholder="At least 8 characters"
              />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {notice && <p className="text-sm text-emerald-700">{notice}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Creating account…' : 'Create account'}
            </Button>
            <p className="text-center text-sm text-zinc-500">
              Already have an account?{' '}
              <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-700">
                Sign in
              </Link>
            </p>
          </form>
        )}
      </Card>
    </div>
  );
}
