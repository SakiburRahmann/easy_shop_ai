import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { CartDTO, CartItemDTO, ProductDTO, StoreDTO } from '@easyshop/shared';
import { apiDelete, apiGet, apiPatch, apiPost, getOrCreateGuestToken } from '../lib/api';
import { showLocalNotification } from '../lib/push';
import {
  prunePromosForStores,
  type AppliedPromo,
  type ServiceSlotValue,
} from '../lib/commerce-helpers';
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
  appliedPromos: Record<string, AppliedPromo>;
  compareIds: string[];
  wishlistIds: string[];
  wishlistProducts: ProductDTO[];
  followedStoreIds: string[];
  followedStores: StoreDTO[];
  notifications: NotificationItem[];
  unreadCount: number;
  refreshCart: () => Promise<void>;
  refreshEngagement: () => Promise<void>;
  addItem: (input: {
    productId: string;
    variantId?: string | null;
    quantity?: number;
    serviceSlot?: ServiceSlotValue | null;
  }) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  replaceItemSlot: (item: CartItemDTO, slot: ServiceSlotValue) => Promise<void>;
  applyPromoCode: (storeId: string, code: string, subtotalCents: number) => Promise<AppliedPromo>;
  removePromoCode: (storeId: string) => void;
  clearAppliedPromos: () => void;
  toggleCompare: (productId: string) => void;
  clearCompare: () => void;
  toggleWishlist: (productId: string) => Promise<void>;
  toggleFollowStore: (storeId: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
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
  const [appliedPromos, setAppliedPromos] = useState<Record<string, AppliedPromo>>({});
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [wishlistProducts, setWishlistProducts] = useState<ProductDTO[]>([]);
  const [followedStoreIds, setFollowedStoreIds] = useState<string[]>([]);
  const [followedStores, setFollowedStores] = useState<StoreDTO[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  // Ids already shown to this user, so a refresh never repeats an alert.
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsLoadedRef = useRef(false);

  const refreshCart = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiGet<CartDTO>('/cart');
      setCart(data);
      const activeIds = (data.stores ?? []).map((s) => s.store.id);
      setAppliedPromos((prev) => prunePromosForStores(prev, activeIds));
    } catch {
      // Preserve last cart
    } finally {
      setLoading(false);
    }
  }, []);

  // Re-validate any applied promo codes if a store's subtotal changes (e.g. qty edit).
  const storeSubtotalsKey = cart.stores.map((s) => `${s.store.id}:${s.subtotalCents}`).join('|');
  useEffect(() => {
    const entries = Object.entries(appliedPromos);
    if (entries.length === 0 || cart.stores.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const [storeId, promo] of entries) {
        const storeGroup = cart.stores.find((s) => s.store.id === storeId);
        if (!storeGroup) continue;
        try {
          const { data } = await apiPost<AppliedPromo>('/discounts/validate', {
            storeId,
            code: promo.code,
            subtotalCents: storeGroup.subtotalCents,
          });
          if (!cancelled && data.discountCents !== promo.discountCents) {
            setAppliedPromos((prev) => ({
              ...prev,
              [storeId]: {
                code: data.code,
                discountCents: data.discountCents,
                type: data.type,
                value: data.value,
              },
            }));
          }
        } catch {
          if (!cancelled) {
            setAppliedPromos((prev) => {
              const next = { ...prev };
              delete next[storeId];
              return next;
            });
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeSubtotalsKey]);

  const refreshEngagement = useCallback(async () => {
    if (!user) {
      setWishlistIds([]);
      setWishlistProducts([]);
      setFollowedStoreIds([]);
      setFollowedStores([]);
      setNotifications([]);
      seenNotificationIdsRef.current = new Set();
      notificationsLoadedRef.current = false;
      return;
    }
    try {
      const [wishRes, followRes, notifRes] = await Promise.allSettled([
        apiGet<{ products: ProductDTO[] }>('/me/wishlist'),
        apiGet<{ stores: StoreDTO[] }>('/me/following'),
        apiGet<NotificationItem[]>('/notifications'),
      ]);
      if (wishRes.status === 'fulfilled') {
        const prods = wishRes.value.data?.products ?? [];
        setWishlistProducts(prods);
        setWishlistIds(prods.map((p) => p.id));
      }
      if (followRes.status === 'fulfilled') {
        const stores = followRes.value.data?.stores ?? [];
        setFollowedStores(stores);
        setFollowedStoreIds(stores.map((s) => s.id));
      }
      if (notifRes.status === 'fulfilled') {
        const rows = notifRes.value.data ?? [];
        setNotifications(rows);
        const seen = seenNotificationIdsRef.current;
        const fresh = rows.filter((n) => !seen.has(n.id));
        for (const n of rows) seen.add(n.id);
        if (notificationsLoadedRef.current) {
          // New row(s) after the first load: raise a local notification so a
          // signed-in seller sees chat requests/escalations even while the
          // app is foregrounded on another screen. (Background delivery
          // rides the Expo push token registered in AuthContext.)
          for (const n of fresh.filter((row) => !row.isRead).slice(0, 3)) {
            void showLocalNotification({ title: n.title, body: n.body, link: n.link });
          }
        }
        notificationsLoadedRef.current = true;
      }
    } catch {
      // Non-blocking
    }
  }, [user]);

  useEffect(() => {
    void refreshCart();
    void refreshEngagement();
  }, [user?.id, refreshCart, refreshEngagement]);

  // Catch up on notifications missed while the app was in the background
  // (realtime can be suspended there) as soon as the app comes forward.
  useEffect(() => {
    if (!user?.id) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshEngagement();
    });
    return () => subscription.remove();
  }, [user?.id, refreshEngagement]);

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
      serviceSlot?: ServiceSlotValue | null;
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

  const replaceItemSlot = useCallback(
    async (item: CartItemDTO, slot: ServiceSlotValue) => {
      const guestToken = await getOrCreateGuestToken();
      await apiPost('/cart/items', {
        productId: item.productId,
        variantId: item.variantId ?? null,
        quantity: item.quantity,
        serviceSlot: slot,
        guestToken,
      });
      try {
        await apiDelete(`/cart/items/${item.id}`);
      } catch {
        // If replacement merged cleanly or item already removed, refreshCart syncs state.
      }
      await refreshCart();
    },
    [refreshCart]
  );

  const applyPromoCode = useCallback(
    async (storeId: string, rawCode: string, subtotalCents: number): Promise<AppliedPromo> => {
      const code = rawCode.trim().toUpperCase();
      const { data } = await apiPost<AppliedPromo>('/discounts/validate', {
        storeId,
        code,
        subtotalCents,
      });
      const promo: AppliedPromo = {
        code: data.code,
        discountCents: data.discountCents,
        type: data.type,
        value: data.value,
      };
      setAppliedPromos((prev) => ({ ...prev, [storeId]: promo }));
      return promo;
    },
    []
  );

  const removePromoCode = useCallback((storeId: string) => {
    setAppliedPromos((prev) => {
      const next = { ...prev };
      delete next[storeId];
      return next;
    });
  }, []);

  const clearAppliedPromos = useCallback(() => {
    setAppliedPromos({});
  }, []);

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
      const prevIds = wishlistIds;
      const prevProducts = wishlistProducts;
      if (exists) {
        setWishlistIds((prev) => prev.filter((id) => id !== productId));
        setWishlistProducts((prev) => prev.filter((p) => p.id !== productId));
        try {
          await apiDelete(`/me/wishlist/${productId}`);
        } catch (err) {
          setWishlistIds(prevIds);
          setWishlistProducts(prevProducts);
          throw err;
        }
      } else {
        setWishlistIds((prev) => [...prev, productId]);
        try {
          await apiPost(`/me/wishlist/${productId}`);
          await refreshEngagement();
        } catch (err) {
          setWishlistIds(prevIds);
          throw err;
        }
      }
    },
    [user, wishlistIds, wishlistProducts, refreshEngagement]
  );

  const toggleFollowStore = useCallback(
    async (storeId: string) => {
      if (!user) return;
      const exists = followedStoreIds.includes(storeId);
      const prevIds = followedStoreIds;
      const prevStores = followedStores;
      if (exists) {
        setFollowedStoreIds((prev) => prev.filter((id) => id !== storeId));
        setFollowedStores((prev) => prev.filter((s) => s.id !== storeId));
        try {
          await apiDelete(`/stores/${storeId}/follow`);
        } catch (err) {
          setFollowedStoreIds(prevIds);
          setFollowedStores(prevStores);
          throw err;
        }
      } else {
        setFollowedStoreIds((prev) => [...prev, storeId]);
        try {
          await apiPost(`/stores/${storeId}/follow`);
          await refreshEngagement();
        } catch (err) {
          setFollowedStoreIds(prevIds);
          throw err;
        }
      }
    },
    [user, followedStoreIds, followedStores, refreshEngagement]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await apiPost(`/notifications/${id}/read`);
    } catch {
      // Non-blocking
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const prevSnapshot = notifications;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await apiPost('/notifications/read-all');
    } catch (err) {
      setNotifications(prevSnapshot);
      throw err;
    }
  }, [notifications]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <CartContext.Provider
      value={{
        cart,
        totalItems: cart.totals.itemCount,
        subtotalCents: cart.totals.subtotalCents,
        loading,
        appliedPromos,
        compareIds,
        wishlistIds,
        wishlistProducts,
        followedStoreIds,
        followedStores,
        notifications,
        unreadCount,
        refreshCart,
        refreshEngagement,
        addItem,
        updateQuantity,
        removeItem,
        replaceItemSlot,
        applyPromoCode,
        removePromoCode,
        clearAppliedPromos,
        toggleCompare,
        clearCompare,
        toggleWishlist,
        toggleFollowStore,
        markNotificationRead,
        markAllNotificationsRead,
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
