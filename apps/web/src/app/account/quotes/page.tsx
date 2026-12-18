'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import {
  acceptMyQuote,
  convertQuoteToOrder,
  listMyQuotes,
  newQuoteOrderIdempotencyKey,
} from '@/features/commerce/quote-api';
import { useResource } from '@/features/commerce/hooks';
import {
  canAcceptQuote,
  canConvertQuote,
  describeQuoteRequest,
  describeQuoteResponse,
  quoteStatusLabel,
  quoteStatusTone,
  quoteSubmittedAt,
  type MyQuoteDTO,
} from '@/features/commerce/quote-view';
import { AddressForm } from '@/features/commerce/components/address-form';
import type { Address } from '@/features/commerce/checkout-rules';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Badge, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';
import { formatMoney } from '@/features/commerce/format';

const PAYMENT_OPTIONS = [
  { value: 'cod', label: 'Cash on delivery' },
  { value: 'simulated_card', label: 'Card — simulated payment, no real charge' },
] as const;

type PaymentMethod = (typeof PAYMENT_OPTIONS)[number]['value'];

/**
 * The place-order panel behind an accepted quote. One idempotency key is
 * minted when the panel opens and reused across retries of that attempt
 * (nulled after a failure, exactly like checkout) so a double-click or a
 * network retry can never create two orders for the same quote.
 */
function QuoteOrderPanel({
  quote,
  onConverted,
}: {
  quote: MyQuoteDTO;
  onConverted: () => Promise<void>;
}) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [placing, setPlacing] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  if (!idempotencyKeyRef.current) idempotencyKeyRef.current = newQuoteOrderIdempotencyKey();

  const needsAddress = quote.productFulfillment === 'physical';
  const currency = quote.storeCurrency;
  const subtotalLine =
    quote.quotedUnitPriceCents !== null
      ? formatMoney(quote.quotedUnitPriceCents * quote.quantity, currency)
      : null;

  const placeOrder = async (address: Address | null) => {
    const key = idempotencyKeyRef.current;
    if (!key) return;
    setPlacing(true);
    setPanelError(null);
    // Optional address fields are included only when present — the wire
    // record carries no undefined holes.
    const shippingAddress: Record<string, string> | undefined = address
      ? Object.fromEntries(
          Object.entries({
            label: address.label,
            recipientName: address.recipientName,
            phone: address.phone,
            line1: address.line1,
            line2: address.line2,
            city: address.city,
            state: address.state,
            postalCode: address.postalCode,
            country: address.country,
          }).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        )
      : undefined;
    try {
      await convertQuoteToOrder(quote.id, {
        idempotencyKey: key,
        paymentMethod,
        shippingAddress,
      });
      await onConverted();
    } catch (err) {
      // A failed attempt gets a fresh key on retry — same discipline as checkout.
      idempotencyKeyRef.current = newQuoteOrderIdempotencyKey();
      if (!needsAddress) {
        setPanelError(err instanceof Error ? err.message : 'Unable to place the order right now.');
      }
      throw err instanceof Error ? err : new Error('Unable to place the order right now.');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-4" data-testid="quote-order-panel">
      <div>
        <p className="text-sm font-medium text-zinc-950">Place this order at the quoted price</p>
        {subtotalLine ? (
          <p className="mt-0.5 text-xs text-zinc-600">
            Subtotal {subtotalLine} at the quoted price — shipping and tax follow the store&apos;s
            standard rates and are shown on the order.
          </p>
        ) : null}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-zinc-700">Payment</legend>
        {PAYMENT_OPTIONS.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm text-zinc-700">
            <input
              type="radio"
              name={`quote-payment-${quote.id}`}
              className="h-4 w-4 accent-ink"
              value={option.value}
              checked={paymentMethod === option.value}
              onChange={() => setPaymentMethod(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      {needsAddress ? (
        <AddressForm
          showDefaultToggle={false}
          submitLabel={placing ? 'Placing order…' : 'Place order'}
          onSubmit={async (address) => {
            await placeOrder(address);
          }}
        />
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            disabled={placing}
            onClick={() => void placeOrder(null).catch(() => undefined)}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {placing ? 'Placing order…' : 'Place order'}
          </button>
          {panelError ? (
            <p className="text-xs text-rose-700" role="alert">
              {panelError}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function QuotesView() {
  const { data, loading, error, reload } = useResource(listMyQuotes, []);
  const quotes = data ?? [];
  // Accept flow: one quote in flight at a time; errors surface inline (keyed
  // to the quote) and a stale-state 409 (the seller changed the quote between
  // read and click) is an honest message, not a silent overwrite.
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<{ id: string; message: string } | null>(null);
  // Conversion flow: the place-order panel opens one quote at a time.
  const [panelId, setPanelId] = useState<string | null>(null);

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
                {quote.status === 'converted' ? (
                  <p className="mt-2 text-xs text-zinc-500">
                    You turned this quote into an order at the quoted price — track it in{' '}
                    <Link href="/orders" className="font-medium text-zinc-700 underline">
                      Your orders
                    </Link>
                    .
                  </p>
                ) : null}
                {quote.status === 'accepted' && !canConvertQuote(quote) ? (
                  <p className="mt-2 text-xs text-zinc-500">
                    You accepted this quote, but its product is no longer available — it cannot be
                    converted into an order. The seller has been notified and can follow up with you.
                  </p>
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
                      Accepting locks the quoted price — then you can place the order right here.
                    </span>
                  </div>
                ) : null}
                {canConvertQuote(quote) ? (
                  panelId === quote.id ? (
                    <QuoteOrderPanel quote={quote} onConverted={reload} />
                  ) : (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setPanelId(quote.id)}
                        className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white cursor-pointer"
                      >
                        Place order at quoted price
                      </button>
                    </div>
                  )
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
