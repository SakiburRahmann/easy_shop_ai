import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { OrderDTO } from '@easyshop/shared';
import type { CartStackParamList } from '../navigation/types';
import { apiGet } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge, EmptyView, ErrorView, LoadingView, PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<CartStackParamList, 'Orders'>;

export function OrdersScreen({ navigation }: Props) {
  const { user } = useAuth();
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<OrderDTO[]>('/orders');
      setOrders(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const goToAccount = () => {
    const parent = navigation.getParent() as { navigate?: (screen: string) => void } | undefined;
    parent?.navigate?.('AccountTab');
  };

  const goToMarketplace = () => {
    const parent = navigation.getParent() as { navigate?: (screen: string) => void } | undefined;
    parent?.navigate?.('MarketplaceTab');
  };

  if (!user) {
    return (
      <View style={styles.signedOutWrap}>
        <EmptyView
          title="Sign in to view orders"
          subtitle="Track deliveries, access digital downloads, and manage returns."
          actionLabel="Go to Account"
          onAction={goToAccount}
        />
        <PrimaryButton
          label="Sign In / Create Account"
          onPress={() => navigation.getParent()?.navigate('AccountTab')}
          style={{ width: '100%' }}
        />
      </View>
    );
  }
  if (loading && !orders.length) return <LoadingView label="Loading orders..." />;
  if (error) return <ErrorView message={error} onRetry={() => void load()} />;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={{ padding: 14, gap: 12 }}
      data={orders}
      keyExtractor={(o) => o.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      ListEmptyComponent={
        <EmptyView
          title="No orders yet"
          subtitle="Your completed purchases will appear here."
          actionLabel="Browse Marketplace"
          onAction={goToMarketplace}
        />
      }
      renderItem={({ item }) => {
        const placedDate = new Date(item.createdAt).toLocaleDateString();
        const itemQty = item.items.reduce((sum, entry) => sum + entry.quantity, 0);
        return (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
          >
            <View style={styles.top}>
              <Text style={styles.orderNum}>#{item.orderNumber}</Text>
              <Badge
                label={item.status}
                tone={
                  item.status === 'delivered'
                    ? 'success'
                    : item.status === 'cancelled'
                      ? 'danger'
                      : 'primary'
                }
              />
            </View>
            <Text style={styles.store}>{item.storeName || 'Store Order'}</Text>
            <Text style={styles.meta}>
              Placed {placedDate} · {itemQty} item{itemQty === 1 ? '' : 's'} · Total {formatMoney(item.totalCents)}
            </Text>
            {item.trackingNumber ? (
              <Text style={styles.tracking}>Tracking: {item.trackingNumber}</Text>
            ) : null}
          </TouchableOpacity>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  signedOutWrap: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    padding: 20,
    gap: 12,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 6,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderNum: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  store: { fontSize: 14, fontWeight: '600', color: COLORS.inkSoft },
  meta: { fontSize: 12, color: COLORS.inkMuted },
  tracking: { fontSize: 12, fontWeight: '600', color: COLORS.primary },
});
