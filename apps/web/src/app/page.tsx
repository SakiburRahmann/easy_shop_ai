import { BUSINESS_TAXONOMY } from '@easyshop/shared';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">EasyShop AI</h1>
      <p className="mt-3 text-stone-600">
        Unified Marketplace, Multi-Shop Seller Dashboard, Visual Website Studio &amp; Agentic AI ({BUSINESS_TAXONOMY.length} business verticals).
      </p>
    </main>
  );
}
