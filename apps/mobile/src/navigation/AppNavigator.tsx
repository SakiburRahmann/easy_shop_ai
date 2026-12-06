import React from 'react';
import {
  NavigationContainer,
  createNavigationContainerRef,
  type LinkingOptions,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  User,
} from 'lucide-react-native';
import type {
  AccountStackParamList,
  CartStackParamList,
  MarketplaceStackParamList,
  RootTabParamList,
  StoresStackParamList,
} from './types';
import { useCart } from '../context/CartContext';
import { COLORS } from '../lib/theme';
import { WEB_APP_URL } from '../lib/api';
import { HomeScreen } from '../screens/HomeScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { CompareScreen } from '../screens/CompareScreen';
import { ProductDetailScreen } from '../screens/ProductDetailScreen';
import { StorefrontScreen } from '../screens/StorefrontScreen';
import { StoresDirectoryScreen } from '../screens/StoresDirectoryScreen';
import { PlatformAIScreen } from '../screens/PlatformAIScreen';
import { CartScreen } from '../screens/CartScreen';
import { CheckoutScreen } from '../screens/CheckoutScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { OrderDetailScreen } from '../screens/OrderDetailScreen';
import { AccountScreen } from '../screens/AccountScreen';
import { SellerDashboardScreen } from '../screens/SellerDashboardScreen';

const Tab = createBottomTabNavigator<RootTabParamList>();
const MarketStack = createNativeStackNavigator<MarketplaceStackParamList>();
const StoreStack = createNativeStackNavigator<StoresStackParamList>();
const CartStack = createNativeStackNavigator<CartStackParamList>();
const AccountStack = createNativeStackNavigator<AccountStackParamList>();

const headerStyle = {
  headerStyle: { backgroundColor: COLORS.surface },
  headerTintColor: COLORS.ink,
  headerShadowVisible: false,
};

function MarketplaceNavigator() {
  return (
    <MarketStack.Navigator screenOptions={headerStyle}>
      <MarketStack.Screen name="Home" component={HomeScreen} options={{ title: 'EasyShop AI' }} />
      <MarketStack.Screen name="Search" component={SearchScreen} options={{ title: 'Search Catalog' }} />
      <MarketStack.Screen name="Compare" component={CompareScreen} options={{ title: 'Compare Products' }} />
      <MarketStack.Screen
        name="ProductDetail"
        component={ProductDetailScreen}
        options={{ title: 'Product Details' }}
      />
      <MarketStack.Screen
        name="Storefront"
        component={StorefrontScreen}
        options={{ title: 'Storefront' }}
      />
    </MarketStack.Navigator>
  );
}

function StoresNavigator() {
  return (
    <StoreStack.Navigator screenOptions={headerStyle}>
      <StoreStack.Screen
        name="StoresDirectory"
        component={StoresDirectoryScreen}
        options={{ title: 'Browse All Stores' }}
      />
      <StoreStack.Screen
        name="Storefront"
        component={StorefrontScreen}
        options={{ title: 'Storefront' }}
      />
      <StoreStack.Screen
        name="ProductDetail"
        component={ProductDetailScreen}
        options={{ title: 'Product Details' }}
      />
    </StoreStack.Navigator>
  );
}

function CartNavigator() {
  return (
    <CartStack.Navigator screenOptions={headerStyle}>
      <CartStack.Screen name="Cart" component={CartScreen} options={{ title: 'Shopping Cart' }} />
      <CartStack.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
      <CartStack.Screen name="Orders" component={OrdersScreen} options={{ title: 'My Orders' }} />
      <CartStack.Screen
        name="OrderDetail"
        component={OrderDetailScreen}
        options={{ title: 'Order Details' }}
      />
    </CartStack.Navigator>
  );
}

function AccountNavigator() {
  return (
    <AccountStack.Navigator screenOptions={headerStyle}>
      <AccountStack.Screen
        name="AccountHome"
        component={AccountScreen}
        options={{ title: 'Account & Profile' }}
      />
      <AccountStack.Screen name="Orders" component={OrdersScreen} options={{ title: 'My Orders' }} />
      <AccountStack.Screen
        name="OrderDetail"
        component={OrderDetailScreen}
        options={{ title: 'Order Details' }}
      />
      <AccountStack.Screen
        name="SellerDashboard"
        component={SellerDashboardScreen}
        options={{ title: 'Seller Studio' }}
      />
    </AccountStack.Navigator>
  );
}

const linking: LinkingOptions<RootTabParamList> = {
  prefixes: ['easyshop://', WEB_APP_URL],
  config: {
    screens: {
      MarketplaceTab: {
        screens: {
          ProductDetail: 'product/:idOrSlug',
          Search: 'search',
        },
      },
      StoresTab: {
        screens: {
          StoresDirectory: 'stores',
          Storefront: 'store/:slug',
        },
      },
      CartTab: {
        screens: {
          Cart: 'cart',
          Orders: 'orders',
        },
      },
    },
  },
};

// Ref for out-of-tree navigation — push-notification taps route through it
// (src/lib/push.ts) so a tapped "your order shipped" lands on the right screen.
export const navigationRef = createNavigationContainerRef<RootTabParamList>();

export function AppNavigator() {
  const { totalItems, unreadCount } = useCart();

  return (
    <NavigationContainer ref={navigationRef} linking={linking}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: COLORS.primary,
          tabBarInactiveTintColor: COLORS.inkMuted,
          tabBarStyle: {
            backgroundColor: COLORS.surface,
            borderTopColor: COLORS.border,
          },
        }}
      >
        <Tab.Screen
          name="MarketplaceTab"
          component={MarketplaceNavigator}
          options={{
            title: 'Shop',
            tabBarIcon: ({ color, size }) => <ShoppingBag size={size} color={color} />,
          }}
        />
        <Tab.Screen
          name="StoresTab"
          component={StoresNavigator}
          options={{
            title: 'Stores',
            tabBarIcon: ({ color, size }) => <Store size={size} color={color} />,
          }}
        />
        <Tab.Screen
          name="PlatformAITab"
          component={PlatformAIScreen}
          options={{
            title: 'AI Search',
            headerShown: true,
            headerStyle: { backgroundColor: COLORS.surface },
            headerTitle: 'EasyShop AI',
            tabBarIcon: ({ color, size }) => <Sparkles size={size} color={color} />,
          }}
        />
        <Tab.Screen
          name="CartTab"
          component={CartNavigator}
          options={{
            title: 'Cart',
            tabBarBadge: totalItems > 0 ? totalItems : undefined,
            tabBarIcon: ({ color, size }) => <ShoppingCart size={size} color={color} />,
          }}
        />
        <Tab.Screen
          name="AccountTab"
          component={AccountNavigator}
          options={{
            title: 'Account',
            tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
            tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
