import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useLastNotificationResponse } from 'expo-notifications';
import { AuthProvider } from './src/context/AuthContext';
import { CartProvider } from './src/context/CartContext';
import { AppNavigator, navigationRef } from './src/navigation/AppNavigator';
import {
  navigateNotificationRoute,
  routeFromNotificationResponse,
  setupNotificationHandler,
} from './src/lib/push';

// Show the alert banner while the app is foregrounded (idempotent).
setupNotificationHandler();

export default function App() {
  // Tap routing: a tapped push ("your order shipped" etc.) lands on the
  // screen its server-side link points at; unmappable/external links are
  // rejected by the route parser, so nothing happens for unsafe payloads.
  const lastResponse = useLastNotificationResponse();
  useEffect(() => {
    const current = navigationRef.current;
    navigateNotificationRoute(
      current
        ? {
            navigateTab: (name) => current.navigate(name as never),
            navigate: (name, params) =>
              (current as unknown as { navigate: (n: string, p?: Record<string, unknown>) => void }).navigate(
                name,
                params
              ),
          }
        : null,
      routeFromNotificationResponse(lastResponse)
    );
  }, [lastResponse]);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <CartProvider>
          <StatusBar style="dark" />
          <AppNavigator />
        </CartProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
