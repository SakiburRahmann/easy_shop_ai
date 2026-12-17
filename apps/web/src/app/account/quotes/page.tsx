'use client';

import Link from 'next/link';
import { FileText } from 'lucide-react';
import { listMyQuotes } from '@/features/commerce/quote-api';
import { useResource } from '@/features/commerce/hooks';
import {
  describeQuoteRequest,
  describeQuoteResponse,
  quoteStatusLabel,
  quoteStatusTone,
  quoteSubmittedAt,
} from '@/features/commerce/quote-view';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Badge, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

function QuotesView() {
  const { data, loading, error, reload } = useResource(listMyQuotes, []);
  const quotes = data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Wholesale quotes"
        description="Quote requests you sent from product pages, and the seller's response to each."
      />
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={3} /> : null}
      {!loading && quotes.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No wholesale quote requests yet"
          description="Use “Request a quote” on a product page and the seller's answer will show up here."
          action={
            <Link href="/stores" className="rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white">
              Browse stores
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {quotes.map((quote) => {
            const productHref = quote.productSlug ? `/product/${quote.productSlug}` : null;
            const submittedAt = quoteSubmittedAt(quote);
            const responseLine = describeQuoteResponse(quote, quote.storeCurrency);
            return (
              <li key={quote.id} className="card-lift rounded-lg border border-zinc-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    {productHref ? (
                      <Link href={productHref} className="font-display text-lg text-zinc-950 hover:underline">
                        {quote.productTitle ?? 'Product quote'}
                      </Link>
                    ) : (
                      <h3 className="font-display text-lg text-zinc-950">{quote.productTitle ?? 'Product quote'}</h3>
                    )}
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {quote.storeName ?? 'Store unavailable'}
                      {submittedAt ? ` · requested ${submittedAt}` : ''}
                    </p>
                  </div>
                  <Badge tone={quoteStatusTone(quote.status)}>{quoteStatusLabel(quote.status)}</Badge>
                </div>

                <p className="mt-3 text-sm text-zinc-700">
                  {describeQuoteRequest(quote, quote.storeCurrency)}
                </p>
                {responseLine ? (
                  <p className="mt-1 text-sm font-medium text-zinc-950">Seller's quote: {responseLine}</p>
                ) : null}
                {quote.sellerResponse ? (
                  <p className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">{quote.sellerResponse}</p>
                ) : null}
                {quote.notes ? (
                  <p className="mt-2 text-xs text-zinc-500">Your note: {quote.notes}</p>
                ) : null}
                {quote.status === 'requested' ? (
                  <p className="mt-2 text-xs text-zinc-500">The seller has not responded yet.</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function MyQuotesPage() {
  return (
    <CommercePage>
      <RequireSignedIn title="Sign in to see your wholesale quotes">
        <QuotesView />
      </RequireSignedIn>
    </CommercePage>
  );
}
