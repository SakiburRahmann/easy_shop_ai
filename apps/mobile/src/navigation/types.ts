import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootTabParamList = {
  MarketplaceTab: NavigatorScreenParams<MarketplaceStackParamList> | undefined;
  StoresTab: NavigatorScreenParams<StoresStackParamList> | undefined;
  PlatformAITab: undefined;
  CartTab: NavigatorScreenParams<CartStackParamList> | undefined;
  AccountTab: NavigatorScreenParams<AccountStackParamList> | undefined;
};

export type MarketplaceStackParamList = {
  Home: undefined;
  Search: {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    maxPriceCents?: number;
    minPriceCents?: number;
    sort?: string;
  };
  Compare: { productIds: string[] };
  ProductDetail: { idOrSlug: string; storeSlug?: string };
  Storefront: { slug: string; storeId?: string };
};

export type StoresStackParamList = {
  StoresDirectory: {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    sort?: string;
  };
  Storefront: { slug: string; storeId?: string };
  ProductDetail: { idOrSlug: string; storeSlug?: string };
};

export type CartStackParamList = {
  Cart: undefined;
  Checkout: undefined;
  Orders: undefined;
  OrderDetail: { orderId: string };
};

export type AccountStackParamList = {
  AccountHome: undefined;
  Orders: undefined;
  OrderDetail: { orderId: string };
  SellerDashboard:
    | { initialStoreId?: string; initialTab?: 'chats'; initialConversationId?: string }
    | undefined;
};
