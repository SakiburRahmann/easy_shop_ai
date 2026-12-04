import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { CartDTO, ProductDTO, StoreDTO } from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, getOrCreateGuestToken } from '../lib/api';
import { getSupabaseClient } from '../lib/supabase';
import { useAuth } from './AuthContext';

export interface NotificationItem {
  id: string;
  storeId: string | null;
  type: string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

interface CartContextValue {
  cart: CartDTO;
  totalItems: number;
  subtotalCents: number;
  loading: boolean;
  compareIds: string[];
  wishlistIds: string[];
  followedStoreIds: string[];
  notifications: NotificationItem[];
  unreadCount: number;
  refreshCart: () => Promise<void>;
  refreshEngagement: () => Promise<void>;
  addItem: (input: {
    productId: string;
    variantId?: string | null;
    quantity?: number;
    serviceSlot?: { date?: string; startTime: string; endTime: string; available: boolean } | null;
  }) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  toggleCompare: (productId: string) => void;
  clearCompare: () => void;
  toggleWishlist: (productId: string) => Promise<void>;
  toggleFollowStore: (storeId: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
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
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [followedStoreIds, setFollowedStoreIds] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const refreshCart = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiGet<CartDTO>('/cart');
      setCart(data);
    } catch {
      // Preserve last cart
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshEngagement = useCallback(async () => {
    if (!user) {
      setWishlistIds([]);
      setFollowedStoreIds([]);
      setNotifications([]);
      return;
    }
    try {
      const [wishRes, followRes, notifRes] = await Promise.allSettled([
        apiGet<{ products: ProductDTO[] }>('/me/wishlist'),
        apiGet<{ stores: StoreDTO[] }>('/me/following'),
        apiGet<NotificationItem[]>('/notifications'),
      ]);
      if (wishRes.status === 'fulfilled') {
        setWishlistIds((wishRes.value.data?.products ?? []).map((p) => p.id));
      }
      if (followRes.status === 'fulfilled') {
        setFollowedStoreIds((followRes.value.data?.stores ?? []).map((s) => s.id));
      }
      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value.data ?? []);
      }
    } catch {
      // Non-blocking
    }
  }, [user]);

  useEffect(() => {
    void refreshCart();
    void refreshEngagement();
  }, [user?.id, refreshCart, refreshEngagement]);

  useEffect(() => {
    if (!user?.id) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`mobile-notifs-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => {
          void refreshEngagement();
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, refreshEngagement]);

  const addItem = useCallback(
    async (input: {
      productId: string;
      variantId?: string | null;
      quantity?: number;
      serviceSlot?: { date?: string; startTime: string; endTime: string; available: boolean } | null;
    }) => {
      const guestToken = await getOrCreateGuestToken();
      await apiPost('/cart/items', {
        productId: input.productId,
        variantId: input.variantId ?? null,
        quantity: input.quantity ?? 1,
        serviceSlot: input.serviceSlot ?? null,
        guestToken,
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

  const toggleCompare = useCallback((productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 4) return [...prev.slice(1), productId];
      return [...prev, productId];
    });
  }, []);

  const clearCompare = useCallback(() => setCompareIds([]), []);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!user) return;
      const exists = wishlistIds.includes(productId);
      if (exists) {
        setWishlistIds((prev) => prev.filter((id) => id !== productId));
        await apiDelete(`/me/wishlist/${productId}`);
      } else {
        setWishlistIds((prev) => [...prev, productId]);
        await apiPost(`/me/wishlist/${productId}`);
      }
    },
    [user, wishlistIds]
  );

  const toggleFollowStore = useCallback(
    async (storeId: string) => {
      if (!user) return;
      const exists = followedStoreIds.includes(storeId);
      if (exists) {
        setFollowedStoreIds((prev) => prev.filter((id) => id !== storeId));
        await apiDelete(`/stores/${storeId}/follow`);
      } else {
        setFollowedStoreIds((prev) => [...prev, storeId]);
        await apiPost(`/stores/${storeId}/follow`);
      }
    },
    [user, followedStoreIds]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await apiPost(`/notifications/${id}/read`);
    } catch {
      // Non-blocking
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <CartContext.Provider
      value={{
        cart,
        totalItems: cart.totals.itemCount,
        subtotalCents: cart.totals.subtotalCents,
        loading,
        compareIds,
        wishlistIds,
        followedStoreIds,
        notifications,
        unreadCount,
        refreshCart,
        refreshEngagement,
        addItem,
        updateQuantity,
        removeItem,
        toggleCompare,
        clearCompare,
        toggleWishlist,
        toggleFollowStore,
        markNotificationRead,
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
