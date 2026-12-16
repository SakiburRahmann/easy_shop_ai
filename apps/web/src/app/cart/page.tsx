'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CalendarClock, Check, Lock, Plus, ShoppingBag, ShieldCheck, Tag, X } from 'lucide-react';
import type { CartItemDTO, ProductDTO } from '@easyshop/shared';
import { useCart } from '@/lib/cart-context';
import { apiGet } from '@/lib/api-client';
import { errorMessage, validateDiscount } from '@/features/commerce/api';
import { replaceItemSlot } from '@/features/commerce/cart-actions';
import {
  calculateCartNetPayableCents,
  normalizePromoCode,
  readStoredPromoCodes,
  sumValidDiscountCents,
  validPromoCentsByStore,
  writeStoredPromoCodes,
  type PromoDiscountState,
} from '@/features/commerce/cart-discounts';
import {
  groupCartTotalsByCurrency,
  hasMixedCurrencies,
  type CurrencyTotals,
} from '@/features/commerce/cart-currency-groups';
import {
  cartHasUnavailableItems,
  cartUnavailabilityNotice,
  isOutsideViewport,
} from '@/features/commerce/cart-presentation';
import {
  hasSelectableVariants,
  isDirectUpsellAddEligible,
  pickStoreCartUpsells,
  selectUpsellSeedsByStore,
} from '@/features/commerce/cart-upsells';
import { formatMoney, formatSignedMoney, pluralize } from '@/features/commerce/format';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { CART_LINE_GAP, CART_LINE_GRID, CartLineRow, FreeShippingMeter, ProductThumb } from '@/features/commerce/components/cart-parts';
import type { CartServiceSlot } from '@/features/commerce/components/service-slot-picker';
import { Button, ErrorState, Input, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

// Bundle-budget trim (RFC 004): the appointment picker ships only for bookable
// service items and opens behind a click, so it is loaded on demand instead of
// riding in the first-load JS of every cart view.
const ServiceSlotPicker = dynamic(
  () => import('@/features/commerce/components/service-slot-picker').then((m) => m.ServiceSlotPicker),
  {
    ssr: false,
    loading: () => (
      <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-500" aria-live="polite">
        Loading the appointment picker…
      </p>
    ),
  }
);

function CartView() {
  const prefersReducedMotion = useReducedMotion();
  const { cart, loading, refreshCart, updateQuantity, removeItem, addItem } = useCart();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyUpsellId, setBusyUpsellId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [discounts, setDiscounts] = useState<Record<string, PromoDiscountState>>({});
  const [hydratedStorage, setHydratedStorage] = useState(false);
  const [upsellCandidatesByStore, setUpsellCandidatesByStore] = useState<Record<string, ProductDTO[]>>({});
  const [portalReady, setPortalReady] = useState(false);
  const [dockedCheckout, setDockedCheckout] = useState(false);
  const checkoutLinkRef = useRef<HTMLAnchorElement>(null);
  const fetchedSeedByStoreRef = useRef<Record<string, string>>({});

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  useEffect(() => {
    const stored = readStoredPromoCodes();
    if (Object.keys(stored).length > 0) {
      setCodes(stored);
    }
    setHydratedStorage(true);
  }, []);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  // On phones the order summary sits below every store group, so the checkout
  // link is off-screen for most of the page. Dock a total + Checkout bar at the
  // bottom while that link is out of view, and hide it again once the inline
  // link is on screen (rAF-throttled, same contract as the PDP sticky buy bar).
  const isEmpty = cart.items.length === 0;
  // Lines whose product or store is no longer active: shown in place with a
  // "Currently unavailable" badge and checkout is gated until they are removed
  // (the server 409 stays as the authoritative backstop).
  const unavailableNotice = cartUnavailabilityNotice(cart.items);
  const hasUnavailable = cartHasUnavailableItems(cart.items);
  useEffect(() => {
    const node = checkoutLinkRef.current;
    if (!node) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = node.getBoundingClientRect();
      const mobile = window.matchMedia('(max-width: 1023px)').matches;
      const next = mobile && isOutsideViewport(rect.top, rect.bottom, window.innerHeight);
      setDockedCheckout((prev) => (prev === next ? prev : next));
      // Globals shift the fixed AI FAB and compare tray up while a bar is docked.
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
  }, [isEmpty]);

  const upsellSeeds = useMemo(() => selectUpsellSeedsByStore(cart.stores), [cart.stores]);
  const upsellSeedSignature = upsellSeeds
    .map((s) => `${s.storeId}:${s.seedSlugOrId}`)
    .join('|');

  useEffect(() => {
    if (upsellSeeds.length === 0) return;
    let cancelled = false;
    for (const seed of upsellSeeds) {
      if (fetchedSeedByStoreRef.current[seed.storeId] === seed.seedSlugOrId) continue;
      fetchedSeedByStoreRef.current[seed.storeId] = seed.seedSlugOrId;
      void apiGet<{ products: ProductDTO[] }>(
        `/products/${encodeURIComponent(seed.seedSlugOrId)}/related`,
        { limit: '6' },
      )
        .then(({ data }) => {
          if (cancelled) return;
          setUpsellCandidatesByStore((prev) => ({
            ...prev,
            [seed.storeId]: data.products ?? [],
          }));
        })
        .catch(() => {
          // Non-blocking upsells: cart checkout stays unaffected
        });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upsellSeedSignature]);

  const applyCode = useCallback(
    async (storeId: string, rawCode: string, subtotalCents: number) => {
      const code = normalizePromoCode(rawCode);
      if (!code) return;
      setDiscounts((current) => ({ ...current, [storeId]: { status: 'checking', code } }));
      try {
        const result = await validateDiscount(storeId, code, subtotalCents);
        setCodes((current) => {
          const next = { ...current, [storeId]: result.code };
          writeStoredPromoCodes(next);
          return next;
        });
        setDiscounts((current) => ({
          ...current,
          [storeId]: { status: 'valid', code: result.code, discountCents: result.discountCents },
        }));
      } catch (err) {
        setDiscounts((current) => ({
          ...current,
          [storeId]: {
            status: 'invalid',
            code,
            message: errorMessage(err, 'This code cannot be applied to this store.'),
          },
        }));
      }
    },
    [],
  );

  // Re-validate any stored or active promo codes whenever store subtotals change.
  const storeSubtotalSignature = cart.stores
    .map((group) => `${group.store.id}:${group.subtotalCents}`)
    .join('|');

  useEffect(() => {
    if (!hydratedStorage || cart.stores.length === 0) return;
    for (const group of cart.stores) {
      const code = normalizePromoCode(codes[group.store.id] ?? '');
      if (!code) continue;
      const current = discounts[group.store.id];
      if (current?.status === 'invalid' && current.code === code) continue;
      void applyCode(group.store.id, code, group.subtotalCents);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydratedStorage, storeSubtotalSignature]);

  function removeCode(storeId: string) {
    setCodes((current) => {
      const next = { ...current };
      delete next[storeId];
      writeStoredPromoCodes(next);
      return next;
    });
    setDiscounts((current) => {
      const next = { ...current };
      delete next[storeId];
      return next;
    });
  }

  async function run(itemId: string, work: () => Promise<void>, fallbackMessage: string) {
    setBusyId(itemId);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err, fallbackMessage));
    } finally {
      setBusyId(null);
    }
  }

  function changeQuantity(item: CartItemDTO, quantity: number) {
    if (quantity <= 0) {
      void run(item.id, () => removeItem(item.id), 'Could not remove the item.');
      return;
    }
    void run(item.id, () => updateQuantity(item.id, quantity), 'Could not update the quantity.');
  }

  /** Slots are part of the cart line, so a new time replaces the line. */
  function changeSlot(item: CartItemDTO, slot: CartServiceSlot) {
    return run(
      item.id,
      async () => {
        await replaceItemSlot({ addItem, removeItem }, item, slot);
        setPickingFor(null);
      },
      'Could not save the time slot.',
    );
  }

  async function handleAddUpsell(prod: ProductDTO) {
    if (busyUpsellId) return;
    setBusyUpsellId(prod.id);
    setError(null);
    try {
      await addItem({ productId: prod.id, quantity: 1 });
    } catch (err) {
      setError(errorMessage(err, `Could not add ${prod.title} to your cart.`));
    } finally {
      setBusyUpsellId(null);
    }
  }

  const showSkeleton = loading && isEmpty;
  const storeIds = cart.stores.map((g) => g.store.id);
  const cartProductIds = useMemo(
    () => new Set(cart.items.map((item) => item.productId)),
    [cart.items],
  );
  const promoDiscountCents = sumValidDiscountCents(storeIds, discounts);
  const estimatedTotalCents = calculateCartNetPayableCents(cart.totals.totalCents, promoDiscountCents);
  // MKT-02: the raw cross-store totals are a meaningless sum when the cart
  // spans currencies, so mixed carts render one summary per currency built
  // from the per-store groups instead.
  const mixedCurrency = hasMixedCurrencies(cart);
  const currencyGroups: CurrencyTotals[] = useMemo(
    () => (mixedCurrency ? groupCartTotalsByCurrency(cart, validPromoCentsByStore(storeIds, discounts)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mixedCurrency, cart, discounts],
  );
  const mobileTotalLabel = mixedCurrency
    ? currencyGroups.map((bucket) => formatMoney(bucket.netTotalCents, bucket.currency)).join(' · ')
    : formatMoney(estimatedTotalCents);

  return (
    <>
      <PageHeader
        eyebrow="Cart"
        title="Your cart"
        description={
          isEmpty
            ? 'Items you add from any store are kept here, across visits, until you check out.'
            : `${pluralize(cart.totals.itemCount, 'item')} from ${pluralize(cart.stores.length, 'store')}. Each store prepares its own order; you check out once.`
        }
      />

      {showSkeleton ? (
        <LoadingBlock label="Loading your cart" rows={3} />
      ) : isEmpty ? (
        <motion.div initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-16 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-zinc-400" aria-hidden />
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-zinc-900">Your cart is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600">
            Browse the stores on EasyShop AI, or search the marketplace for something you love.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link
              href="/stores"
              className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 items-center gap-2 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-white hover:bg-ink-strong"
            >
              Browse stores <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link
              href="/"
              className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-2 text-sm font-medium text-zinc-900 hover:border-zinc-400 hover:bg-zinc-50"
            >
              Continue shopping
            </Link>
          </div>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 gap-8 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-8">
          <div className="space-y-6">
            {error ? <ErrorState message={error} /> : null}
            {cart.stores.map((group) => {
              const storeHref = group.store.slug ? `/store/${group.store.slug}` : null;
              const currency = group.store.currency;
              const discount = discounts[group.store.id];
              const storeDiscountCents = discount?.status === 'valid' ? (discount.discountCents ?? 0) : 0;
              const storeNetTotal = Math.max(0, group.totalCents - storeDiscountCents);
              const upsellResult = pickStoreCartUpsells({
                storeId: group.store.id,
                cartProductIds,
                candidates: upsellCandidatesByStore[group.store.id] ?? [],
                limit: 3,
              });

              return (
                <motion.section key={group.store.id} initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
                  <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-zinc-100 px-5 py-4">
                    {storeHref ? (
                      <Link href={storeHref} className="link-underline font-display text-lg font-semibold tracking-tight text-zinc-900">
                        {group.store.name}
                      </Link>
                    ) : (
                      <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-900">{group.store.name}</h2>
                    )}
                    <FreeShippingMeter
                      subtotalCents={group.subtotalCents - storeDiscountCents}
                      thresholdCents={group.shippingProfile?.freeShippingThresholdCents ?? null}
                      currency={currency}
                    />
                  </header>

                  {/* Desktop column labels — same grid template as CartLineRow
                      (Amazon cart header: Price / Quantity / Subtotal). */}
                  <div
                    aria-hidden
                    className={`hidden px-5 pt-4 lg:grid ${CART_LINE_GRID} ${CART_LINE_GAP}`}
                  >
                    <span className="sr-only">Item</span>
                    <p className="text-right text-xs font-medium text-zinc-500">Price</p>
                    <p className="text-left text-xs font-medium text-zinc-500">Quantity</p>
                    <p className="text-right text-xs font-medium text-zinc-500">Subtotal</p>
                  </div>
                  <ul className="divide-y divide-zinc-100 px-5">
                    {group.items.map((item) => {
                      const busy = busyId === item.id;
                      return (
                        <CartLineRow
                          key={item.id}
                          item={item}
                          currency={currency}
                          busy={busy}
                          onQuantityChange={(quantity) => changeQuantity(item, quantity)}
                          onRemove={() => void run(item.id, () => removeItem(item.id), 'Could not remove the item.')}
                          footer={
                            item.fulfillmentType === 'service' ? (
                              <div className="mt-3">
                                <button
                                  type="button"
                                  onClick={() => setPickingFor(pickingFor === item.id ? null : item.id)}
                                  className="link-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-strong"
                                >
                                  <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                                  {item.serviceSlot ? 'Change time' : 'Pick a date and time'}
                                </button>
                                {pickingFor === item.id ? (
                                  <div className="mt-3">
                                    <ServiceSlotPicker
                                      productId={item.productId}
                                      selected={(item.serviceSlot as unknown as CartServiceSlot | null) ?? null}
                                      busy={busy}
                                      onConfirm={(slot) => changeSlot(item, slot)}
                                    />
                                  </div>
                                ) : null}
                              </div>
                            ) : null
                          }
                        />
                      );
                    })}
                  </ul>

                  <div className="border-t border-zinc-100 px-5 py-3.5">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void applyCode(group.store.id, codes[group.store.id] ?? '', group.subtotalCents);
                      }}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <label className="sr-only" htmlFor={`promo-${group.store.id}`}>
                        Promo code for {group.store.name}
                      </label>
                      <div className="relative min-w-[11rem] flex-1">
                        <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
                        <Input
                          id={`promo-${group.store.id}`}
                          value={codes[group.store.id] ?? ''}
                          maxLength={32}
                          placeholder="Store promo code"
                          invalid={discount?.status === 'invalid'}
                          onChange={(e) => {
                            const next = e.target.value.toUpperCase();
                            setCodes((current) => ({ ...current, [group.store.id]: next }));
                            if (discount) {
                              setDiscounts((current) => ({ ...current, [group.store.id]: { status: 'idle' } }));
                            }
                          }}
                          className="pl-8 uppercase"
                        />
                      </div>
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        loading={discount?.status === 'checking'}
                        disabled={(codes[group.store.id] ?? '').trim().length === 0 || discount?.status === 'valid'}
                      >
                        {discount?.status === 'valid' ? 'Applied' : 'Apply'}
                      </Button>
                      {(codes[group.store.id] ?? '').trim().length > 0 || discount?.status === 'valid' ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeCode(group.store.id)}
                          aria-label={`Remove promo code for ${group.store.name}`}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden /> Remove
                        </Button>
                      ) : null}
                    </form>
                    <AnimatePresence initial={false}>
                      {discount?.status === 'valid' ? (
                        <motion.p
                          key="promo-valid"
                          initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700 tabular-nums"
                          role="status"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden /> {discount.code} applied — saves{' '}
                          {formatMoney(storeDiscountCents, currency)}
                        </motion.p>
                      ) : null}
                    </AnimatePresence>
                    {discount?.status === 'invalid' && discount.message ? (
                      <p className="mt-2 text-xs text-red-600" role="alert">
                        {discount.message}
                      </p>
                    ) : null}
                  </div>

                  {upsellResult.items.length > 0 ? (
                    <div className="border-t border-zinc-100 bg-zinc-50/60 px-5 py-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                        {upsellResult.sameStoreOnly
                          ? `Complete your order from ${group.store.name}`
                          : 'Pairs well with your cart'}
                      </p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {upsellResult.items.map((prod) => {
                          const canQuickAdd = isDirectUpsellAddEligible(prod);
                          const isAdding = busyUpsellId === prod.id;
                          return (
                            <div
                              key={prod.id}
                              className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white p-2.5"
                            >
                              <ProductThumb
                                images={prod.images}
                                title={prod.title}
                                className="h-12 w-12"
                              />
                              <div className="min-w-0 flex-1">
                                <Link
                                  href={`/product/${prod.slug}`}
                                  className="line-clamp-2 break-words text-xs font-medium leading-5 text-zinc-900 hover:underline"
                                >
                                  {prod.title}
                                </Link>
                                <p className="mt-0.5 text-xs font-semibold text-zinc-700 tabular-nums">
                                  {formatMoney(prod.priceCents, upsellResult.sameStoreOnly ? currency : undefined)}
                                </p>
                              </div>
                              {canQuickAdd ? (
                                <button
                                  type="button"
                                  disabled={isAdding || Boolean(busyUpsellId)}
                                  onClick={() => void handleAddUpsell(prod)}
                                  aria-label={`Add ${prod.title} to cart`}
                                  className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 hover:border-zinc-500 disabled:pointer-events-none disabled:opacity-50"
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden />
                                  {isAdding ? 'Adding' : 'Add'}
                                </button>
                              ) : (
                                <Link
                                  href={`/product/${prod.slug}`}
                                  aria-label={
                                    hasSelectableVariants(prod)
                                      ? `Choose options for ${prod.title}`
                                      : `View ${prod.title}`
                                  }
                                  className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex h-8 shrink-0 items-center rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 hover:border-zinc-500"
                                >
                                  {hasSelectableVariants(prod) ? 'Options' : 'View'}
                                </Link>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Totals as a small stat strip: the shipping estimate sits under
                      its value, so it never squeezes the label beside it. */}
                  <footer className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-zinc-100 bg-zinc-50/60 px-5 py-4 sm:grid-cols-4">
                    <dl className="contents">
                      <SummaryStat label="Subtotal" value={formatMoney(group.subtotalCents, currency)} />
                      <SummaryStat
                        label="Shipping"
                        value={formatMoney(group.shippingCents, currency)}
                        hint={group.shippingProfile?.estimatedDays}
                      />
                      <SummaryStat
                        label={storeDiscountCents > 0 ? 'Discount' : 'Tax'}
                        value={
                          storeDiscountCents > 0
                            ? formatSignedMoney(-storeDiscountCents, currency)
                            : formatMoney(group.taxCents, currency)
                        }
                        valueClass={storeDiscountCents > 0 ? 'text-emerald-700' : 'text-zinc-900'}
                      />
                      <SummaryStat label="Store total" value={formatMoney(storeNetTotal, currency)} emphasis />
                    </dl>
                  </footer>
                </motion.section>
              );
            })}
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-lg border border-zinc-200 bg-white p-6">
              <h2 className="font-display text-xl font-semibold tracking-tight text-zinc-900">Order summary</h2>
              {mixedCurrency ? (
                <div className="mt-4 space-y-3">
                  {currencyGroups.map((bucket) => (
                    <dl key={bucket.currency} className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/60 p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Paying in {bucket.currency}</dt>
                      </div>
                      <SummaryLine label="Subtotal" value={formatMoney(bucket.subtotalCents, bucket.currency)} />
                      {bucket.discountCents > 0 ? (
                        <SummaryLine label="Discount" value={formatSignedMoney(-bucket.discountCents, bucket.currency)} valueClass="text-emerald-700" />
                      ) : null}
                      {bucket.promoCents > 0 ? (
                        <SummaryLine label="Promo codes" value={formatSignedMoney(-bucket.promoCents, bucket.currency)} valueClass="text-emerald-700" />
                      ) : null}
                      <SummaryLine label="Shipping" value={formatMoney(bucket.shippingCents, bucket.currency)} />
                      {bucket.taxCents > 0 ? (
                        <SummaryLine label="Tax" value={formatMoney(bucket.taxCents, bucket.currency)} />
                      ) : null}
                      <div className="flex items-center justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900">
                        <dt>Total</dt>
                        <dd className="tabular-nums">{formatMoney(bucket.netTotalCents, bucket.currency)}</dd>
                      </div>
                    </dl>
                  ))}
                </div>
              ) : (
              <dl className="mt-4 space-y-2 text-sm">
                <SummaryLine label="Subtotal" value={formatMoney(cart.totals.subtotalCents)} />
                {cart.totals.discountCents > 0 ? (
                  <SummaryLine
                    label="Discount"
                    value={formatSignedMoney(-cart.totals.discountCents)}
                    valueClass="text-emerald-700"
                  />
                ) : null}
                {promoDiscountCents > 0 ? (
                  <SummaryLine
                    label={cart.totals.discountCents > 0 ? 'Promo codes' : 'Discount'}
                    value={formatSignedMoney(-promoDiscountCents)}
                    valueClass="text-emerald-700"
                  />
                ) : null}
                <SummaryLine label="Shipping" value={formatMoney(cart.totals.shippingCents)} />
                {cart.totals.taxCents > 0 ? (
                  <SummaryLine label="Tax" value={formatMoney(cart.totals.taxCents)} />
                ) : null}
                <div className="flex items-center justify-between border-t border-zinc-200 pt-3 text-base font-semibold text-zinc-900">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatMoney(estimatedTotalCents)}</dd>
                </div>
              </dl>
              )}
              <p className="mt-3 text-xs leading-5 text-zinc-500">
                Shipping, tax, and promo codes are recalculated by each store and carried straight into checkout.
              </p>
              {unavailableNotice ? (
                <p
                  role="status"
                  className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium leading-5 text-red-700"
                >
                  {unavailableNotice}
                </p>
              ) : null}
              {hasUnavailable ? (
                <span
                  ref={checkoutLinkRef}
                  aria-disabled="true"
                  title="Remove unavailable items to continue"
                  className="mt-3 inline-flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-zinc-300 px-5 py-2.5 text-sm font-medium text-zinc-500"
                >
                  Checkout <ArrowRight className="h-4 w-4" aria-hidden />
                </span>
              ) : (
                <Link
                  ref={checkoutLinkRef}
                  href="/checkout"
                  className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-strong"
                >
                  Checkout <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              )}
              <ul className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-200 pt-4 text-center text-[11px] leading-4 text-zinc-500">
                <li className="flex flex-col items-center gap-1">
                  <Lock className="h-4 w-4 text-zinc-400" aria-hidden />
                  Secure sign-in
                </li>
                <li className="flex flex-col items-center gap-1">
                  <ShieldCheck className="h-4 w-4 text-zinc-400" aria-hidden />
                  Totals verified at checkout
                </li>
                <li className="flex flex-col items-center gap-1">
                  <ShoppingBag className="h-4 w-4 text-zinc-400" aria-hidden />
                  One checkout for every store
                </li>
              </ul>
              <div className="mt-4 text-center">
                <Link href="/" className="link-underline text-xs font-medium text-zinc-600 hover:text-zinc-900">
                  Continue shopping
                </Link>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile checkout bar (Shopify-Dawn pattern). Inert while hidden so it
          never takes a tab stop off-screen; portaled to <body> because the
          page-fade wrapper's transform would re-anchor this fixed element. */}
      {portalReady && !isEmpty
        ? createPortal(
            <div
              className="sticky-buybar border-t border-zinc-200 bg-white/95 shadow-[0_-8px_24px_-16px_rgb(24_24_27/0.3)] backdrop-blur-sm lg:hidden"
              data-visible={dockedCheckout ? 'true' : 'false'}
              inert={!dockedCheckout}
            >
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-zinc-500">
                    {pluralize(cart.totals.itemCount, 'item')} · {pluralize(cart.stores.length, 'store')}
                  </p>
                  <p className="text-base font-semibold text-zinc-900 tabular-nums">{mobileTotalLabel}</p>
                </div>
                {hasUnavailable ? (
                  <span
                    aria-disabled="true"
                    title="Remove unavailable items to continue"
                    className="inline-flex min-h-10 shrink-0 cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-zinc-300 px-4 py-2 text-sm font-medium text-zinc-500"
                  >
                    Checkout <ArrowRight className="h-4 w-4" aria-hidden />
                  </span>
                ) : (
                  <Link
                    href="/checkout"
                    className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-strong"
                  >
                    Checkout <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function SummaryLine({
  label,
  value,
  hint,
  valueClass = 'text-zinc-900',
}: {
  label: string;
  value: string;
  hint?: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-zinc-600">
        {label}
        {hint ? <span className="ml-1 text-xs text-zinc-500">({hint})</span> : null}
      </dt>
      <dd className={`tabular-nums ${valueClass}`}>{value}</dd>
    </div>
  );
}

/** One figure of a store's totals strip: label, value, optional note under it. */
function SummaryStat({
  label,
  value,
  hint,
  valueClass = 'text-zinc-900',
  emphasis = false,
}: {
  label: string;
  value: string;
  hint?: string;
  valueClass?: string;
  emphasis?: boolean;
}) {
  return (
    <div>
      <dt className={`text-xs ${emphasis ? 'font-medium text-zinc-900' : 'text-zinc-500'}`}>{label}</dt>
      <dd className={`font-semibold tabular-nums ${emphasis ? 'text-base' : 'text-sm'} ${valueClass}`}>{value}</dd>
      {hint ? <dd className="text-xs text-zinc-500">{hint}</dd> : null}
    </div>
  );
}

export default function CartPage() {
  return (
    <CommercePage>
      <CartView />
    </CommercePage>
  );
}
