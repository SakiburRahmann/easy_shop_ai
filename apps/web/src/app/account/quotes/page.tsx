'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { acceptMyQuote, listMyQuotes } from '@/features/commerce/quote-api';
import { useResource } from '@/features/commerce/hooks';
import {
  canAcceptQuote,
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
  // Accept flow: one quote in flight at a time; errors surface inline (keyed
  // to the quote) and a stale-state 409 (the seller changed the quote between
  // read and click) is an honest message, not a silent overwrite.
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<{ id: string; message: string } | null>(null);

  const handleAccept = async (quoteId: string) => {
    setAcceptingId(quoteId);
    setAcceptError(null);
    try {
      const updated = await acceptMyQuote(quoteId);
      if (!updated) throw new Error('The accepted quote could not be read back.');
      await reload();
    } catch (err) {
      setAcceptError({
        id: quoteId,
        message: err instanceof Error ? err.message : 'Unable to accept the quote right now.',
      });
    } finally {
      setAcceptingId(null);
    }
  };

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
                {quote.status === 'accepted' ? (
                  <p className="mt-2 text-xs text-zinc-500">You accepted this quote — the seller is notified and will follow up on the order.</p>
                ) : null}
                {canAcceptQuote(quote) ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={acceptingId === quote.id}
                      onClick={() => void handleAccept(quote.id)}
                      className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {acceptingId === quote.id ? 'Accepting…' : 'Accept quote'}
                    </button>
                    <span className="text-xs text-zinc-500">
                      Accepting locks the quoted price — the seller is notified and follows up on the order.
                    </span>
                  </div>
                ) : null}
                {acceptError && acceptError.id === quote.id ? (
                  <p className="mt-2 text-xs text-rose-700" role="alert">
                    {acceptError.message}
                  </p>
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
