import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Become a seller' };

/**
 * Seller onboarding landing (PRD 3.4): editorial storefront overview handing off
 * to the Seller Studio workspace.
 */
export default function SellPage() {
  return (
    <div className="space-y-12 py-8">
      <section className="rounded-lg border border-[#E4E2DC] bg-white px-6 py-12 sm:px-12 sm:py-16">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-[#14533C]">
              For independent merchants &amp; studios
            </p>
            <h1 className="font-display mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-stone-950 sm:text-5xl sm:leading-[1.08]">
              Open a storefront that feels genuinely yours.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
              Run multiple stores from one workspace, publish custom multi-page storefronts with the
              visual editor, and connect a Store AI concierge trained on your actual catalog and
              policies.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/seller"
                className="inline-flex h-11 items-center rounded-md bg-stone-950 px-6 text-sm font-medium text-white transition hover:bg-stone-800 whitespace-nowrap"
              >
                Open Seller Studio
              </Link>
              <Link
                href="/stores"
                className="text-sm font-medium text-stone-700 underline-offset-4 hover:text-stone-950 hover:underline whitespace-nowrap"
              >
                Browse live storefronts →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-lg border border-[#E4E2DC] bg-[#F8F7F4]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/marketplace-hero.jpg"
                alt="Independent brands selling electronics, ceramics, and textiles on EasyShop"
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="flex items-center justify-between border-t border-[#E4E2DC] bg-white px-4 py-3 text-xs text-stone-600">
                <span>13 merchant categories</span>
                <span className="font-tabular font-medium text-stone-900">0% listing fee to start</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label="Merchant capabilities"
        className="grid grid-cols-1 divide-y divide-[#E4E2DC] rounded-lg border border-[#E4E2DC] bg-white md:grid-cols-3 md:divide-x md:divide-y-0"
      >
        {[
          {
            index: '01.',
            title: 'Physical, digital & bookable catalogs',
            body: 'List shipped inventory with variants, instant digital files, or appointment-based services with real date and time slots alongside wholesale price tiers.',
          },
          {
            index: '02.',
            title: 'Draft-to-publish visual studio',
            body: 'Compose multi-page storefronts from structured editorial sections, tune typography and palette tokens, and preview safely before publishing live.',
          },
          {
            index: '03.',
            title: 'Catalog-grounded Store AI',
            body: 'Configure your store persona, shipping rules, and FAQs. Buyers get grounded product recommendations and seamless handoff to your live inbox.',
          },
        ].map((item) => (
          <div key={item.index} className="p-7 sm:p-8">
            <p className="font-mono text-xs font-medium text-stone-400">{item.index}</p>
            <h2 className="font-display mt-2 text-lg font-semibold text-stone-950">{item.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">{item.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
