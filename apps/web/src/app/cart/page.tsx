'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CalendarClock, Check, Plus, ShoppingBag, Tag, X } from 'lucide-react';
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
  writeStoredPromoCodes,
  type PromoDiscountState,
} from '@/features/commerce/cart-discounts';
import {
  hasSelectableVariants,
  isDirectUpsellAddEligible,
  pickStoreCartUpsells,
  selectUpsellSeedsByStore,
} from '@/features/commerce/cart-upsells';
import { formatMoney, formatSignedMoney, pluralize } from '@/features/commerce/format';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { CartLineRow, FreeShippingNote, ProductThumb } from '@/features/commerce/components/cart-parts';
import { ServiceSlotPicker, type CartServiceSlot } from '@/features/commerce/components/service-slot-picker';
import { Button, ErrorState, Input, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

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

  const isEmpty = cart.items.length === 0;
  const showSkeleton = loading && isEmpty;
  const storeIds = cart.stores.map((g) => g.store.id);
  const cartProductIds = useMemo(
    () => new Set(cart.items.map((item) => item.productId)),
    [cart.items],
  );
  const promoDiscountCents = sumValidDiscountCents(storeIds, discounts);
  const estimatedTotalCents = calculateCartNetPayableCents(cart.totals.totalCents, promoDiscountCents);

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
        <motion.div initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-stone-500" />
          <h2 className="mt-4 font-serif text-2xl text-stone-950">Your cart is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
            Browse the stores on EasyShop AI, or search the marketplace for something you love.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link
              href="/stores"
              className="btn-motion inline-flex items-center gap-2 rounded-lg bg-stone-950 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800"
            >
              Browse stores <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link
              href="/"
              className="btn-motion inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-900 hover:border-stone-500"
            >
              Continue shopping
            </Link>
          </div>
        </motion.div>
      ) : (
        <div className="grid gap-8 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-8">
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
                <motion.section key={group.store.id} initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-4">
                    {storeHref ? (
                      <Link href={storeHref} className="font-serif text-lg text-stone-950 hover:underline">
                        {group.store.name}
                      </Link>
                    ) : (
                      <h2 className="font-serif text-lg text-stone-950">{group.store.name}</h2>
                    )}
                    <FreeShippingNote
                      subtotalCents={group.subtotalCents}
                      thresholdCents={group.shippingProfile?.freeShippingThresholdCents ?? null}
                      currency={currency}
                    />
                  </header>

                  <ul className="divide-y divide-stone-100 px-5">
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
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 underline-offset-4 hover:underline"
                                >
                                  <CalendarClock className="h-3.5 w-3.5" />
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

                  <div className="border-t border-stone-100 px-5 py-3.5">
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
                        <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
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
                          <X className="h-3.5 w-3.5" /> Remove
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
                    <div className="border-t border-stone-100 bg-stone-50/40 px-5 py-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                        {upsellResult.sameStoreOnly
                          ? `Complete your order from ${group.store.name}`
                          : 'Pairs well with your cart'}
                      </p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        {upsellResult.items.map((prod) => {
                          const canQuickAdd = isDirectUpsellAddEligible(prod);
                          const isAdding = busyUpsellId === prod.id;
                          return (
                            <div
                              key={prod.id}
                              className="flex items-center gap-3 rounded-lg border border-stone-200 bg-white p-2.5"
                            >
                              <ProductThumb
                                images={prod.images}
                                title={prod.title}
                                className="h-12 w-12"
                              />
                              <div className="min-w-0 flex-1">
                                <Link
                                  href={`/product/${prod.slug}`}
                                  className="block truncate text-xs font-medium text-stone-900 hover:underline"
                                >
                                  {prod.title}
                                </Link>
                                <p className="mt-0.5 text-xs font-semibold text-stone-700 tabular-nums">
                                  {formatMoney(prod.priceCents, upsellResult.sameStoreOnly ? currency : undefined)}
                                </p>
                              </div>
                              {canQuickAdd ? (
                                <button
                                  type="button"
                                  disabled={isAdding || Boolean(busyUpsellId)}
                                  onClick={() => void handleAddUpsell(prod)}
                                  aria-label={`Add ${prod.title} to cart`}
                                  className="btn-motion inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-900 transition hover:border-stone-900 disabled:opacity-50"
                                >
                                  <Plus className="h-3.5 w-3.5" />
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
                                  className="inline-flex h-8 shrink-0 items-center rounded-md border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-900 hover:border-stone-900"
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

                  <footer className="grid grid-cols-2 gap-x-6 gap-y-1 border-t border-stone-100 bg-stone-50/60 px-5 py-4 text-sm sm:grid-cols-4">
                    <dl className="contents">
                      <SummaryLine label="Subtotal" value={formatMoney(group.subtotalCents, currency)} />
                      <SummaryLine
                        label="Shipping"
                        value={formatMoney(group.shippingCents, currency)}
                        hint={group.shippingProfile?.estimatedDays}
                      />
                      <SummaryLine
                        label={storeDiscountCents > 0 ? 'Discount' : 'Tax'}
                        value={
                          storeDiscountCents > 0
                            ? formatSignedMoney(-storeDiscountCents, currency)
                            : formatMoney(group.taxCents, currency)
                        }
                        valueClass={storeDiscountCents > 0 ? 'text-emerald-700' : 'text-stone-900'}
                      />
                      <div className="col-span-2 text-right sm:col-span-1">
                        <dt className="text-xs text-stone-500">Store total</dt>
                        <dd className="font-semibold text-stone-950 tabular-nums">
                          {formatMoney(storeNetTotal, currency)}
                        </dd>
                      </div>
                    </dl>
                  </footer>
                </motion.section>
              );
            })}
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-lg border border-stone-200 bg-white p-6">
              <h2 className="font-serif text-xl text-stone-950">Order summary</h2>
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
                <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-base font-semibold text-stone-950">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatMoney(estimatedTotalCents)}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs leading-5 text-stone-500">
                Shipping, tax, and promo codes are recalculated by each store and carried straight into checkout.
              </p>
              <Link
                href="/checkout"
                className="btn-motion mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-stone-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-stone-800"
              >
                Checkout <ArrowRight className="h-4 w-4" />
              </Link>
              <div className="mt-3 text-center">
                <Link href="/" className="text-xs text-stone-600 underline-offset-4 hover:underline">
                  Continue shopping
                </Link>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function SummaryLine({
  label,
  value,
  hint,
  valueClass = 'text-stone-900',
}: {
  label: string;
  value: string;
  hint?: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-stone-600">
        {label}
        {hint ? <span className="ml-1 text-xs text-stone-500">({hint})</span> : null}
      </dt>
      <dd className={`tabular-nums ${valueClass}`}>{value}</dd>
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
