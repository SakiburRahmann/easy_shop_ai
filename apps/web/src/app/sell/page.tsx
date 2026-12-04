import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Become a seller' };

/**
 * Seller onboarding landing (PRD 3.4): explains the value, then hands off to
 * the seller dashboard (Lane 4's apps/web dashboard routes).
 */
export default function SellPage() {
  return (
    <div className="py-6">
      <section className="rounded-2xl bg-gradient-to-br from-zinc-900 via-indigo-950 to-indigo-900 px-6 py-14 text-center text-white sm:px-12">
        <h1 className="mx-auto max-w-2xl text-3xl font-bold sm:text-4xl">
          Open your store. Keep it yours.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-indigo-200">
          Create multiple stores under one account, pick from agency-grade templates, customize
          every pixel in the visual editor, and let your own AI assistant handle customers.
        </p>
        <a
          href="/dashboard"
          className="mt-8 inline-block rounded-full bg-indigo-500 px-8 py-3.5 text-sm font-semibold text-white hover:bg-indigo-400"
        >
          Go to seller dashboard
        </a>
      </section>

      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            title: '13 categories',
            body: 'From fashion to food to bookable services — pick your category and subcategory when you create a store.',
          },
          {
            title: 'Sell anything',
            body: 'Physical products with shipping, instant digital downloads, or bookable services with date & time slots.',
          },
          {
            title: 'AI that works for you',
            body: 'Configure your Store AI persona, rules and FAQs. It chats with customers and hands off to you when needed.',
          },
        ].map((f) => (
          <div key={f.title} className="rounded-xl border border-zinc-200 bg-white p-6">
            <h2 className="text-base font-semibold text-zinc-900">{f.title}</h2>
            <p className="mt-2 text-sm text-zinc-600">{f.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
