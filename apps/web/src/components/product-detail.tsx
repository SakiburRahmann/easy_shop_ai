'use client';

/**
 * Product Detail Page client section (PRD 3.1): gallery, variants, wholesale
 * tiers, stock, description, reviews, Q&A, wishlist, quote request, add to
 * cart / buy now, and the mandatory "Visit Store" storefront link.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight, ArrowUpRight, BadgeCheck, Check, Heart, Ruler, ThumbsDown, ThumbsUp, Truck, X } from 'lucide-react';
import { Badge, Button, Card, EmptyState, SectionHeading, StarRating } from '@/components/ui';
import { Reveal } from '@/components/motion/reveal';
import { useCart } from '@/lib/cart-context';
import { useAuth } from '@/lib/auth-context';
import { apiDelete, apiGet, apiPost } from '@/lib/api-client';
import { readCompareIds, writeCompareIds } from '@/lib/compare-storage';
import { formatCountLabel, getCategoryName, shouldShowStickyBuyBar } from '@/lib/marketplace-helpers';
import { buildPdpShippingEstimateLines, isProductPurchasable, parseTargetPriceCents, resolveActiveStockQty } from '@/lib/pdp-helpers';
import { cx, formatCents, formatDate, fulfillmentLabel, surfaceToneFor } from '@/lib/utils';
import type { PdpShippingEstimateDTO, ProductDTO } from '@easyshop/shared';

// Presentational view-models for the PDP sections. The TRANSPORT contract
// (what the API actually emits) lives in @easyshop/shared as PdpPayloadDTO /
// PdpReviewDTO / PdpQnaDTO (promoted from duplicated local copies in baseline
// F3, maintainer — see audit-notes/audit-notes.md); these local shapes are only
// what this component renders (e.g. customerName instead of authorName).
// Keep field names consistent with the mapper in app/product/[slug]/client.tsx.
export interface PdpReview {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  verifiedPurchase?: boolean;
  customerName?: string;
  createdAt: string;
  helpfulCount?: number;
  notHelpfulCount?: number;
  userVote?: 1 | -1 | null;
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
  store: { id: string; slug: string; name: string; ratingAvg: number; ratingCount: number; currency?: string } | null;
  variants: NonNullable<ProductDTO['variants']>;
  reviews: PdpReview[];
  questions: PdpQuestion[];
  crossSell: ProductDTO[];
  /** RFC 006 (additive): the store's default shipping profile, when present. */
  shippingEstimate?: PdpShippingEstimateDTO | null;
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
  const [failedImages, setFailedImages] = useState<Set<number>>(new Set());
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    payload.variants.find((v) => v.isDefault)?.id ?? payload.variants[0]?.id ?? null,
  );
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [tab, setTab] = useState<'description' | 'reviews' | 'qa'>('description');
  const [wishlisted, setWishlisted] = useState(false);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const availableSlots = product.serviceSlots.filter((s) => s.available);
  const [slot, setSlot] = useState<{ date?: string; startTime: string; endTime: string } | null>(
    product.fulfillmentType === 'service' && availableSlots[0]
      ? {
          date: availableSlots[0].date,
          startTime: availableSlots[0].startTime,
          endTime: availableSlots[0].endTime,
        }
      : null,
  );

  // Mobile sticky buy bar (Shopify-Dawn pattern): on <lg viewports the
  // gallery + variant rows push the inline buy box below the fold, so once
  // it scrolls out of view a compact bar slides up with the live price and
  // the same CTA state. The inline row stays the canonical buy surface.
  const buyBoxRef = useRef<HTMLDivElement | null>(null);
  const [showStickyBuyBar, setShowStickyBuyBar] = useState(false);
  // Portal target readiness: the bar mounts into document.body so the
  // page-fade transition wrapper's identity transform cannot become its
  // containing block (an ancestor with any non-none transform re-anchors
  // position:fixed descendants to itself instead of the viewport).
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);

  // Reviews, Q&A, Quote interactive state
  const [reviews, setReviews] = useState<PdpReview[]>(payload.reviews);
  const [questions, setQuestions] = useState<PdpQuestion[]>(payload.questions);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteTargetDollars, setQuoteTargetDollars] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  // Size guide modal (migration 2018): seller-authored chart, rendered
  // verbatim — the API already sanitized every string at the write boundary.
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  useEffect(() => {
    if (!sizeGuideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSizeGuideOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sizeGuideOpen]);
  const [quoteStatus, setQuoteStatus] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);

  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revBusy, setRevBusy] = useState(false);
  const [revMsg, setRevMsg] = useState<string | null>(null);

  const [qText, setQText] = useState('');
  const [qBusy, setQBusy] = useState(false);
  const [qMsg, setQMsg] = useState<string | null>(null);
  const [voteBusyId, setVoteBusyId] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);

  useEffect(() => {
    setReviews(payload.reviews);
    setQuestions(payload.questions);
  }, [payload.reviews, payload.questions]);

  // Track whether the inline buy box has scrolled fully above the viewport.
  // rAF-throttled scroll + resize listeners (an IntersectionObserver with
  // threshold 0 only fires at the crossing instant, where bottom ≈ 0 — the
  // bar could then stay hidden for the rest of the scroll).
  useEffect(() => {
    const node = buyBoxRef.current;
    if (!node) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const mobile = window.matchMedia('(max-width: 1023px)').matches;
      const next = shouldShowStickyBuyBar(mobile, node.getBoundingClientRect().bottom);
      setShowStickyBuyBar((prev) => (prev === next ? prev : next));
      // Fixed-bottom surfaces (AI FAB z-50, compare tray z-40) shift up
      // while the bar is visible so nothing overlaps it (globals.css).
      if (next) document.body.setAttribute('data-sticky-buybar', 'on');
      else document.body.removeAttribute('data-sticky-buybar');
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.body.removeAttribute('data-sticky-buybar');
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    apiGet<{ products: ProductDTO[] }>('/me/wishlist')
      .then(({ data }) => {
        if (!active) return;
        const ids = new Set((data.products ?? []).map((p) => p.id));
        setWishlisted(ids.has(product.id));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, product.id]);

  const selectedVariant = payload.variants.find((v) => v.id === selectedVariantId) ?? null;
  const storeCurrency = payload.store?.currency ?? product.storeCurrency ?? 'USD';
  const effectivePriceCents = selectedVariant ? selectedVariant.priceCents : product.priceCents;
  const activeStockQty = resolveActiveStockQty(product, selectedVariant);
  const purchaseCheck = isProductPurchasable(product, selectedVariant, slot);
  // RFC 006: shipping expectation for physical products, built from the store's
  // default profile. Undefined payload field or no profile → no extra UI.
  const shippingLines = useMemo(() => {
    const estimate = payload.shippingEstimate;
    if (!estimate || product.fulfillmentType !== 'physical') return null;
    const currency = payload.store?.currency ?? 'USD';
    return buildPdpShippingEstimateLines(estimate, (cents) => formatCents(cents, currency), currency);
  }, [payload.shippingEstimate, payload.store?.currency, product.fulfillmentType]);

  function effectiveUnitPriceCents(): number {
    const tiers = [...product.wholesaleTiers].sort((a, b) => b.minQty - a.minQty);
    const tier = tiers.find((t) => quantity >= t.minQty);
    return tier ? tier.unitPriceCents : effectivePriceCents;
  }

  function handleSelectVariant(variantId: string) {
    setSelectedVariantId(variantId);
    setCartError(null);
    const nextVariant = payload.variants.find((v) => v.id === variantId) ?? null;
    const nextStock = resolveActiveStockQty(product, nextVariant);
    if (product.trackInventory && nextStock > 0 && quantity > nextStock) {
      setQuantity(nextStock);
    }
  }

  async function addToCart(buyNow = false) {
    setCartError(null);
    if (!purchaseCheck.purchasable) {
      setCartError(purchaseCheck.reason ?? 'This item is currently unavailable.');
      return;
    }
    setCartBusy(true);
    try {
      await addItem({
        productId: product.id,
        variantId: selectedVariantId,
        quantity,
        serviceSlot:
          product.fulfillmentType === 'service' && slot ? { ...slot, available: true } : null,
      });
      setAdded(true);
      if (buyNow) router.push('/checkout');
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Could not add item to cart.');
    } finally {
      setCartBusy(false);
    }
  }

  async function toggleWishlist() {
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
      return;
    }
    setWishlistError(null);
    const next = !wishlisted;
    setWishlisted(next);
    try {
      if (next) {
        await apiPost(`/me/wishlist/${product.id}`);
      } else {
        await apiDelete(`/me/wishlist/${product.id}`);
      }
    } catch (err) {
      setWishlisted(!next);
      setWishlistError(err instanceof Error ? err.message : 'Could not update wishlist.');
    }
  }

  async function requestQuote(e?: React.FormEvent) {
    e?.preventDefault();
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
      return;
    }
    setQuoteBusy(true);
    setQuoteStatus(null);
    const targetPriceCents = parseTargetPriceCents(quoteTargetDollars);
    const noteText =
      quoteNotes.trim() || `Wholesale quote request for ${product.title} × ${quantity}`;
    try {
      await apiPost('/quotes', {
        storeId: product.storeId,
        productId: product.id,
        customerName: profile?.fullName || user.email || 'EasyShop Buyer',
        customerEmail: profile?.email || user.email || '',
        quantity,
        targetPriceCents,
        notes: noteText,
      });
      setQuoteStatus({ kind: 'ok', msg: 'Quote request sent to the store owner.' });
      setQuoteOpen(false);
      setQuoteNotes('');
      setQuoteTargetDollars('');
    } catch (err) {
      setQuoteStatus({
        kind: 'err',
        msg: err instanceof Error ? err.message : 'Failed to submit quote request.',
      });
    } finally {
      setQuoteBusy(false);
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
      return;
    }
    if (!revBody.trim()) return;
    setRevBusy(true);
    setRevMsg(null);
    try {
      const { data } = await apiPost<{ review: Record<string, unknown> }>(
        `/products/${product.id}/reviews`,
        {
          rating: revRating,
          title: revTitle.trim(),
          body: revBody.trim(),
        },
      );
      const created: PdpReview = {
        id: String(data.review?.id ?? Date.now()),
        rating: revRating,
        title: revTitle.trim() || null,
        body: revBody.trim(),
        customerName: profile?.fullName || 'You',
        createdAt: new Date().toISOString(),
      };
      setReviews((prev) => [created, ...prev]);
      setRevTitle('');
      setRevBody('');
      setRevMsg('Review published.');
    } catch (err) {
      setRevMsg(err instanceof Error ? err.message : 'Could not publish review.');
    } finally {
      setRevBusy(false);
    }
  }

  async function toggleReviewVote(reviewId: string, desired: 1 | -1) {
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
      return;
    }
    if (voteBusyId) return;
    const target = reviews.find((r) => r.id === reviewId);
    if (!target) return;
    const prevVote = target.userVote ?? null;
    const nextVote: 1 | -1 | null = prevVote === desired ? null : desired;
    setVoteError(null);
    setVoteBusyId(reviewId);
    setReviews((curr) =>
      curr.map((r) => {
        if (r.id !== reviewId) return r;
        let helpful = r.helpfulCount ?? 0;
        let notHelpful = r.notHelpfulCount ?? 0;
        if (prevVote === 1) helpful = Math.max(0, helpful - 1);
        if (prevVote === -1) notHelpful = Math.max(0, notHelpful - 1);
        if (nextVote === 1) helpful += 1;
        if (nextVote === -1) notHelpful += 1;
        return { ...r, helpfulCount: helpful, notHelpfulCount: notHelpful, userVote: nextVote };
      })
    );
    try {
      if (nextVote === null) {
        await apiDelete(`/products/${product.id}/reviews/${reviewId}/votes`);
      } else {
        await apiPost(`/products/${product.id}/reviews/${reviewId}/votes`, { vote: nextVote });
      }
    } catch (err) {
      setReviews((curr) => curr.map((r) => (r.id === reviewId ? target : r)));
      setVoteError(err instanceof Error ? err.message : 'Could not record review vote.');
    } finally {
      setVoteBusyId(null);
    }
  }

  async function submitQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
      return;
    }
    if (qText.trim().length < 4) return;
    setQBusy(true);
    setQMsg(null);
    try {
      const { data } = await apiPost<{ question: Record<string, unknown> }>(
        `/products/${product.id}/qna`,
        { question: qText.trim() },
      );
      const created: PdpQuestion = {
        id: String(data.question?.id ?? Date.now()),
        question: qText.trim(),
        answer: null,
        askedByName: profile?.fullName || 'You',
        createdAt: new Date().toISOString(),
      };
      setQuestions((prev) => [created, ...prev]);
      setQText('');
      setQMsg('Question sent to the store.');
    } catch (err) {
      setQMsg(err instanceof Error ? err.message : 'Could not submit question.');
    } finally {
      setQBusy(false);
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
          {getCategoryName(product.categoryId)}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-zinc-800">{product.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Reference anatomy (Amazon PDP): vertical thumbnail rail beside the
            main image on desktop; the horizontal strip stays mobile-only. */}
        <div className="flex gap-3">
          {gallery.length > 1 && (
            <div className="hidden shrink-0 flex-col gap-2 self-start lg:flex">
              {gallery.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setActiveImage(i)}
                  onMouseEnter={() => setActiveImage(i)}
                  className={cx(
                    'h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-all duration-200',
                    i === activeImage ? 'border-accent' : 'border-transparent hover:border-zinc-300',
                  )}
                  aria-label={`View image ${i + 1}`}
                  aria-pressed={i === activeImage}
                >
                  {!failedImages.has(i) ? (
                    <img
                      src={url}
                      alt={`${product.title} ${i + 1}`}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => new Set(prev).add(i))}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className={cx(
                        'flex h-full w-full items-center justify-center text-xs font-bold text-white',
                        surfaceToneFor(product.id),
                      )}
                    >
                      {i + 1}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100">
              {gallery[activeImage] && !failedImages.has(activeImage) ? (
                <img
                  key={activeImage}
                  src={gallery[activeImage]}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => new Set(prev).add(activeImage))
                  }
                  className="img-fade aspect-square w-full object-cover"
                />
              ) : (
                <div
                  className={cx(
                    'flex aspect-square w-full items-center justify-center px-6 text-center text-3xl font-bold text-white',
                    surfaceToneFor(product.id),
                  )}
                >
                  {product.title}
                </div>
              )}
            </div>
            {gallery.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:hidden">
                {gallery.map((url, i) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setActiveImage(i)}
                    className={cx(
                      'h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-all duration-200',
                      i === activeImage ? 'border-accent' : 'border-transparent hover:border-zinc-300',
                    )}
                    aria-label={`View image ${i + 1}`}
                    aria-pressed={i === activeImage}
                  >
                    {!failedImages.has(i) ? (
                      <img
                        src={url}
                        alt={`${product.title} ${i + 1}`}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((prev) => new Set(prev).add(i))}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className={cx(
                          'flex h-full w-full items-center justify-center text-xs font-bold text-white',
                          surfaceToneFor(product.id),
                        )}
                      >
                        {i + 1}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2">
            {product.fulfillmentType !== 'physical' && (
              <Badge tone="slate">{fulfillmentLabel(product.fulfillmentType)}</Badge>
            )}
            {product.trackInventory && activeStockQty === 0 && <Badge tone="red">Out of stock</Badge>}
          </div>

          <h1 className="mt-2 font-display text-[26px] font-semibold tracking-tight text-zinc-900 sm:text-3xl">
            {product.title}
          </h1>
          {product.subtitle && <p className="mt-1 text-sm text-zinc-500">{product.subtitle}</p>}

          <div className="mt-2 flex items-center gap-2">
            <StarRating rating={product.ratingAvg} size="md" />
            <span className="text-sm text-zinc-500">
              {product.ratingAvg.toFixed(1)} ({formatCountLabel(product.ratingCount, 'rating')})
            </span>
          </div>

          {payload.store && (
            <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Sold by</p>
                {payload.store.ratingCount > 0 && (
                  <p className="text-[11px] tabular-nums text-zinc-500">
                    {payload.store.ratingAvg.toFixed(1)} ·{' '}
                    {formatCountLabel(payload.store.ratingCount, 'rating')}
                  </p>
                )}
              </div>
              {/* Hairline provenance rule — same editorial rhythm as SectionHeading. */}
              <div className="mt-2 h-px w-full bg-zinc-200" aria-hidden />
              <Link
                href={`/store/${payload.store.slug}`}
                className="group mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
              >
                <span className="link-underline font-display text-lg font-semibold text-accent group-hover:text-accent-strong">
                  {payload.store.name}
                </span>
                <span className="inline-flex items-center text-xs font-medium text-zinc-500 transition-colors group-hover:text-zinc-800">
                  Visit store
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </span>
              </Link>
            </div>
          )}

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-3xl font-bold text-zinc-900 tabular-nums">
              {formatCents(effectiveUnitPriceCents(), storeCurrency)}
            </span>
            {product.compareAtPriceCents !== null &&
              product.compareAtPriceCents > product.priceCents && (
                <span className="text-lg text-zinc-500 line-through tabular-nums">
                  {formatCents(product.compareAtPriceCents, storeCurrency)}
                </span>
              )}
          </div>

          {product.wholesaleTiers.length > 0 && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-xs font-semibold text-emerald-800">Bulk / wholesale pricing</p>
              <ul className="mt-1.5 space-y-1 text-sm text-emerald-900">
                {product.wholesaleTiers
                  .slice()
                  .sort((a, b) => a.minQty - b.minQty)
                  .map((t) => (
                    <li key={t.minQty}>
                      Buy {t.minQty}+ units for <strong className="tabular-nums">{formatCents(t.unitPriceCents, storeCurrency)}</strong> each
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {payload.variants.length > 0 && (
            <VariantGroups
              variants={payload.variants}
              selectedId={selectedVariantId}
              currency={storeCurrency}
              trackInventory={product.trackInventory}
              onSelect={handleSelectVariant}
            />
          )}

          {/* Size guide (migration 2018): the affordance lives exactly where
              buyers pick a size (Amazon PDP / Shopify-Dawn pattern). Only
              seller-authored content is shown — no fabricated fit claims. */}
          {product.sizeGuide ? (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setSizeGuideOpen(true)}
                aria-haspopup="dialog"
                className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-accent underline underline-offset-4 hover:no-underline"
              >
                <Ruler className="h-4 w-4" aria-hidden />
                Size guide{product.sizeGuide.unit ? ` (${product.sizeGuide.unit})` : ''}
              </button>
            </div>
          ) : null}

          {product.fulfillmentType === 'service' && (
            <div className="mt-4">
              <p className="mb-1.5 text-sm font-medium text-zinc-700">
                Choose a date &amp; time
                {product.serviceDurationMins ? (
                  <span className="ml-2 text-xs font-normal text-zinc-500">
                    ({product.serviceDurationMins} min session)
                  </span>
                ) : null}
              </p>
              {availableSlots.length === 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  All time slots are currently booked. Contact the store via chat or quote request to schedule.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {availableSlots.map((s) => {
                    const value = `${s.date ?? ''} ${s.startTime}`;
                    const selected =
                      slot?.startTime === s.startTime && (slot?.date ?? '') === (s.date ?? '');
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setSlot({ date: s.date, startTime: s.startTime, endTime: s.endTime })
                        }
                        className={cx(
                          'rounded-lg border px-3 py-1.5 text-sm',
                          selected
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400',
                        )}
                      >
                        {s.date ? formatDate(s.date) : ''} · {s.startTime}–{s.endTime}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="mt-5 flex items-center gap-3">
            <div className="flex items-center rounded-lg border border-zinc-300">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2 text-lg text-zinc-500 hover:text-zinc-900"
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span className="w-10 text-center text-sm font-medium">{quantity}</span>
              <button
                type="button"
                onClick={() =>
                  setQuantity((q) =>
                    Math.min(product.trackInventory ? Math.max(1, activeStockQty) : 99, q + 1),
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
                {!product.trackInventory || activeStockQty > 0
                  ? `${product.trackInventory ? activeStockQty : 'In'} stock`
                  : 'Currently unavailable'}
              </span>
            )}
          </div>

          {/* RFC 006: honest shipping expectation from the store's default
              profile (Amazon/Etsy pattern). Physical products only — digital
              items unlock instantly and services are booked, not shipped. */}
          {product.fulfillmentType === 'physical' && shippingLines ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-600">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
                <Truck className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                {shippingLines.shipsIn}
              </span>
              {shippingLines.freeShippingOver ? (
                <span className="font-medium text-emerald-700">{shippingLines.freeShippingOver}</span>
              ) : null}
              {shippingLines.shippingFrom ? <span>{shippingLines.shippingFrom}</span> : null}
            </p>
          ) : null}

          {cartError ? (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
              {cartError}
            </p>
          ) : null}

          {/* Reference anatomy: stacked full-width purchase CTAs (Add to cart
              on top, Buy now directly below — the Amazon buy-box pattern). */}
          <div ref={buyBoxRef} className="mt-4 flex flex-col gap-2.5">
            <Button
              size="lg"
              className={cx('w-full', added && 'bg-emerald-600 hover:bg-emerald-700')}
              disabled={!purchaseCheck.purchasable || cartBusy}
              onClick={() => void addToCart(false)}
            >
              {cartBusy ? (
                'Adding…'
              ) : !purchaseCheck.purchasable ? (
                (purchaseCheck.reason ?? 'Unavailable')
              ) : added ? (
                <>
                  <Check key="added" className="pop-in h-4 w-4" aria-hidden />
                  Added — add again
                </>
              ) : (
                'Add to cart'
              )}
            </Button>
            <Button
              size="lg"
              variant="secondary"
              className="w-full"
              disabled={!purchaseCheck.purchasable || cartBusy}
              onClick={() => void addToCart(true)}
            >
              Buy now
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void toggleWishlist()}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium',
                wishlisted
                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                  : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50',
              )}
            >
              <Heart className={cx('h-4 w-4', wishlisted && 'fill-current')} aria-hidden />
              {wishlisted ? 'Saved' : 'Save for later'}
            </button>
            <button
              type="button"
              onClick={() => {
                // Shared compare-storage contract (cap + change event) instead
                // of a hand-rolled localStorage reader/writer.
                const ids = readCompareIds();
                if (!ids.includes(product.id)) writeCompareIds([...ids, product.id]);
                router.push('/compare');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden /> Compare
            </button>
            {product.wholesaleTiers.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    router.push('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
                    return;
                  }
                  setQuoteOpen((prev) => !prev);
                }}
                disabled={quoteBusy}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
              >
                {quoteOpen ? 'Close quote form' : 'Request a quote'}
              </button>
            )}
          </div>
          {wishlistError && (
            <p className="mt-2 text-xs font-medium text-red-600" role="alert">
              {wishlistError}
            </p>
          )}
          {quoteOpen && (
            <form
              onSubmit={(e) => void requestQuote(e)}
              className="mt-3 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4"
            >
              <p className="text-xs font-semibold text-zinc-800">
                B2B Quote Request · {quantity} unit{quantity === 1 ? '' : 's'}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-zinc-600">
                  Target unit price (optional, {storeCurrency})
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={quoteTargetDollars}
                    onChange={(e) => setQuoteTargetDollars(e.target.value)}
                    placeholder="e.g. 42.00"
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-ink"
                  />
                </label>
                <label className="block text-xs font-medium text-zinc-600">
                  Notes for seller
                  <input
                    value={quoteNotes}
                    onChange={(e) => setQuoteNotes(e.target.value)}
                    placeholder="Delivery timeline, branding, packaging..."
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-ink"
                  />
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={quoteBusy}>
                  {quoteBusy ? 'Sending quote…' : 'Send quote request'}
                </Button>
                <button
                  type="button"
                  onClick={() => setQuoteOpen(false)}
                  className="text-xs text-zinc-500 hover:text-zinc-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {quoteStatus && (
            <p
              className={cx(
                'mt-2 text-xs font-medium',
                quoteStatus.kind === 'ok' ? 'text-emerald-700' : 'text-red-600',
              )}
            >
              {quoteStatus.msg}
            </p>
          )}
        </div>
      </div>

      <Reveal>
      <Card>
        <div className="border-b border-zinc-200 px-6">
          <div className="flex gap-6" role="tablist">
            {(
              [
                ['description', 'Description'],
                ['reviews', `Reviews (${reviews.length})`],
                ['qa', `Q&A (${questions.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cx(
                  'press -mb-px border-b-2 py-4 text-sm font-medium transition-colors',
                  tab === key
                    ? 'border-accent text-accent'
                    : 'border-transparent text-zinc-500 hover:text-zinc-900',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div key={tab} className="tab-fade p-6">
          {tab === 'description' && (
            <div className="space-y-4 text-sm leading-relaxed text-zinc-600">
              <SectionHeading eyebrow="Overview" title="About this product" id="pdp-about-heading" />
              <p>{product.description}</p>
              {Object.keys(product.specs).length > 0 && (
                <table className="w-full max-w-lg text-sm">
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

          {tab === 'reviews' && (
            <div className="space-y-6">
              <SectionHeading
                eyebrow="Feedback"
                title="Customer reviews"
                meta={`${reviews.length} ${reviews.length === 1 ? 'rating' : 'ratings'}`}
                id="pdp-reviews-heading"
              />
              <form onSubmit={(e) => void submitReview(e)} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <p className="text-sm font-semibold text-zinc-900">Write a review</p>
                <div className="flex flex-wrap gap-3">
                  <label className="text-xs font-medium text-zinc-600">
                    Rating
                    <select
                      value={revRating}
                      onChange={(e) => setRevRating(Number(e.target.value))}
                      className="ml-2 rounded border border-zinc-300 bg-white px-2 py-1 text-sm"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} stars
                        </option>
                      ))}
                    </select>
                  </label>
                  <input
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
                    placeholder="Headline (optional)"
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-ink"
                  />
                </div>
                <textarea
                  value={revBody}
                  onChange={(e) => setRevBody(e.target.value)}
                  required
                  minLength={2}
                  rows={2}
                  placeholder="Share how this product works for you…"
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-ink"
                />
                <div className="flex items-center gap-3">
                  <Button type="submit" size="sm" disabled={revBusy}>
                    {revBusy ? 'Submitting…' : 'Submit review'}
                  </Button>
                  {revMsg && <span className="text-xs text-zinc-600">{revMsg}</span>}
                </div>
              </form>

              {reviews.length === 0 ? (
                <EmptyState
                  title="No reviews yet"
                  description="Be the first to review this product."
                />
              ) : (
                <>
                  {voteError && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                      {voteError}
                    </p>
                  )}
                  <ul className="divide-y divide-zinc-200">
                  {reviews.map((r) => {
                    const helpfulCount = r.helpfulCount ?? 0;
                    const notHelpfulCount = r.notHelpfulCount ?? 0;
                    return (
                      <li key={r.id} className="py-4">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-sm font-medium text-zinc-900">
                            {r.customerName ?? 'Verified buyer'}
                            {r.verifiedPurchase && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                <BadgeCheck className="h-3 w-3" aria-hidden />
                                Verified purchase
                              </span>
                            )}
                          </span>
                          <span className="text-xs text-zinc-500">{formatDate(r.createdAt)}</span>
                        </div>
                        <StarRating rating={r.rating} />
                        {r.title && <p className="mt-1 text-sm font-medium text-zinc-800">{r.title}</p>}
                        <p className="mt-1 text-sm text-zinc-600">{r.body}</p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                          {helpfulCount > 0 && (
                            <span className="tabular-nums">
                              {helpfulCount} {helpfulCount === 1 ? 'person' : 'people'} found this helpful
                            </span>
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={voteBusyId === r.id}
                              aria-pressed={r.userVote === 1}
                              onClick={() => void toggleReviewVote(r.id, 1)}
                              className={cx(
                                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                                r.userVote === 1
                                  ? 'border-ink bg-ink text-white'
                                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400',
                              )}
                            >
                              <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
                              Helpful <span className="tabular-nums">({helpfulCount})</span>
                            </button>
                            <button
                              type="button"
                              disabled={voteBusyId === r.id}
                              aria-pressed={r.userVote === -1}
                              onClick={() => void toggleReviewVote(r.id, -1)}
                              className={cx(
                                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                                r.userVote === -1
                                  ? 'border-ink bg-ink text-white'
                                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400',
                              )}
                            >
                              <ThumbsDown className="h-3.5 w-3.5" aria-hidden />
                              <span className="sr-only">Not helpful</span>
                              <span className="tabular-nums">({notHelpfulCount})</span>
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                  </ul>
                </>
              )}
            </div>
          )}

          {tab === 'qa' && (
            <div className="space-y-6">
              <SectionHeading
                eyebrow="Ask the seller"
                title="Questions & answers"
                meta={`${questions.length} ${questions.length === 1 ? 'question' : 'questions'}`}
                id="pdp-qa-heading"
              />
              <form onSubmit={(e) => void submitQuestion(e)} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <p className="text-sm font-semibold text-zinc-900">Ask the store a question</p>
                <div className="flex gap-2">
                  <input
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    required
                    minLength={4}
                    placeholder="Ask about sizing, shipping, materials, or bulk orders…"
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-ink"
                  />
                  <Button type="submit" size="sm" disabled={qBusy}>
                    {qBusy ? 'Sending…' : 'Ask'}
                  </Button>
                </div>
                {qMsg && <p className="text-xs text-zinc-600">{qMsg}</p>}
              </form>

              {questions.length === 0 ? (
                <EmptyState
                  title="No questions yet"
                  description="Ask a question above — the seller will respond here."
                />
              ) : (
                <ul className="divide-y divide-zinc-200">
                  {questions.map((q) => (
                    <li key={q.id} className="py-4">
                      <p className="text-sm font-medium text-zinc-900">Q: {q.question}</p>
                      {q.answer ? (
                        <p className="mt-1.5 text-sm text-zinc-600">
                          {/* Tone audit per DESIGN.md: amber marks automated
                              (AI) answers so shoppers can tell bot vs human;
                              emerald stays the trusted human-seller signal. */}
                          <Badge tone={q.answeredByAi ? 'amber' : 'green'} className="mr-2">
                            {q.answeredByAi ? 'Store AI' : 'Seller'}
                          </Badge>
                          {q.answer}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-sm italic text-zinc-500">Awaiting answer…</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </Card>
      </Reveal>

      {/* Mobile sticky buy bar — mirrors the inline CTA state exactly;
          inert while hidden so keyboard users never tab into it offscreen.
          Portaled to <body>: ancestors (page-fade) carry transforms that
          would otherwise re-anchor this fixed element. */}
      {portalReady &&
        createPortal(
          <div
            className="sticky-buybar border-t border-zinc-200 bg-white/95 shadow-[0_-8px_24px_-16px_rgb(24_24_27/0.3)] backdrop-blur-sm lg:hidden"
            data-visible={showStickyBuyBar ? 'true' : 'false'}
            inert={!showStickyBuyBar}
          >
            <div className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-zinc-500">{product.title}</p>
                <p className="text-sm font-bold text-zinc-900 tabular-nums">
                  {formatCents(effectiveUnitPriceCents(), storeCurrency)}
                  {quantity > 1 && (
                    <span className="text-xs font-normal text-zinc-500"> × {quantity}</span>
                  )}
                </p>
              </div>
              <Button
                className="shrink-0"
                disabled={!purchaseCheck.purchasable || cartBusy}
                onClick={() => void addToCart(false)}
              >
                {cartBusy ? (
                  'Adding…'
                ) : !purchaseCheck.purchasable ? (
                  (purchaseCheck.reason ?? 'Unavailable')
                ) : added ? (
                  <>
                    <Check key="bar-added" className="pop-in h-4 w-4" aria-hidden />
                    Added
                  </>
                ) : (
                  'Add to cart'
                )}
              </Button>
            </div>
          </div>,
          document.body,
        )}

      {/* Size guide modal — portaled to <body> for the same containing-block
          reason as the sticky buy bar; Escape + backdrop click close; the
          table is the semantic source of truth (scope'd headers, zebra rows). */}
      {portalReady &&
        sizeGuideOpen &&
        product.sizeGuide &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-xs sm:items-center"
            role="presentation"
            onClick={() => setSizeGuideOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="size-guide-title"
              className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="size-guide-title" className="text-base font-bold text-zinc-900">
                  Size guide
                  {product.sizeGuide.unit ? (
                    <span className="ml-1.5 text-sm font-medium text-zinc-500">
                      ({product.sizeGuide.unit})
                    </span>
                  ) : null}
                </h2>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(false)}
                  autoFocus
                  aria-label="Close size guide"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <table className="mt-3 w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="border-b border-zinc-200 px-2 py-2 text-left font-semibold text-zinc-700"
                    >
                      Size
                    </th>
                    {product.sizeGuide.columns.map((c, i) => (
                      <th
                        key={i}
                        scope="col"
                        className="border-b border-zinc-200 px-2 py-2 text-left font-semibold text-zinc-700"
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {product.sizeGuide.rows.map((r, i) => (
                    <tr key={i} className="even:bg-zinc-50">
                      <th
                        scope="row"
                        className="border-b border-zinc-100 px-2 py-2 text-left font-medium text-zinc-900"
                      >
                        {r.label}
                      </th>
                      {r.cells.map((cell, j) => (
                        <td
                          key={j}
                          className="border-b border-zinc-100 px-2 py-2 text-zinc-700 tabular-nums"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {product.sizeGuide.note ? (
                <p className="mt-3 text-xs text-zinc-500">{product.sizeGuide.note}</p>
              ) : null}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function VariantGroups({
  variants,
  selectedId,
  currency,
  trackInventory,
  onSelect,
}: {
  variants: NonNullable<ProductDTO['variants']>;
  selectedId: string | null;
  currency: string;
  trackInventory: boolean;
  onSelect: (id: string) => void;
}) {
  const keys = [...new Set(variants.flatMap((v) => Object.keys(v.options)))];
  if (keys.length === 0) return null;

  return (
    <div className="mt-4 space-y-3">
      {keys.map((key) => {
        const values = [...new Set(variants.map((v) => v.options[key]).filter(Boolean))];
        const selectedValue = variants.find((v) => v.id === selectedId)?.options[key];
        return (
          <div key={key} role="group" aria-label={`${key} options`}>
            <p className="mb-1.5 text-sm font-medium text-zinc-700">
              {key}
              {/* Live selection echo: the chosen chip's state is conveyed to
                  sighted users by color only (accent border/soft fill), so
                  WCAG 4.1.2 needs the value in the accessible name too — the
                  buttons carry aria-pressed and this sr-only echo announces
                  the current selection as it changes. */}
              <span className="sr-only" aria-live="polite">
                {selectedValue ? ` — ${selectedValue} selected` : ''}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {values.map((value) => {
                const candidate =
                  variants.find((v) => v.options[key] === value && (!trackInventory || v.stockQty > 0)) ??
                  variants.find((v) => v.options[key] === value);
                const isUnavailable = !candidate || (trackInventory && candidate.stockQty === 0);
                const isChosen = selectedValue === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => candidate && onSelect(candidate.id)}
                    disabled={isUnavailable}
                    aria-pressed={isChosen}
                    className={cx(
                      'rounded-lg border px-3 py-1.5 text-sm transition-colors',
                      isChosen
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400',
                      isUnavailable && 'cursor-not-allowed opacity-40',
                    )}
                  >
                    {value}
                    {candidate &&
                      variants[0] &&
                      candidate.priceCents !== variants[0].priceCents && (
                        <span className="ml-1 text-xs text-zinc-500 tabular-nums">
                          {candidate.priceCents > variants[0].priceCents ? '+' : ''}
                          {formatCents(candidate.priceCents - variants[0].priceCents, currency)}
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
