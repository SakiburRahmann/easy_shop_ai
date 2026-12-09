'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Banknote, Check, CreditCard, Lock, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';
import { errorMessage, isUnauthorized, submitCheckout, updateProfile, validateDiscount } from '@/features/commerce/api';
import { replaceItemSlot } from '@/features/commerce/cart-actions';
import {
  calculateCartNetPayableCents,
  clearStoredPromoCodes,
  normalizePromoCode,
  readStoredPromoCodes,
  sumValidDiscountCents,
  writeStoredPromoCodes,
  type PromoDiscountState,
} from '@/features/commerce/cart-discounts';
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
import { formatMoney, formatSignedMoney, pluralize } from '@/features/commerce/format';
import { AddressForm } from '@/features/commerce/components/address-form';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { ServiceSlotPicker, type CartServiceSlot } from '@/features/commerce/components/service-slot-picker';
import { Button, EmptyState, ErrorState, Field, Input, LoadingBlock, PageHeader, Textarea } from '@/features/commerce/components/primitives';
import { SignInPanel } from '@/features/commerce/components/sign-in-panel';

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
  const [slotBusyId, setSlotBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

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

  const missingSlots = itemsMissingServiceSlot(cart.items);
  const isEmpty = cart.items.length === 0;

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
      <PageHeader eyebrow="Checkout" title="Almost yours" description="One checkout for every store in your cart. Each store receives its own order." />
      {showSkeleton ? (
        <LoadingBlock label="Loading checkout" rows={3} />
      ) : isEmpty ? (
        <EmptyState
          icon={<ShoppingBag className="h-5 w-5" />}
          title="Your cart is empty"
          description="Add something from the marketplace before checking out."
          action={
            <Link href="/" className="btn-motion inline-flex items-center gap-2 rounded-lg bg-stone-950 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800">
              Browse the marketplace
            </Link>
          }
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-6">
            {error ? <ErrorState message={error} /> : null}

            <motion.section {...stepMotion(0)} className="rounded-lg border border-stone-200 bg-white p-5 sm:p-6">
              <SectionTitle step={1} title="Account" />
              {user ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-stone-700">
                    Signed in as <span className="font-medium text-stone-950">{profile?.email ?? user.email}</span>
                  </p>
                  <p className="text-xs text-stone-500">Order updates and digital downloads are saved to this account.</p>
                </div>
              ) : (
                <SignInPanel
                  title="Sign in to checkout"
                  description="Your guest cart moves into your account, so you can track the order and re-download digital purchases."
                />
              )}
            </motion.section>

            <motion.section {...stepMotion(0.05)} id="checkout-address" className="scroll-mt-24 rounded-lg border border-stone-200 bg-white p-5 sm:p-6">
              <SectionTitle step={2} title={needsShipping ? 'Shipping address' : 'Delivery details'} />
              {!needsShipping ? (
                <p className="text-sm text-stone-600">
                  Nothing in this cart ships: digital items are delivered as download links and services are booked for a time.
                  No address is needed.
                </p>
              ) : savedAddresses.length > 0 ? (
                <>
                  <div className="mb-4 inline-flex rounded-lg bg-stone-100 p-1" role="tablist" aria-label="Address source">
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
                            className={`flex cursor-pointer gap-3 rounded-xl border p-4 text-sm transition ${
                              selectedAddressId === address.id ? 'border-stone-950 bg-stone-50' : 'border-stone-200 hover:border-stone-400'
                            }`}
                          >
                            <input
                              type="radio"
                              name="saved-address"
                              className="mt-1 accent-stone-900"
                              checked={selectedAddressId === address.id}
                              onChange={() => setSelectedAddressId(address.id ?? '')}
                            />
                            <span>
                              <span className="block font-medium text-stone-950">
                                {address.label}
                                {address.isDefault ? <span className="ml-2 text-xs font-normal text-stone-500">Default</span> : null}
                              </span>
                              {formatAddressLines(address).map((line) => (
                                <span key={line} className="block text-stone-600">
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
                  <label className="mt-4 flex items-center gap-2 text-sm text-stone-700">
                    <input type="checkbox" className="h-4 w-4 accent-stone-900" checked={saveNewAddress} onChange={(e) => setSaveNewAddress(e.target.checked)} />
                    Save this address to my account
                  </label>
                  {parseAddress(draft) ? (
                    <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      Delivering to: {formatAddressLines(draft as Address).join(' · ')}
                    </p>
                  ) : null}
                </>
              ) : null}
            </motion.section>

            {hasServiceItems ? (
              <motion.section {...stepMotion(0.09)} className="rounded-lg border border-stone-200 bg-white p-5 sm:p-6">
                <SectionTitle step={3} title="Appointments" />
                <div className="space-y-4">
                  {cart.items
                    .filter((item) => item.fulfillmentType === 'service')
                    .map((item) => (
                      <div key={item.id}>
                        <p className="mb-2 text-sm font-medium text-stone-950">{item.product.title}</p>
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

            <motion.section {...stepMotion(0.12)} className="rounded-lg border border-stone-200 bg-white p-5 sm:p-6">
              <SectionTitle step={paymentStepNumber} title="Payment" />
              <p className="mb-4 text-xs text-stone-500">Payments on EasyShop AI are simulated: no real charge is made and no card data leaves this page.</p>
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
                    className="mt-4 space-y-4 rounded-lg border border-stone-200 bg-stone-50 p-4"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                    <span>
                      {cardBrand(card.number) === 'other' ? 'Test card' : cardBrand(card.number).toUpperCase()} ·{' '}
                      <button
                        type="button"
                        className="underline underline-offset-4 hover:text-stone-900"
                        onClick={() => setCard((current) => ({ ...current, number: TEST_CARD_NUMBER }))}
                      >
                        Use the test card 4242…
                      </button>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5" /> Simulated payment
                    </span>
                  </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.section>

            <motion.section {...stepMotion(0.15)} className="rounded-lg border border-stone-200 bg-white p-5 sm:p-6">
              <SectionTitle step={paymentStepNumber + 1} title="Order notes" optional />
              <Field hint="Shared with every store in this order.">
                <Textarea value={notes} maxLength={1000} placeholder="Delivery instructions, gift notes, …" onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </motion.section>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <motion.div {...stepMotion(0.08)} className="rounded-lg border border-stone-200 bg-white p-6">
              <h2 className="font-serif text-xl text-stone-950">Order summary</h2>
              <div className="mt-4 max-h-80 space-y-5 overflow-y-auto pr-1">
                {cart.stores.map((group) => {
                  const currency = currencyOf(group.store.id);
                  const discount = discounts[group.store.id];
                  return (
                    <div key={group.store.id}>
                      <p className="text-xs font-medium uppercase tracking-wider text-stone-500">{group.store.name}</p>
                      <ul className="mt-2 space-y-1">
                        {group.items.map((item) => (
                          <li key={item.id} className="flex items-start justify-between gap-3 text-sm">
                            <span className="min-w-0 text-stone-700">
                              <span className="truncate">{item.product.title}</span>
                              {item.variant ? <span className="text-stone-500"> · {item.variant.title}</span> : null}{' '}
                              <span className="text-stone-500">× {item.quantity}</span>
                            </span>
                            <span className="shrink-0 tabular-nums text-stone-900">{formatMoney(item.lineTotalCents, currency)}</span>
                          </li>
                        ))}
                      </ul>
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
                          <Check className="h-3.5 w-3.5" /> {discount.code} saves {formatMoney(discount.discountCents ?? 0, currency)}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <dl className="mt-4 space-y-2 border-t border-stone-200 pt-4 text-sm">
                <Row label="Subtotal" value={formatMoney(cart.totals.subtotalCents)} />
                {cart.totals.discountCents > 0 ? <Row label="Discount" value={formatSignedMoney(-cart.totals.discountCents)} valueClass="text-emerald-700" /> : null}
                {codeDiscountCents > 0 ? (
                  <Row label={cart.totals.discountCents > 0 ? 'Promo codes' : 'Discount'} value={formatSignedMoney(-codeDiscountCents)} valueClass="text-emerald-700" />
                ) : null}
                <Row label="Shipping" value={formatMoney(cart.totals.shippingCents)} />
                {cart.totals.taxCents > 0 ? <Row label="Tax" value={formatMoney(cart.totals.taxCents)} /> : null}
                <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-base font-semibold text-stone-950">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatMoney(payableTotal)}</dd>
                </div>
              </dl>
              <Button size="lg" className="mt-5 w-full" onClick={() => void placeOrder()} loading={submitting}>
                {paymentMethod === 'simulated_card' ? `Pay ${formatMoney(payableTotal)}` : `Place order · ${formatMoney(payableTotal)}`}
              </Button>
              <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-stone-500">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Prices, stock and totals are verified by the server when the order is placed. Submitting twice creates only one
                order per store.
              </p>
              <div className="mt-3 text-center">
                <Link href="/cart" className="link-underline text-xs text-stone-600 hover:text-stone-950">
                  Back to cart
                </Link>
              </div>
            </motion.div>
          </aside>
        </div>
      )}
    </>
  );
}

function SectionTitle({ step, title, optional = false }: { step: number; title: string; optional?: boolean }) {
  return (
    <h2 className="mb-4 flex items-center gap-3 font-serif text-lg text-stone-950">
      <span className="grid h-7 w-7 place-items-center rounded-md bg-stone-950 text-xs font-semibold tabular-nums text-white">
        {step}
      </span>
      {title}
      {optional ? <span className="text-xs font-normal text-stone-500">Optional</span> : null}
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
      className={`btn-motion rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
        active ? 'bg-white text-stone-950 shadow-xs' : 'text-stone-600 hover:text-stone-950'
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
      className={`btn-motion rounded-lg border p-4 text-left transition ${
        active ? 'border-stone-950 bg-stone-50 ring-1 ring-stone-950' : 'border-stone-200 hover:border-stone-400'
      }`}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-stone-950">
        {icon}
        {title}
      </span>
      <span className="mt-1 block text-xs text-stone-600">{description}</span>
    </button>
  );
}

function Row({ label, value, valueClass = 'text-stone-900' }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-stone-600">{label}</dt>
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
