'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { CartDTO } from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, getOrCreateGuestToken, rotateGuestToken } from './api-client';
import { useAuth } from './auth-context';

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
      await apiPost('/cart/items', {
        productId: input.productId,
        variantId: input.variantId ?? null,
        quantity: input.quantity ?? 1,
        serviceSlot: input.serviceSlot ?? null,
        guestToken: getOrCreateGuestToken(),
      });
      await refreshCart();
      setAnnouncement(`Added to cart: ${input.quantity ?? 1} item${(input.quantity ?? 1) === 1 ? '' : 's'}`);
    },
    [refreshCart]
  );

  const updateQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      await apiPatch(`/cart/items/${itemId}`, { quantity });
      await refreshCart();
      setAnnouncement('Cart quantity updated');
    },
    [refreshCart]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      await apiDelete(`/cart/items/${itemId}`);
      await refreshCart();
      setAnnouncement('Item removed from cart');
    },
    [refreshCart]
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        totalItems: cart.totals.itemCount,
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
