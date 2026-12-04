'use client';

/** Global error boundary (PRD 5.5): explicit, recoverable error UI. */

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <h1 className="text-2xl font-bold text-zinc-900">Something went wrong</h1>
      <p className="mt-2 text-sm text-zinc-500">
        An unexpected error occurred. It has been noted — please try again.
      </p>
      <p className="mt-1 text-xs text-zinc-400">{error.message}</p>
      <button
        onClick={reset}
        className="mt-6 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
      >
        Try again
      </button>
    </div>
  );
}
