'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost, getOrCreateGuestToken } from './api-client';
import { useAuth } from './auth-context';

export interface CartItemView {
  id: string;
  storeId: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  title: string;
  variantTitle?: string | null;
  imageUrl?: string | null;
  fulfillmentType: 'physical' | 'digital' | 'service';
  serviceSlot?: Record<string, unknown> | null;
}

export interface CartStoreGroup {
  storeId: string;
  storeName: string;
  storeSlug: string;
  subtotalCents: number;
  items: CartItemView[];
}

export interface CartState {
  id: string | null;
  groups: CartStoreGroup[];
  totalItems: number;
  subtotalCents: number;
}

interface CartContextValue {
  cart: CartState;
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

const EMPTY_CART: CartState = { id: null, groups: [], totalItems: 0, subtotalCents: 0 };
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartState>(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiGet<CartState>('/cart');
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
    <CartContext.Provider value={{ cart, loading, refreshCart, addItem, updateQuantity, removeItem }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
