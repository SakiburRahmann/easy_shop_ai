import type { Metadata } from 'next';
import Link from 'next/link';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';

export const metadata: Metadata = { title: 'Become a seller' };

/**
 * Seller onboarding landing (PRD 3.4): explains the value, then hands off to
 * the seller dashboard.
 */
export default function SellPage() {
  return (
    <div className="py-8">
      <section className="rounded-lg border border-zinc-200 bg-ink px-6 py-14 text-center text-white sm:px-12">
        <h1 className="mx-auto max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-4xl [text-wrap:balance]">
          Open your store. Keep it yours.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-zinc-300">
          Create multiple stores under one account, pick from curated storefront templates, customize
          every section in the visual editor, and let your Store AI assistant answer customers.
        </p>
        <Link
          href="/seller"
          className="mt-8 inline-flex h-11 items-center justify-center rounded-lg bg-accent px-7 text-sm font-semibold text-white transition-colors hover:bg-accent-strong whitespace-nowrap"
        >
          Go to seller dashboard
        </Link>
      </section>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            title: `${BUSINESS_TAXONOMY.length} business categories`,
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
          <div key={f.title} className="rounded-lg border border-zinc-200 bg-white p-6">
            <h2 className="text-base font-semibold text-zinc-900">{f.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">{f.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
