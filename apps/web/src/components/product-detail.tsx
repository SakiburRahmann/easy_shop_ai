'use client';

/**
 * Product Detail Page client section (PRD 3.1): gallery, variants, wholesale
 * tiers, stock, description, reviews, Q&A, wishlist, quote request, add to
 * cart / buy now, and the mandatory "Visit Store" storefront link.
 *
 * NOTE: Review/QA shapes are local until Lane 2 lands the marketplace routes —
 * fields mirror the DB columns so the migration to shared DTOs is mechanical.
 */

import { Badge, Button, Card, EmptyState, StarRating } from '@/components/ui';
import { useCart } from '@/lib/cart-context';
import { useAuth } from '@/lib/auth-context';
import { apiDelete, apiPost } from '@/lib/api-client';
import { cx, formatCents, formatDate, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export interface PdpReview {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  customerName?: string;
  createdAt: string;
}

export interface PdpQuestion {
  id: string;
  question: string;
  answer: string | null;
  answeredByAi?: boolean;
  askedByName?: string;
  createdAt: string;
}

export interface PdpPayload {
  store: { id: string; slug: string; name: string; ratingAvg: number; ratingCount: number } | null;
  variants: NonNullable<ProductDTO['variants']>;
  reviews: PdpReview[];
  questions: PdpQuestion[];
  crossSell: ProductDTO[];
}

export function ProductDetail({
  product,
  payload,
}: {
  product: ProductDTO;
  payload: PdpPayload;
}) {
  const router = useRouter();
  const { addItem } = useCart();
  const { user, profile } = useAuth();
  const [activeImage, setActiveImage] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    payload.variants.find((v) => v.isDefault)?.id ?? payload.variants[0]?.id ?? null,
  );
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [tab, setTab] = useState<'description' | 'reviews' | 'qa'>('description');
  const [wishlisted, setWishlisted] = useState(false);
  const [slot, setSlot] = useState<{ date?: string; startTime: string; endTime: string } | null>(
    null,
  );

  const selectedVariant = payload.variants.find((v) => v.id === selectedVariantId) ?? null;
  const effectivePriceCents = selectedVariant ? selectedVariant.priceCents : product.priceCents;

  function effectiveUnitPriceCents(): number {
    // Wholesale tiers: best tier for current quantity (PRD 3.1 bulk pricing).
    const tiers = [...product.wholesaleTiers].sort((a, b) => b.minQty - a.minQty);
    const tier = tiers.find((t) => quantity >= t.minQty);
    return tier ? tier.unitPriceCents : effectivePriceCents;
  }

  async function addToCart(buyNow = false) {
    await addItem({
      productId: product.id,
      variantId: selectedVariantId,
      quantity,
      serviceSlot:
        product.fulfillmentType === 'service' && slot ? { ...slot, available: true } : null,
    });
    setAdded(true);
    if (buyNow) router.push('/checkout');
  }

  async function toggleWishlist() {
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
      return;
    }
    setWishlisted((w) => !w);
    try {
      if (wishlisted) {
        await apiDelete(`/me/wishlist/${product.id}`);
      } else {
        await apiPost(`/me/wishlist/${product.id}`);
      }
    } catch {
      setWishlisted((w) => !w); // revert on failure — explicit, no silent loss
    }
  }

  const gallery = product.images.length ? product.images : [];

  return (
    <div className="space-y-8">
      <nav className="text-sm text-zinc-500" aria-label="Breadcrumb">
        <Link href="/search" className="hover:text-zinc-800">
          Marketplace
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/search?categoryId=${product.categoryId}`} className="hover:text-zinc-800">
          {product.categoryId}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-zinc-800">{product.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Gallery */}
        <div>
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
            {gallery[activeImage] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={gallery[activeImage]}
                alt={product.title}
                className="aspect-square w-full object-cover"
              />
            ) : (
              <div
                className={cx(
                  'flex aspect-square w-full items-center justify-center bg-gradient-to-br text-3xl font-bold text-white',
                  gradientFor(product.id),
                )}
              >
                {product.title}
              </div>
            )}
          </div>
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-2">
              {gallery.map((url, i) => (
                <button
                  key={url}
                  onClick={() => setActiveImage(i)}
                  className={cx(
                    'h-16 w-16 overflow-hidden rounded-lg border-2',
                    i === activeImage ? 'border-indigo-600' : 'border-transparent',
                  )}
                  aria-label={`View image ${i + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`${product.title} ${i + 1}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Buy box */}
        <div>
          <div className="flex items-center gap-2">
            {product.fulfillmentType !== 'physical' && (
              <Badge tone="indigo">{fulfillmentLabel(product.fulfillmentType)}</Badge>
            )}
            {product.stockQty === 0 && <Badge tone="red">Out of stock</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-bold text-zinc-900 sm:text-3xl">{product.title}</h1>
          {product.subtitle && <p className="mt-1 text-sm text-zinc-500">{product.subtitle}</p>}
          <div className="mt-2 flex items-center gap-2">
            <StarRating rating={product.ratingAvg} size="md" />
            <span className="text-sm text-zinc-500">
              {product.ratingAvg.toFixed(1)} ({product.ratingCount} ratings)
            </span>
          </div>

          {/* Mandatory storefront link (PRD 3.1 PDP) */}
          {payload.store && (
            <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3">
              <p className="text-sm text-zinc-600">Sold by</p>
              <Link
                href={`/storefront/${payload.store.slug}`}
                className="mt-1 inline-flex items-center gap-1.5 text-base font-semibold text-indigo-700 hover:text-indigo-800"
              >
                Visit Store: {payload.store.name}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M17 7H8m9 0v9" />
                </svg>
              </Link>
            </div>
          )}

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-3xl font-bold text-zinc-900">
              {formatCents(effectiveUnitPriceCents(), product.storeId ? 'USD' : 'USD')}
            </span>
            {product.compareAtPriceCents !== null &&
              product.compareAtPriceCents > product.priceCents && (
                <span className="text-lg text-zinc-400 line-through">
                  {formatCents(product.compareAtPriceCents)}
                </span>
              )}
          </div>

          {/* Wholesale tier table (PRD 3.1) */}
          {product.wholesaleTiers.length > 0 && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-xs font-semibold text-emerald-800">Bulk / wholesale pricing</p>
              <ul className="mt-1.5 space-y-1 text-sm text-emerald-900">
                {product.wholesaleTiers
                  .slice()
                  .sort((a, b) => a.minQty - b.minQty)
                  .map((t) => (
                    <li key={t.minQty}>
                      Buy {t.minQty}+ for {formatCents(t.unitPriceCents)} each
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {/* Variants — flat DTO with options record; render option keys as groups */}
          {payload.variants.length > 0 && <VariantGroups variants={payload.variants} selectedId={selectedVariantId} onSelect={setSelectedVariantId} />}

          {/* Service slot selection at checkout (PRD 3.1) */}
          {product.fulfillmentType === 'service' && product.serviceSlots.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-sm font-medium text-zinc-700">Choose a date & time</p>
              <div className="flex flex-wrap gap-2">
                {product.serviceSlots
                  .filter((s) => s.available)
                  .map((s) => {
                    const value = `${s.date ?? ''} ${s.startTime}`;
                    const selected = slot?.startTime === s.startTime && (slot?.date ?? '') === (s.date ?? '');
                    return (
                      <button
                        key={value}
                        onClick={() => setSlot({ date: s.date, startTime: s.startTime, endTime: s.endTime })}
                        className={cx(
                          'rounded-lg border px-3 py-1.5 text-sm',
                          selected
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400',
                        )}
                      >
                        {s.date ? formatDate(s.date) : ''} · {s.startTime}–{s.endTime}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Quantity + actions */}
          <div className="mt-5 flex items-center gap-3">
            <div className="flex items-center rounded-lg border border-zinc-300">
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2 text-lg text-zinc-500 hover:text-zinc-900"
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span className="w-10 text-center text-sm font-medium">{quantity}</span>
              <button
                onClick={() =>
                  setQuantity((q) =>
                    Math.min(product.trackInventory ? product.stockQty || 99 : 99, q + 1),
                  )
                }
                className="px-3 py-2 text-lg text-zinc-500 hover:text-zinc-900"
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>
            {product.fulfillmentType === 'physical' && (
              <span className="text-sm text-zinc-500">
                {product.stockQty > 0 ? `${product.stockQty} in stock` : 'Currently unavailable'}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              size="lg"
              className="flex-1"
              disabled={product.stockQty === 0}
              onClick={() => void addToCart(false)}
            >
              {added ? 'Added ✓ — Add again' : 'Add to cart'}
            </Button>
            <Button
              size="lg"
              variant="secondary"
              className="flex-1"
              disabled={product.stockQty === 0}
              onClick={() => void addToCart(true)}
            >
              Buy now
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap gap-3">
            <button
              onClick={() => void toggleWishlist()}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium',
                wishlisted
                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                  : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50',
              )}
            >
              {wishlisted ? '♥ Saved' : '♡ Save for later'}
            </button>
            <button
              onClick={() => {
                const key = 'esai_compare_v1';
                let ids: string[] = [];
                try {
                  ids = JSON.parse(window.localStorage.getItem(key) ?? '[]') as string[];
                  if (!Array.isArray(ids)) ids = [];
                } catch {
                  ids = [];
                }
                if (!ids.includes(product.id)) ids = [...ids, product.id].slice(-4);
                window.localStorage.setItem(key, JSON.stringify(ids));
                window.dispatchEvent(new Event('esai:compare-changed'));
                router.push('/compare');
              }}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50"
            >
              ⇄ Compare
            </button>
            {/* B2B quote request (PRD 3.1, wholesale listings) */}
            {product.wholesaleTiers.length > 0 && (
              <button
                onClick={() => {
                  if (!user) router.push('/login');
                  else
                    void apiPost('/quotes', {
                      storeId: product.storeId,
                      productId: product.id,
                      quantity,
                      message: `Quote request for ${product.title} × ${quantity}`,
                    });
                }}
                disabled={!profile}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
                title={profile ? 'Request a wholesale quote' : 'Sign in to request a quote'}
              >
                Request a quote
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs: description / reviews / Q&A */}
      <Card>
        <div className="border-b border-zinc-200 px-6">
          <div className="flex gap-6" role="tablist">
            {(
              [
                ['description', 'Description'],
                ['reviews', `Reviews (${payload.reviews.length})`],
                ['qa', `Q&A (${payload.questions.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cx(
                  '-mb-px border-b-2 py-4 text-sm font-medium',
                  tab === key
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="px-6 py-5">
          {tab === 'description' && (
            <div className="text-sm leading-6 text-zinc-700">
              <p className="whitespace-pre-wrap">{product.description}</p>
              {Object.keys(product.specs).length > 0 && (
                <table className="mt-4 w-full max-w-md border-collapse text-sm">
                  <tbody>
                    {Object.entries(product.specs).map(([k, v]) => (
                      <tr key={k} className="border-b border-zinc-200">
                        <td className="py-1.5 pr-4 font-medium text-zinc-600">{k}</td>
                        <td className="py-1.5 text-zinc-800">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          {tab === 'reviews' &&
            (payload.reviews.length === 0 ? (
              <EmptyState
                title="No reviews yet"
                description="Be the first to review this product after purchase."
              />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {payload.reviews.map((r) => (
                  <li key={r.id} className="py-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-zinc-900">
                        {r.customerName ?? 'Verified buyer'}
                      </span>
                      <span className="text-xs text-zinc-400">{formatDate(r.createdAt)}</span>
                    </div>
                    <StarRating rating={r.rating} />
                    {r.title && <p className="mt-1 text-sm font-medium text-zinc-800">{r.title}</p>}
                    <p className="mt-1 text-sm text-zinc-600">{r.body}</p>
                  </li>
                ))}
              </ul>
            ))}
          {tab === 'qa' &&
            (payload.questions.length === 0 ? (
              <EmptyState
                title="No questions yet"
                description="Ask a question — the store's AI assistant or the seller will answer it here."
              />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {payload.questions.map((q) => (
                  <li key={q.id} className="py-4">
                    <p className="text-sm font-medium text-zinc-900">Q: {q.question}</p>
                    {q.answer ? (
                      <p className="mt-1.5 text-sm text-zinc-600">
                        <Badge tone={q.answeredByAi ? 'indigo' : 'green'} className="mr-2">
                          {q.answeredByAi ? 'Store AI' : 'Seller'}
                        </Badge>
                        {q.answer}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-sm italic text-zinc-400">Awaiting answer…</p>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </Card>
    </div>
  );
}

/** Render variant option keys (e.g. Size, Color) as selector groups. */
function VariantGroups({
  variants,
  selectedId,
  onSelect,
}: {
  variants: NonNullable<ProductDTO['variants']>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  // Group by the first option key(s) so a "Size" + "Color" combo selects a variant.
  const keys = [...new Set(variants.flatMap((v) => Object.keys(v.options)))];
  if (keys.length === 0) return null;
  return (
    <div className="mt-4 space-y-3">
      {keys.map((key) => {
        const values = [...new Set(variants.map((v) => v.options[key]).filter(Boolean))];
        const selectedValue = variants.find((v) => v.id === selectedId)?.options[key];
        return (
          <div key={key}>
            <p className="mb-1.5 text-sm font-medium text-zinc-700">{key}</p>
            <div className="flex flex-wrap gap-2">
              {values.map((value) => {
                // Find a variant matching this value and all other selected dims.
                const candidate =
                  variants.find((v) => v.options[key] === value && v.stockQty > 0) ??
                  variants.find((v) => v.options[key] === value);
                const isChosen = selectedValue === value;
                return (
                  <button
                    key={value}
                    onClick={() => candidate && onSelect(candidate.id)}
                    disabled={!candidate || candidate.stockQty === 0}
                    className={cx(
                      'rounded-lg border px-3 py-1.5 text-sm transition-colors',
                      isChosen
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400',
                      (!candidate || candidate.stockQty === 0) && 'cursor-not-allowed opacity-40',
                    )}
                  >
                    {value}
                    {candidate &&
                      variants[0] &&
                      candidate.priceCents !== variants[0].priceCents && (
                        <span className="ml-1 text-xs text-zinc-500">
                          {candidate.priceCents > variants[0].priceCents ? '+' : ''}
                          {formatCents(candidate.priceCents - variants[0].priceCents)}
                        </span>
                      )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
