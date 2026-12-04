import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 text-stone-600">The page or storefront you are looking for does not exist.</p>
      <Link href="/" className="mt-6 inline-block rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-white">
        Back to Marketplace
      </Link>
    </main>
  );
}
