'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarClock, ShoppingBag } from 'lucide-react';
import type { CartItemDTO } from '@easyshop/shared';
import { useCart } from '@/lib/cart-context';
import { errorMessage } from '@/features/commerce/api';
import { replaceItemSlot } from '@/features/commerce/cart-actions';
import { formatMoney, formatSignedMoney, pluralize } from '@/features/commerce/format';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { CartLineRow, FreeShippingNote } from '@/features/commerce/components/cart-parts';
import { ServiceSlotPicker, type CartServiceSlot } from '@/features/commerce/components/service-slot-picker';
import { Button, ErrorState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

function CartView() {
  const { cart, loading, refreshCart, updateQuantity, removeItem, addItem } = useCart();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickingFor, setPickingFor] = useState<string | null>(null);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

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

  const isEmpty = cart.items.length === 0;
  const showSkeleton = loading && isEmpty;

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
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-stone-400" />
          <h2 className="mt-4 font-serif text-2xl text-stone-950">Your cart is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
            Browse the stores on EasyShop AI, or search the marketplace for something you love.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link
              href="/stores"
              className="inline-flex items-center gap-2 rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800"
            >
              Browse stores <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-900 hover:border-stone-500"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-6">
            {error ? <ErrorState message={error} /> : null}
            {cart.stores.map((group) => {
              const storeHref = group.store.slug ? `/store/${group.store.slug}` : null;
              const currency = group.store.currency;
              return (
                <section key={group.store.id} className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-4">
                    {storeHref ? (
                      <Link href={storeHref} className="font-serif text-lg text-stone-950 hover:underline">
                        {group.store.name}
                      </Link>
                    ) : (
                      <h2 className="font-serif text-lg text-stone-950">{group.store.name}</h2>
                    )}
                    <FreeShippingNote subtotalCents={group.subtotalCents} thresholdCents={group.shippingProfile?.freeShippingThresholdCents ?? null} currency={currency} />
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
                  <footer className="grid grid-cols-2 gap-x-6 gap-y-1 border-t border-stone-100 bg-stone-50/60 px-5 py-4 text-sm sm:grid-cols-4">
                    <SummaryLine label="Subtotal" value={formatMoney(group.subtotalCents, currency)} />
                    <SummaryLine label="Shipping" value={formatMoney(group.shippingCents, currency)} hint={group.shippingProfile?.estimatedDays} />
                    <SummaryLine label="Tax" value={formatMoney(group.taxCents, currency)} />
                    <p className="col-span-2 text-right sm:col-span-1">
                      <span className="block text-xs text-stone-500">Store total</span>
                      <span className="font-semibold text-stone-950 tabular-nums">
                        {formatMoney(group.totalCents, currency)}
                      </span>
                    </p>
                  </footer>
                </section>
              );
            })}
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-stone-200 bg-white p-6">
              <h2 className="font-serif text-xl text-stone-950">Order summary</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <SummaryLine label="Subtotal" value={formatMoney(cart.totals.subtotalCents)} />
                {cart.totals.discountCents > 0 ? (
                  <SummaryLine label="Discount" value={formatSignedMoney(-cart.totals.discountCents)} valueClass="text-emerald-700" />
                ) : null}
                <SummaryLine label="Shipping" value={formatMoney(cart.totals.shippingCents)} />
                {cart.totals.taxCents > 0 ? <SummaryLine label="Tax" value={formatMoney(cart.totals.taxCents)} /> : null}
                <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-base font-semibold text-stone-950">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatMoney(cart.totals.totalCents)}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs leading-5 text-stone-500">
                Shipping and tax come from each store&apos;s shipping profile and are recalculated by the server whenever the cart
                changes. Discount codes are entered at checkout.
              </p>
              <Link
                href="/checkout"
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-stone-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-stone-800"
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

function SummaryLine({ label, value, hint, valueClass = 'text-stone-900' }: { label: string; value: string; hint?: string; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-stone-600">
        {label}
        {hint ? <span className="ml-1 text-xs text-stone-400">({hint})</span> : null}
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
