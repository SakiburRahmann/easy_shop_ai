'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { CartDTO } from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, getOrCreateGuestToken } from './api-client';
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

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartDTO>(EMPTY_CART);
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

  useEffect(() => {
    void refreshCart();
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
    },
    [refreshCart]
  );

  const updateQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      await apiPatch(`/cart/items/${itemId}`, { quantity });
      await refreshCart();
    },
    [refreshCart]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      await apiDelete(`/cart/items/${itemId}`);
      await refreshCart();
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
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
