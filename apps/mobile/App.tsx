import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { CartProvider } from './src/context/CartContext';
import { AppNavigator, navigationRef } from './src/navigation/AppNavigator';
import {
  navigateNotificationRoute,
  routeFromNotificationResponse,
  useSafeNotificationResponse,
} from './src/lib/push';

export default function App() {
  // Tap routing: a tapped push ("your order shipped" etc.) lands on the
  // screen its server-side link points at; unmappable/external links are
  // rejected by the route parser, so nothing happens for unsafe payloads.
  //
  // Launch-crash fix (owner 2026-12-07): this used to call
  // `useLastNotificationResponse()` from a STATIC expo-notifications import
  // plus a module-scope `setupNotificationHandler()` — both initialized the
  // notifications native module at startup, which crashed the whole process
  // when Firebase was unconfigured (no google-services.json). Now the module
  // is touched lazily and guarded: the app always launches; push degrades to
  // a no-op until Firebase is provisioned.
  const lastResponse = useSafeNotificationResponse();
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
