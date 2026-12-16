'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Banknote, Check, ChevronDown, CreditCard, Lock, ShieldCheck, ShoppingBag } from 'lucide-react';
import type { CartDTO, CartItemDTO } from '@easyshop/shared';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import { errorMessage, isUnauthorized, submitCheckout, updateProfile, validateDiscount } from '@/features/commerce/api';
// Bundle hygiene (see lib/storefront-analytics.ts, #363): import the tiny
// fire-and-forget event helper from its standalone module — pulling it from
// studio-api dragged the entire seller API graph into the guest checkout route.
import { trackStorefrontEvent } from '@/lib/storefront-analytics';
import { replaceItemSlot } from '@/features/commerce/cart-actions';
import {
  calculateCartNetPayableCents,
  clearStoredPromoCodes,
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
  cardBrand,
  createIdempotencyKey,
  digitsOnly,
  EMPTY_ADDRESS,
  formatAddressLines,
  formatCardNumber,
  itemsMissingServiceSlot,
  needsShippingAddress,
  parseAddress,
  TEST_CARD_NUMBER,
  validateAddress,
  validateCard,
  type Address,
  type CardInput,
  type FieldErrors,
} from '@/features/commerce/checkout-rules';
import { getCheckoutPaymentStepNumber, sortAddressesDefaultFirst } from '@/features/commerce/checkout-presentation';
import { cartHasUnavailableItems, cartUnavailabilityNotice, isOutsideViewport } from '@/features/commerce/cart-presentation';
import { formatMoney, formatSignedMoney, pluralize } from '@/features/commerce/format';
import { AddressForm } from '@/features/commerce/components/address-form';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { ProductThumb } from '@/features/commerce/components/cart-parts';
import type { CartServiceSlot } from '@/features/commerce/components/service-slot-picker';
import { Button, EmptyState, ErrorState, Field, Input, LoadingBlock, PageHeader, Textarea } from '@/features/commerce/components/primitives';

// Bundle-budget trim (RFC 004): the appointment picker only renders for bookable
// service items, so it is loaded on demand instead of riding in the first-load
// JS of every checkout view (same pattern as PR #359 for /seller).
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

// Bundle-budget trim (RFC 004): the sign-in panel only renders for guests at
// step 1 below, so it loads on demand instead of riding in the first-load JS
// of every checkout view.
const SignInPanel = dynamic(
  () => import('@/features/commerce/components/sign-in-panel').then((m) => m.SignInPanel),
  {
    ssr: false,
    loading: () => <LoadingBlock rows={4} />,
  }
);

type PaymentMethod = 'cod' | 'simulated_card';

type DiscountState = PromoDiscountState;

function savedAddressesOf(raw: Array<Record<string, unknown>> | undefined): Address[] {
  return sortAddressesDefaultFirst(
    (raw ?? []).map((entry) => parseAddress(entry as Partial<Address>)).filter((entry): entry is Address => entry !== null),
  );
}

function CheckoutView() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { user, profile, loading: authLoading } = useAuth();
  const { cart, loading: cartLoading, refreshCart, addItem, removeItem } = useCart();

  const savedAddresses = useMemo(() => savedAddressesOf(profile?.savedAddresses), [profile?.savedAddresses]);
  const [addressMode, setAddressMode] = useState<'saved' | 'new'>('saved');
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [draft, setDraft] = useState<Partial<Address>>(EMPTY_ADDRESS);
  const [saveNewAddress, setSaveNewAddress] = useState(true);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [discounts, setDiscounts] = useState<Record<string, DiscountState>>({});
  const [hydratedPromoStorage, setHydratedPromoStorage] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [card, setCard] = useState<CardInput>({ number: '', holderName: '', expiry: '', cvc: '' });
  const [notes, setNotes] = useState('');
  const [formErrors, setFormErrors] = useState<{ address: FieldErrors; card: FieldErrors }>({ address: {}, card: {} });
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [slotBusyId, setSlotBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const checkoutStartRef = useRef(false);
  const [portalReady, setPortalReady] = useState(false);
  const [dockedPay, setDockedPay] = useState(false);
  const payButtonRef = useRef<HTMLDivElement>(null);

  const needsShipping = needsShippingAddress(cart.items);
  const selectedSaved = savedAddresses.find((address) => address.id === selectedAddressId) ?? null;

  useEffect(() => {
    if (addressMode !== 'saved' || selectedSaved || savedAddresses.length === 0) return;
    const preferred = savedAddresses.find((address) => address.isDefault) ?? savedAddresses[0];
    if (preferred) setSelectedAddressId(preferred.id ?? '');
  }, [addressMode, selectedSaved, savedAddresses]);

  useEffect(() => {
    const stored = readStoredPromoCodes();
    if (Object.keys(stored).length > 0) {
      setCodes(stored);
    }
    setHydratedPromoStorage(true);
  }, []);

  // The banner sits at the top of the page while "Place order" is at the end
  // of the form, so a shopper who submits from there would never see it. Bring
  // it into view and hand it focus (screen readers announce role="alert", the
  // focus makes the context clear).
  useEffect(() => {
    if (!error) return;
    const banner = errorRef.current;
    if (!banner) return;
    banner.scrollIntoView({ block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    banner.focus({ preventScroll: true });
  }, [error, prefersReducedMotion]);

  const missingSlots = itemsMissingServiceSlot(cart.items);
  const isEmpty = cart.items.length === 0;
  // Store/product status may have changed after the item was added: surface it
  // here instead of a dead-end 409 after the buyer fills the whole form.
  const unavailableNotice = cartUnavailabilityNotice(cart.items);
  const hasUnavailable = cartHasUnavailableItems(cart.items);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  // On phones the pay button lives in the summary column after every section,
  // so it is off-screen for most of the form. Dock a total + Pay bar at the
  // bottom while the inline button is out of view, and hide it again once the
  // inline button is back on screen (rAF-throttled, same contract as the cart
  // docked checkout bar). Globals shift the fixed AI FAB and compare tray up
  // while a bar is docked.
  useEffect(() => {
    const node = payButtonRef.current;
    if (!node) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = node.getBoundingClientRect();
      const mobile = window.matchMedia('(max-width: 1023px)').matches;
      const next = mobile && isOutsideViewport(rect.top, rect.bottom, window.innerHeight);
      setDockedPay((prev) => (prev === next ? prev : next));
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

  async function applyCode(storeId: string, overrideCode?: string) {
    const group = cart.stores.find((candidate) => candidate.store.id === storeId);
    const code = normalizePromoCode(overrideCode ?? codes[storeId] ?? '');
    if (!group || !code) return;
    setDiscounts((current) => ({ ...current, [storeId]: { status: 'checking', code } }));
    try {
      const result = await validateDiscount(storeId, code, group.subtotalCents);
      setCodes((current) => {
        const next = { ...current, [storeId]: result.code };
        writeStoredPromoCodes(next);
        return next;
      });
      setDiscounts((current) => ({ ...current, [storeId]: { status: 'valid', code: result.code, discountCents: result.discountCents } }));
    } catch (err) {
      setDiscounts((current) => ({
        ...current,
        [storeId]: { status: 'invalid', code, message: errorMessage(err, 'This code cannot be used for this order.') },
      }));
    }
  }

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

  // Re-validate stored or applied promo codes when checkout loads or store subtotals change.
  const storeSubtotalSignature = cart.stores.map((g) => `${g.store.id}:${g.subtotalCents}`).join('|');
  useEffect(() => {
    if (!hydratedPromoStorage || cart.stores.length === 0) return;
    for (const group of cart.stores) {
      const code = normalizePromoCode(codes[group.store.id] ?? '');
      if (!code) continue;
      const current = discounts[group.store.id];
      if (current?.status === 'invalid' && current.code === code) continue;
      void applyCode(group.store.id, code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydratedPromoStorage, storeSubtotalSignature]);

  const codeDiscountCents = sumValidDiscountCents(
    cart.stores.map((g) => g.store.id),
    discounts,
  );
  const payableTotal = calculateCartNetPayableCents(cart.totals.totalCents, codeDiscountCents);
  // MKT-02: cross-store totals are a raw sum, so a cart spanning currencies
  // must show one summary per currency instead of one fake blended number —
  // including the "Pay" button.
  const mixedCurrency = hasMixedCurrencies(cart);
  const currencyGroups: CurrencyTotals[] = useMemo(
    () =>
      mixedCurrency
        ? groupCartTotalsByCurrency(cart, validPromoCentsByStore(cart.stores.map((g) => g.store.id), discounts))
        : [],
    [mixedCurrency, cart, discounts],
  );
  const payableLabel = mixedCurrency
    ? currencyGroups.map((bucket) => formatMoney(bucket.netTotalCents, bucket.currency)).join(' · ')
    : formatMoney(payableTotal);
  // Shared by the inline summary button and the docked mobile bar so the two
  // actions can never drift apart.
  const payLabel = hasUnavailable
    ? 'Remove unavailable items first'
    : paymentMethod === 'simulated_card'
      ? mixedCurrency
        ? 'Pay'
        : `Pay ${formatMoney(payableTotal)}`
      : mixedCurrency
        ? 'Place order'
        : `Place order · ${formatMoney(payableTotal)}`;

  async function changeSlot(itemId: string, slot: CartServiceSlot) {
    const item = cart.items.find((candidate) => candidate.id === itemId);
    if (!item) return;
    setSlotBusyId(itemId);
    setError(null);
    try {
      await replaceItemSlot({ addItem, removeItem }, item, slot);
    } catch (err) {
      setError(errorMessage(err, 'Could not save the time slot.'));
    } finally {
      setSlotBusyId(null);
    }
  }

  async function saveAddressToProfile(address: Address) {
    const entry: Address = { ...address, id: address.id || `addr_${Math.random().toString(36).slice(2, 10)}`, isDefault: savedAddresses.length === 0 };
    await updateProfile({ savedAddresses: [...savedAddresses, entry] });
  }

  async function placeOrder() {
    setError(null);
    setFormErrors({ address: {}, card: {} });
    if (!user) {
      setError('Sign in to place your order.');
      return;
    }
    let shippingAddress: Address | null = null;
    if (needsShipping) {
      shippingAddress = addressMode === 'saved' && selectedSaved ? selectedSaved : parseAddress(draft);
      if (!shippingAddress) {
        setFormErrors((current) => ({ ...current, address: validateAddress(draft) }));
        setError('Please complete the shipping address.');
        document.getElementById('checkout-address')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    if (hasUnavailable) {
      setError(unavailableNotice ?? 'Some items are no longer available. Remove them to continue.');
      document.getElementById('checkout-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (missingSlots.length > 0) {
      setError('Choose a date and time for every booked service before placing the order.');
      return;
    }
    if (paymentMethod === 'simulated_card') {
      const cardErrors = validateCard(card);
      if (Object.keys(cardErrors).length > 0) {
        setFormErrors((current) => ({ ...current, card: cardErrors }));
        setError('Please check the card details.');
        return;
      }
    }
    const discountCodesByStore: Record<string, string> = {};
    for (const group of cart.stores) {
      const code = (codes[group.store.id] ?? '').trim();
      if (!code) continue;
      // An unchecked or rejected code would be dropped silently by the server,
      // so the shopper sees the problem instead of paying an unexpected total.
      if (discounts[group.store.id]?.status !== 'valid') {
        setError(`Apply the discount code for ${group.store.name}, or remove it, before placing the order.`);
        return;
      }
      discountCodesByStore[group.store.id] = code;
    }

    // One key per checkout attempt: a retry after a lost response returns the
    // same orders instead of charging the shopper twice.
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = createIdempotencyKey();
    // Funnel analytics (G0-2): checkout_start fires exactly once per real
    // checkout attempt (all validation passed), once per store group. A retry
    // on the same attempt reuses the idempotency key and does not re-emit.
    if (!checkoutStartRef.current) {
      checkoutStartRef.current = true;
      for (const group of cart.stores) {
        void trackStorefrontEvent({
          storeId: group.store.id,
          eventType: 'checkout_start',
          path: '/checkout',
        });
      }
    }
    setSubmitting(true);
    try {
      const orders = await submitCheckout({
        idempotencyKey: idempotencyKeyRef.current,
        paymentMethod,
        shippingAddress: shippingAddress ?? undefined,
        discountCodesByStore,
        notes: notes.trim() || undefined,
      });
      idempotencyKeyRef.current = null;
      // The attempt is over; a next checkout (fresh cart) starts a new funnel.
      checkoutStartRef.current = false;
      clearStoredPromoCodes();
      if (shippingAddress && (addressMode === 'new' || savedAddresses.length === 0) && saveNewAddress) {
        await saveAddressToProfile(shippingAddress).catch(() => {
          // The order is placed; only the convenience of saving the address failed.
        });
      }
      await refreshCart();
      router.push(`/checkout/confirmation?orders=${orders.map((order) => order.id).join(',')}`);
    } catch (err) {
      setError(
        isUnauthorized(err) ? 'Your session expired. Sign in again to place the order.' : errorMessage(err, 'The order could not be placed. Please try again.'),
      );
      // The server may have rejected a price, stock or discount change; show current totals.
      void refreshCart();
    } finally {
      setSubmitting(false);
    }
  }

  const hasServiceItems = cart.items.some((item) => item.fulfillmentType === 'service');
  const paymentStepNumber = getCheckoutPaymentStepNumber(needsShipping, hasServiceItems);
  const showSkeleton = (cartLoading && isEmpty) || authLoading;
  const stepMotion = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.28, delay, ease: [0.16, 1, 0.3, 1] as const },
        };
  const currencyOf = (storeId: string) => cart.stores.find((group) => group.store.id === storeId)?.store.currency ?? null;

  return (
    <>
      {unavailableNotice ? (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium leading-5 text-red-700"
        >
          {unavailableNotice}{' '}
          <Link href="/cart" className="underline underline-offset-2">
            Review your cart
          </Link>
        </div>
      ) : null}
      <PageHeader
        eyebrow="Checkout"
        title="Almost yours"
        description="One checkout for every store in your cart. Each store receives its own order."
        actions={
          <Link
            href="/cart"
            className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:border-zinc-400 hover:bg-zinc-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Return to cart
          </Link>
        }
      />
      {showSkeleton ? (
        <LoadingBlock label="Loading checkout" rows={3} />
      ) : isEmpty ? (
        <EmptyState
          icon={<ShoppingBag className="h-5 w-5" />}
          title="Your cart is empty"
          description="Add something from the marketplace before checking out."
          action={
            <Link
              href="/"
              className="btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent inline-flex min-h-10 items-center gap-2 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-white hover:bg-ink-strong"
            >
              Browse the marketplace
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-6">
            {/* Sticky: the place-order button lives in the summary column, often
                below the fold from the section that raised the error, so the
                message pins under the site header until it is resolved. The
                wrapper paints the page background so the cards it floats over
                do not show around the banner. */}
            {error ? (
              <div
                ref={errorRef}
                className="sticky top-20 z-10 -mx-2 rounded-lg bg-[var(--background,#fafafa)] px-2 py-2 outline-none"
                tabIndex={-1}
              >
                <ErrorState message={error} />
              </div>
            ) : null}

            {/* Shopify-style collapsed summary: on phones the full summary with
                the pay button is at the end of the page, so the total and the
                items stay one tap away at the top. */}
            <details className="rounded-lg border border-zinc-200 bg-white lg:hidden">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-2 text-sm font-medium text-zinc-900">
                    <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-200 [details[open]_&]:rotate-180" aria-hidden />
                    Order summary
                  </span>
                  <span className="pl-6 text-xs text-zinc-500 tabular-nums">
                    {pluralize(cart.totals.itemCount, 'item')} · {pluralize(cart.stores.length, 'store')}
                  </span>
                </span>
                <span className="shrink-0 text-base font-semibold text-zinc-900 tabular-nums">{payableLabel}</span>
              </summary>
              <div className="space-y-5 border-t border-zinc-100 px-5 py-4">
                {cart.stores.map((group) => (
                  <div key={group.store.id}>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{group.store.name}</p>
                    <SummaryItems items={group.items} currency={currencyOf(group.store.id)} />
                  </div>
                ))}
                <SummaryTotals
                  cart={cart}
                  codeDiscountCents={codeDiscountCents}
                  payableTotal={payableTotal}
                  currencyGroups={currencyGroups}
                  className="border-t border-zinc-100 pt-4"
                />
              </div>
            </details>

            <motion.section {...stepMotion(0)} className="rounded-lg border border-zinc-200 bg-white p-5 sm:p-6">
              <SectionTitle step={1} title="Account" />
              {user ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-zinc-700">
                    Signed in as <span className="font-medium text-zinc-900">{profile?.email ?? user.email}</span>
                  </p>
                  <p className="text-xs text-zinc-500">Order updates and digital downloads are saved to this account.</p>
                </div>
              ) : (
                <SignInPanel
                  title="Sign in to checkout"
                  description="Your guest cart moves into your account, so you can track the order and re-download digital purchases."
                />
              )}
            </motion.section>

            <motion.section {...stepMotion(0.05)} id="checkout-address" className="scroll-mt-24 rounded-lg border border-zinc-200 bg-white p-5 sm:p-6">
              <SectionTitle step={2} title={needsShipping ? 'Shipping address' : 'Delivery details'} />
              {!needsShipping ? (
                <p className="text-sm text-zinc-600">
                  Nothing in this cart ships: digital items are delivered as download links and services are booked for a time.
                  No address is needed.
                </p>
              ) : savedAddresses.length > 0 ? (
                <>
                  <div className="mb-4 inline-flex rounded-lg bg-zinc-100 p-1" role="tablist" aria-label="Address source">
                    <Tab active={addressMode === 'saved'} onClick={() => setAddressMode('saved')}>
                      Saved addresses
                    </Tab>
                    <Tab active={addressMode === 'new'} onClick={() => setAddressMode('new')}>
                      New address
                    </Tab>
                  </div>
                  {addressMode === 'saved' ? (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {savedAddresses.map((address) => (
                        <li key={address.id ?? address.line1}>
                          <label
                            className={`flex cursor-pointer gap-3 rounded-lg border p-4 text-sm transition ${
                              selectedAddressId === address.id ? 'border-ink bg-zinc-50' : 'border-zinc-200 hover:border-zinc-400'
                            }`}
                          >
                            <input
                              type="radio"
                              name="saved-address"
                              className="mt-1 accent-ink"
                              checked={selectedAddressId === address.id}
                              onChange={() => setSelectedAddressId(address.id ?? '')}
                            />
                            <span>
                              <span className="block font-medium text-zinc-900">
                                {address.label}
                                {address.isDefault ? <span className="ml-2 text-xs font-normal text-zinc-500">Default</span> : null}
                              </span>
                              {formatAddressLines(address).map((line) => (
                                <span key={line} className="block text-zinc-600">
                                  {line}
                                </span>
                              ))}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : null}
              {needsShipping && (addressMode === 'new' || savedAddresses.length === 0) ? (
                <>
                  <AddressForm
                    forcedErrors={formErrors.address}
                    onDraftChange={(next) => setDraft(next)}
                    onSubmit={(address) => {
                      setDraft(address);
                      setFormErrors((current) => ({ ...current, address: {} }));
                    }}
                    submitLabel="Use this address"
                    showDefaultToggle={false}
                  />
                  <label className="mt-4 flex items-center gap-2 text-sm text-zinc-700">
                    <input type="checkbox" className="h-4 w-4 accent-ink" checked={saveNewAddress} onChange={(e) => setSaveNewAddress(e.target.checked)} />
                    Save this address to my account
                  </label>
                  {parseAddress(draft) ? (
                    <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      Delivering to: {formatAddressLines(draft as Address).join(' · ')}
                    </p>
                  ) : null}
                </>
              ) : null}
            </motion.section>

            {hasServiceItems ? (
              <motion.section {...stepMotion(0.09)} className="rounded-lg border border-zinc-200 bg-white p-5 sm:p-6">
                <SectionTitle step={3} title="Appointments" />
                <div className="space-y-4">
                  {cart.items
                    .filter((item) => item.fulfillmentType === 'service')
                    .map((item) => (
                      <div key={item.id}>
                        <p className="mb-2 text-sm font-medium text-zinc-900">{item.product.title}</p>
                        <ServiceSlotPicker
                          productId={item.productId}
                          selected={(item.serviceSlot as unknown as CartServiceSlot | null) ?? null}
                          busy={slotBusyId === item.id}
                          onConfirm={(slot) => changeSlot(item.id, slot)}
                        />
                      </div>
                    ))}
                </div>
                {missingSlots.length > 0 ? (
                  <p className="mt-4 text-sm text-amber-800" role="alert">
                    {pluralize(missingSlots.length, 'service')} still need{missingSlots.length === 1 ? 's' : ''} a date and time.
                  </p>
                ) : null}
              </motion.section>
            ) : null}

            <motion.section {...stepMotion(0.12)} className="rounded-lg border border-zinc-200 bg-white p-5 sm:p-6">
              <SectionTitle step={paymentStepNumber} title="Payment" />
              <p className="mb-4 text-xs text-zinc-500">Payments on EasyShop AI are simulated: no real charge is made and no card data leaves this page.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <PaymentOption
                  active={paymentMethod === 'cod'}
                  onClick={() => setPaymentMethod('cod')}
                  icon={<Banknote className="h-5 w-5" />}
                  title="Cash on delivery"
                  description="Pay the carrier when your order arrives."
                />
                <PaymentOption
                  active={paymentMethod === 'simulated_card'}
                  onClick={() => setPaymentMethod('simulated_card')}
                  icon={<CreditCard className="h-5 w-5" />}
                  title="Card (simulated)"
                  description="Instant payment confirmation, required for digital downloads."
                />
              </div>
              <AnimatePresence initial={false}>
                {paymentMethod === 'simulated_card' ? (
                  <motion.div
                    key="simulated-card-fields"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-4 space-y-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4"
                  >
                  <Field label="Card number" htmlFor="card-number" error={formErrors.card.number}>
                    <Input
                      id="card-number"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      placeholder="4242 4242 4242 4242"
                      value={formatCardNumber(card.number)}
                      onChange={(e) => setCard((current) => ({ ...current, number: e.target.value }))}
                      invalid={Boolean(formErrors.card.number)}
                    />
                  </Field>
                  <Field label="Name on card" htmlFor="card-name" error={formErrors.card.holderName}>
                    <Input
                      id="card-name"
                      autoComplete="cc-name"
                      value={card.holderName}
                      onChange={(e) => setCard((current) => ({ ...current, holderName: e.target.value }))}
                      invalid={Boolean(formErrors.card.holderName)}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Expiry (MM/YY)" htmlFor="card-expiry" error={formErrors.card.expiry}>
                      <Input
                        id="card-expiry"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        placeholder="12/30"
                        value={card.expiry}
                        onChange={(e) => {
                          const value = digitsOnly(e.target.value).slice(0, 4);
                          setCard((current) => ({ ...current, expiry: value.length > 2 ? `${value.slice(0, 2)}/${value.slice(2)}` : value }));
                        }}
                        invalid={Boolean(formErrors.card.expiry)}
                      />
                    </Field>
                    <Field label="Security code" htmlFor="card-cvc" error={formErrors.card.cvc}>
                      <Input
                        id="card-cvc"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        placeholder="123"
                        value={card.cvc}
                        onChange={(e) => setCard((current) => ({ ...current, cvc: digitsOnly(e.target.value).slice(0, 4) }))}
                        invalid={Boolean(formErrors.card.cvc)}
                      />
                    </Field>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                    <span>
                      {cardBrand(card.number) === 'other' ? 'Test card' : cardBrand(card.number).toUpperCase()} ·{' '}
                      <button
                        type="button"
                        className="link-underline font-medium text-accent hover:text-accent-strong"
                        onClick={() => setCard((current) => ({ ...current, number: TEST_CARD_NUMBER }))}
                      >
                        Use the test card 4242…
                      </button>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5" aria-hidden /> Simulated payment
                    </span>
                  </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.section>

            <motion.section {...stepMotion(0.15)} className="rounded-lg border border-zinc-200 bg-white p-5 sm:p-6">
              <SectionTitle step={paymentStepNumber + 1} title="Order notes" optional />
              <Field hint="Shared with every store in this order.">
                <Textarea value={notes} maxLength={1000} placeholder="Delivery instructions, gift notes, …" onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </motion.section>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <motion.div {...stepMotion(0.08)} className="rounded-lg border border-zinc-200 bg-white p-6">
              <h2 className="font-display text-xl font-semibold tracking-tight text-zinc-900">Order summary</h2>
              <div className="mt-4 max-h-80 space-y-5 overflow-y-auto pr-1">
                {cart.stores.map((group) => {
                  const currency = currencyOf(group.store.id);
                  const discount = discounts[group.store.id];
                  return (
                    <div key={group.store.id}>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{group.store.name}</p>
                      <SummaryItems items={group.items} currency={currency} />
                      <Field
                        label="Discount code"
                        hint={
                          discount?.status === 'valid'
                            ? undefined
                            : discount?.status === 'invalid'
                              ? undefined
                              : 'Codes are checked for this store before you place the order.'
                        }
                        error={discount?.status === 'invalid' ? discount.message : undefined}
                        className="mt-3"
                      >
                        <div className="flex gap-2">
                          <Input
                            value={codes[group.store.id] ?? ''}
                            maxLength={32}
                            placeholder="Optional"
                            aria-label={`Discount code for ${group.store.name}`}
                            invalid={discount?.status === 'invalid'}
                            onChange={(e) => {
                              const next = e.target.value;
                              setCodes((current) => ({ ...current, [group.store.id]: next }));
                              setDiscounts((current) => ({ ...current, [group.store.id]: { status: 'idle' } }));
                            }}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            loading={discount?.status === 'checking'}
                            disabled={(codes[group.store.id] ?? '').trim().length === 0 || discount?.status === 'valid'}
                            onClick={() => void applyCode(group.store.id)}
                          >
                            {discount?.status === 'valid' ? 'Applied' : 'Apply'}
                          </Button>
                          {discount?.status === 'valid' || (codes[group.store.id] ?? '').trim().length > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => removeCode(group.store.id)}
                              aria-label={`Remove discount code for ${group.store.name}`}
                            >
                              Clear
                            </Button>
                          ) : null}
                        </div>
                      </Field>
                      {discount?.status === 'valid' ? (
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <Check className="h-3.5 w-3.5" aria-hidden /> {discount.code} saves {formatMoney(discount.discountCents ?? 0, currency)}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <SummaryTotals
                cart={cart}
                codeDiscountCents={codeDiscountCents}
                payableTotal={payableTotal}
                currencyGroups={currencyGroups}
                className="mt-4 border-t border-zinc-200 pt-4"
              />
              <div ref={payButtonRef}>
                <Button
                  size="lg"
                  className="mt-5 w-full"
                  onClick={() => void placeOrder()}
                  loading={submitting}
                  disabled={hasUnavailable}
                >
                  {payLabel}
                </Button>
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-zinc-500">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                Prices, stock and totals are verified by the server when the order is placed. Submitting twice creates only one
                order per store.
              </p>
              <div className="mt-3 text-center">
                <Link href="/cart" className="link-underline text-xs font-medium text-zinc-600 hover:text-zinc-900">
                  Back to cart
                </Link>
              </div>
            </motion.div>
          </aside>
        </div>
      )}

      {/* Mobile pay bar (Shopify-Dawn pattern, same contract as the cart docked
          checkout bar). Inert while hidden so it never takes a tab stop
          off-screen; portaled to <body> because the page-fade wrapper's
          transform would re-anchor this fixed element. */}
      {portalReady && !isEmpty
        ? createPortal(
            <div
              className="sticky-buybar border-t border-zinc-200 bg-white/95 shadow-[0_-8px_24px_-16px_rgb(24_24_27/0.3)] backdrop-blur-sm lg:hidden"
              data-visible={dockedPay ? 'true' : 'false'}
              inert={!dockedPay}
            >
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-zinc-500">
                    {pluralize(cart.totals.itemCount, 'item')} · {pluralize(cart.stores.length, 'store')}
                  </p>
                  <p className="text-base font-semibold text-zinc-900 tabular-nums">{payableLabel}</p>
                </div>
                {hasUnavailable ? (
                  <span
                    aria-disabled="true"
                    title="Remove unavailable items to continue"
                    className="inline-flex min-h-10 shrink-0 cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-zinc-300 px-4 py-2 text-sm font-medium text-zinc-500"
                  >
                    {paymentMethod === 'simulated_card' ? 'Pay' : 'Place order'}
                  </span>
                ) : (
                  <Button
                    type="button"
                    className="shrink-0"
                    onClick={() => void placeOrder()}
                    loading={submitting}
                  >
                    {paymentMethod === 'simulated_card' ? 'Pay' : 'Place order'}
                  </Button>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** Line items of one store as shown in both order summaries, with thumbnails. */
function SummaryItems({ items, currency }: { items: CartItemDTO[]; currency?: string | null }) {
  return (
    <ul className="mt-3 space-y-3">
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-3 text-sm">
          <ProductThumb images={item.product.images} title={item.product.title} className="h-10 w-10" />
          <span className="min-w-0 flex-1 text-zinc-700">
            <span className="line-clamp-2 break-words leading-5">{item.product.title}</span>
            {item.variant ? <span className="block truncate text-zinc-500">{item.variant.title}</span> : null}
            <span className="text-zinc-500 tabular-nums">× {item.quantity}</span>
          </span>
          <span className="shrink-0 tabular-nums text-zinc-900">{formatMoney(item.lineTotalCents, currency)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Subtotal → total block shared by the desktop summary card and the phone
 *  summary, so the total shown on the collapsed phone header is explained.
 *  `currencyGroups` (non-empty) replaces the rows with one honest block per
 *  currency — cross-currency sums are never displayed (MKT-02). */
function SummaryTotals({
  cart,
  codeDiscountCents,
  payableTotal,
  currencyGroups,
  className = '',
}: {
  cart: CartDTO;
  codeDiscountCents: number;
  payableTotal: number;
  currencyGroups: CurrencyTotals[];
  className?: string;
}) {
  if (currencyGroups.length > 0) {
    return (
      <div className={`space-y-3 ${className}`}>
        {currencyGroups.map((bucket) => (
          <dl key={bucket.currency} className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/60 p-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Paying in {bucket.currency}</dt>
            </div>
            <Row label="Subtotal" value={formatMoney(bucket.subtotalCents, bucket.currency)} />
            {bucket.discountCents > 0 ? <Row label="Discount" value={formatSignedMoney(-bucket.discountCents, bucket.currency)} valueClass="text-emerald-700" /> : null}
            {bucket.promoCents > 0 ? <Row label="Promo codes" value={formatSignedMoney(-bucket.promoCents, bucket.currency)} valueClass="text-emerald-700" /> : null}
            <Row label="Shipping" value={formatMoney(bucket.shippingCents, bucket.currency)} />
            {bucket.taxCents > 0 ? <Row label="Tax" value={formatMoney(bucket.taxCents, bucket.currency)} /> : null}
            <div className="flex items-center justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatMoney(bucket.netTotalCents, bucket.currency)}</dd>
            </div>
          </dl>
        ))}
      </div>
    );
  }
  return (
    <dl className={`space-y-2 text-sm ${className}`}>
      <Row label="Subtotal" value={formatMoney(cart.totals.subtotalCents)} />
      {cart.totals.discountCents > 0 ? <Row label="Discount" value={formatSignedMoney(-cart.totals.discountCents)} valueClass="text-emerald-700" /> : null}
      {codeDiscountCents > 0 ? (
        <Row label={cart.totals.discountCents > 0 ? 'Promo codes' : 'Discount'} value={formatSignedMoney(-codeDiscountCents)} valueClass="text-emerald-700" />
      ) : null}
      <Row label="Shipping" value={formatMoney(cart.totals.shippingCents)} />
      {cart.totals.taxCents > 0 ? <Row label="Tax" value={formatMoney(cart.totals.taxCents)} /> : null}
      <div className="flex items-center justify-between border-t border-zinc-200 pt-3 text-base font-semibold text-zinc-900">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatMoney(payableTotal)}</dd>
      </div>
    </dl>
  );
}

function SectionTitle({ step, title, optional = false }: { step: number; title: string; optional?: boolean }) {
  return (
    <h2 className="mb-4 flex items-center gap-3 font-display text-lg font-semibold tracking-tight text-zinc-900">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold tabular-nums text-white">
        {step}
      </span>
      {title}
      {optional ? <span className="text-xs font-normal text-zinc-500">Optional</span> : null}
    </h2>
  );
}

function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`btn-motion focus-visible:outline-2 focus-visible:outline-accent rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
        active ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
      }`}
    >
      {children}
    </button>
  );
}

function PaymentOption({ active, onClick, icon, title, description }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; description: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`btn-motion focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent flex items-start gap-3 rounded-lg border p-4 text-left transition ${
        active ? 'border-ink bg-zinc-50 ring-1 ring-ink' : 'border-zinc-200 hover:border-zinc-400'
      }`}
    >
      <span className="mt-0.5 text-zinc-700" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-zinc-900">{title}</span>
        <span className="mt-1 block text-xs text-zinc-600">{description}</span>
      </span>
      <span
        className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
          active ? 'border-ink' : 'border-zinc-300'
        }`}
        aria-hidden
      >
        {active ? <span className="h-2 w-2 rounded-full bg-ink" /> : null}
      </span>
    </button>
  );
}

function Row({ label, value, valueClass = 'text-zinc-900' }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-zinc-600">{label}</dt>
      <dd className={`tabular-nums ${valueClass}`}>{value}</dd>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <CommercePage>
      <CheckoutView />
    </CommercePage>
  );
}
