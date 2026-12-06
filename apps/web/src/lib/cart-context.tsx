'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { CartDTO } from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, getOrCreateGuestToken, rotateGuestToken } from './api-client';
import { useAuth } from './auth-context';
import { asCartDTO, displayItemCount } from './cart-mutation-response';

interface CartContextValue {
  cart: CartDTO;
  totalItems: number;
  subtotalCents: number;
  loading: boolean;
  refreshCart: () => Promise<void>;
  addItem: (input: {
    productId: string;
    variantId?: string | null;
    quantity?: number;
    serviceSlot?: { date?: string; startTime: string; endTime: string; available: boolean } | null;
  }) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
}

const EMPTY_CART: CartDTO = {
  id: null,
  items: [],
  stores: [],
  totals: {
    itemCount: 0,
    subtotalCents: 0,
    discountCents: 0,
    shippingCents: 0,
    taxCents: 0,
    totalCents: 0,
  },
};

const CartContext = createContext<CartContextValue | null>(null);

let mergedForUser: string | null = null;

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartDTO>(EMPTY_CART);
  const [announcement, setAnnouncement] = useState('');
  const [loading, setLoading] = useState(false);
  // Optimistic badge bumps still in flight (see addItem). Tracked as a separate
  // integer — never folded into the cart object — so concurrent adds compose
  // correctly and a failed add can never clobber cart state that another
  // in-flight add already reconciled from its server response.
  const [pendingBump, setPendingBump] = useState(0);

  const refreshCart = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiGet<CartDTO>('/cart');
      setCart(data);
    } catch {
      // Keep current cart state if API unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  // The guest cart is merged before the first fetch of a signed-in session, so
  // the badge and the cart page never show the account's pre-merge cart. The
  // merge runs once per user per tab; an empty guest cart is a harmless no-op.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (user?.id && mergedForUser !== user.id) {
        try {
          await apiPost('/cart/merge', { guestToken: getOrCreateGuestToken() });
          mergedForUser = user.id;
          rotateGuestToken();
        } catch {
          // The endpoint being unavailable must not block showing the cart.
        }
      }
      if (cancelled) return;
      await refreshCart();
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, refreshCart]);

  const addItem = useCallback(
    async (input: {
      productId: string;
      variantId?: string | null;
      quantity?: number;
      serviceSlot?: { date?: string; startTime: string; endTime: string; available: boolean } | null;
    }) => {
      const quantity = input.quantity ?? 1;
      // Instant badge feedback: the POST round trip takes ~2s on production,
      // and a silent 2s gap after "Add to cart" reads as a dead button.
      setPendingBump((d) => d + quantity);
      try {
        const { data } = await apiPost<CartDTO>('/cart/items', {
          productId: input.productId,
          variantId: input.variantId ?? null,
          quantity,
          serviceSlot: input.serviceSlot ?? null,
          guestToken: getOrCreateGuestToken(),
        });
        // POST /cart/items already returns the full updated cart — use it
        // directly instead of paying for another GET /cart round trip.
        const nextCart = asCartDTO(data);
        if (nextCart) setCart(nextCart);
        else await refreshCart();
        setAnnouncement(`Added to cart: ${quantity} item${quantity === 1 ? '' : 's'}`);
      } finally {
        setPendingBump((d) => Math.max(0, d - quantity));
      }
    },
    [refreshCart]
  );

  const updateQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      // PATCH /cart/items/:id returns the full updated cart — no re-GET needed.
      const { data } = await apiPatch<CartDTO>(`/cart/items/${itemId}`, { quantity });
      const nextCart = asCartDTO(data);
      if (nextCart) setCart(nextCart);
      else await refreshCart();
      setAnnouncement('Cart quantity updated');
    },
    [refreshCart]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      // DELETE /cart/items/:id returns the full updated cart — no re-GET needed.
      const { data } = await apiDelete<CartDTO>(`/cart/items/${itemId}`);
      const nextCart = asCartDTO(data);
      if (nextCart) setCart(nextCart);
      else await refreshCart();
      setAnnouncement('Item removed from cart');
    },
    [refreshCart]
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        totalItems: displayItemCount(cart.totals.itemCount, pendingBump),
        subtotalCents: cart.totals.subtotalCents,
        loading,
        refreshCart,
        addItem,
        updateQuantity,
        removeItem,
      }}
    >
      {/* Screen-reader announcement for cart mutations (a11y): changes announced politely */}
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
