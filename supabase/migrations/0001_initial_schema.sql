-- EasyShop AI: Initial Schema, Indexes, RPCs, Triggers, Storage & RLS
-- Version: 0001
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. UTILITY TRIGGERS & HELPERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. PROFILES & AUTH SYNC
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'seller', 'super_admin')),
  saved_addresses JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url',
    CASE
      WHEN NEW.email = 'sakiburrahmannnn@gmail.com' THEN 'super_admin'
      ELSE 'customer'
    END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper for RLS super_admin check
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin'
  );
$$;

-- ============================================================================
-- 3. STORES & STORE WEBSITES (PAGE-BUILDER AST)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL,
  subcategory_id TEXT NOT NULL,
  logo_url TEXT,
  cover_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'suspended')),
  is_featured BOOLEAN NOT NULL DEFAULT false,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  rating_count INTEGER NOT NULL DEFAULT 0,
  follower_count INTEGER NOT NULL DEFAULT 0,
  product_count INTEGER NOT NULL DEFAULT 0,
  sales_count INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  seo_title TEXT,
  seo_description TEXT,
  og_image_url TEXT,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(tagline, '') || ' ' || coalesce(description, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_stores_owner ON public.stores(owner_id);
CREATE INDEX IF NOT EXISTS idx_stores_slug ON public.stores(slug);
CREATE INDEX IF NOT EXISTS idx_stores_category ON public.stores(category_id, subcategory_id);
CREATE INDEX IF NOT EXISTS idx_stores_status_featured ON public.stores(status, is_featured, rating_avg DESC);
CREATE INDEX IF NOT EXISTS idx_stores_search ON public.stores USING GIN(search_vector);

DROP TRIGGER IF EXISTS trg_stores_updated_at ON public.stores;
CREATE TRIGGER trg_stores_updated_at
  BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.store_websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL UNIQUE REFERENCES public.stores(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL DEFAULT 'minimal-editorial',
  draft_ast JSONB NOT NULL,
  published_ast JSONB,
  published_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_store_websites_store ON public.store_websites(store_id);

DROP TRIGGER IF EXISTS trg_store_websites_updated_at ON public.store_websites;
CREATE TRIGGER trg_store_websites_updated_at
  BEFORE UPDATE ON public.store_websites
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. COLLECTIONS, PRODUCTS & VARIANTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_collections_store ON public.collections(store_id, sort_order);

DROP TRIGGER IF EXISTS trg_collections_updated_at ON public.collections;
CREATE TRIGGER trg_collections_updated_at
  BEFORE UPDATE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  fulfillment_type TEXT NOT NULL DEFAULT 'physical' CHECK (fulfillment_type IN ('physical', 'digital', 'service')),
  category_id TEXT NOT NULL,
  subcategory_id TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  compare_at_price_cents INTEGER CHECK (compare_at_price_cents IS NULL OR compare_at_price_cents >= 0),
  cost_cents INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
  sku TEXT,
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  track_inventory BOOLEAN NOT NULL DEFAULT true,
  digital_file_url TEXT,
  service_duration_mins INTEGER,
  service_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  wholesale_tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived', 'suspended')),
  is_featured BOOLEAN NOT NULL DEFAULT false,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  rating_count INTEGER NOT NULL DEFAULT 0,
  sales_count INTEGER NOT NULL DEFAULT 0,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(subtitle, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(description, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_products_store ON public.products(store_id, status);
CREATE INDEX IF NOT EXISTS idx_products_cat ON public.products(category_id, subcategory_id, status);
CREATE INDEX IF NOT EXISTS idx_products_price ON public.products(price_cents);
CREATE INDEX IF NOT EXISTS idx_products_sales ON public.products(sales_count DESC);
CREATE INDEX IF NOT EXISTS idx_products_rating ON public.products(rating_avg DESC);
CREATE INDEX IF NOT EXISTS idx_products_tags ON public.products USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_products_search ON public.products USING GIN(search_vector);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  sku TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  options JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON public.product_variants(product_id);

DROP TRIGGER IF EXISTS trg_variants_updated_at ON public.product_variants;
CREATE TRIGGER trg_variants_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.collection_products (
  collection_id UUID NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, product_id)
);

-- ============================================================================
-- 5. SHIPPING PROFILES & DISCOUNTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.shipping_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Standard Shipping',
  region TEXT NOT NULL DEFAULT 'GLOBAL',
  flat_rate_cents INTEGER NOT NULL DEFAULT 0 CHECK (flat_rate_cents >= 0),
  free_shipping_threshold_cents INTEGER CHECK (free_shipping_threshold_cents IS NULL OR free_shipping_threshold_cents >= 0),
  local_pickup_enabled BOOLEAN NOT NULL DEFAULT false,
  estimated_days TEXT NOT NULL DEFAULT '3-5 business days',
  tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 5000),
  is_default BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_shipping_store ON public.shipping_profiles(store_id);

DROP TRIGGER IF EXISTS trg_shipping_updated_at ON public.shipping_profiles;
CREATE TRIGGER trg_shipping_updated_at
  BEFORE UPDATE ON public.shipping_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('percentage', 'fixed')),
  value INTEGER NOT NULL CHECK (value > 0),
  min_order_cents INTEGER NOT NULL DEFAULT 0 CHECK (min_order_cents >= 0),
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(store_id, code)
);

CREATE INDEX IF NOT EXISTS idx_discounts_store_code ON public.discounts(store_id, code);

DROP TRIGGER IF EXISTS trg_discounts_updated_at ON public.discounts;
CREATE TRIGGER trg_discounts_updated_at
  BEFORE UPDATE ON public.discounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. CARTS, ORDERS, RETURNS & B2B QUOTES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  guest_token TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'abandoned', 'converted')),
  nudge_discount_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_cart_owner CHECK (user_id IS NOT NULL OR guest_token IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_carts_user ON public.carts(user_id, status);
CREATE INDEX IF NOT EXISTS idx_carts_guest ON public.carts(guest_token, status);

DROP TRIGGER IF EXISTS trg_carts_updated_at ON public.carts;
CREATE TRIGGER trg_carts_updated_at
  BEFORE UPDATE ON public.carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  service_slot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON public.cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_store ON public.cart_items(store_id);

DROP TRIGGER IF EXISTS trg_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER trg_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  idempotency_key TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN (
    'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refund_requested', 'refunded'
  )),
  payment_method TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'simulated_card')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'refunded')),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  shipping_cents INTEGER NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  tax_cents INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  discount_code TEXT,
  shipping_address JSONB,
  tracking_number TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(idempotency_key, store_id)
);

CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_store ON public.orders(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(store_id, status);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  variant_title TEXT,
  fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('physical', 'digital', 'service')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0),
  digital_download_url TEXT,
  service_slot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);

CREATE TABLE IF NOT EXISTS public.order_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'refunded')),
  refund_cents INTEGER NOT NULL CHECK (refund_cents >= 0),
  seller_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_returns_store ON public.order_returns(store_id, status);
CREATE INDEX IF NOT EXISTS idx_returns_customer ON public.order_returns(customer_id);

DROP TRIGGER IF EXISTS trg_returns_updated_at ON public.order_returns;
CREATE TRIGGER trg_returns_updated_at
  BEFORE UPDATE ON public.order_returns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.quote_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  target_price_cents INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'quoted', 'accepted', 'declined')),
  seller_response TEXT,
  quoted_unit_cents INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_quotes_store ON public.quote_requests(store_id, status);

DROP TRIGGER IF EXISTS trg_quotes_updated_at ON public.quote_requests;
CREATE TRIGGER trg_quotes_updated_at
  BEFORE UPDATE ON public.quote_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. REVIEWS, Q&A, WISHLISTS & STORE FOLLOWS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'flagged', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(product_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON public.product_reviews(product_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'flagged', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(store_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_store_reviews_store ON public.store_reviews(store_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.product_qna (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT,
  answered_by TEXT CHECK (answered_by IS NULL OR answered_by IN ('store_ai', 'seller')),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'flagged', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  answered_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_product_qna_product ON public.product_qna(product_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.wishlists (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.store_follows (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, store_id)
);

-- ============================================================================
-- 8. STORE AI, CHAT & HUMAN HANDOFF, LEADS, CONTENTS, NOTIFICATIONS, ANALYTICS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.store_ai_configs (
  store_id UUID PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  persona_name TEXT NOT NULL DEFAULT 'Store Concierge',
  tone TEXT NOT NULL DEFAULT 'friendly_helpful',
  system_rules TEXT NOT NULL DEFAULT 'Help customers find products, check stock, and answer store policy questions accurately. Never make up prices or perform state changes without explicit confirmation.',
  faqs JSONB NOT NULL DEFAULT '[]'::jsonb,
  capabilities JSONB NOT NULL DEFAULT '{"checkStock":true,"recommendProducts":true,"checkOrderStatus":true,"prepareCartActions":true}'::jsonb,
  auto_escalate_on_uncertainty BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_store_ai_configs_updated_at ON public.store_ai_configs;
CREATE TRIGGER trg_store_ai_configs_updated_at
  BEFORE UPDATE ON public.store_ai_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai', 'human', 'escalated')),
  escalated_reason TEXT,
  assigned_seller_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  unread_by_seller INTEGER NOT NULL DEFAULT 0,
  unread_by_customer INTEGER NOT NULL DEFAULT 0,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE(store_id, customer_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_conv_store ON public.chat_conversations(store_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_conv_customer ON public.chat_conversations(customer_id, last_message_at DESC);

DROP TRIGGER IF EXISTS trg_chat_conv_updated_at ON public.chat_conversations;
CREATE TRIGGER trg_chat_conv_updated_at
  BEFORE UPDATE ON public.chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'store_ai', 'seller', 'system')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_chat_msgs_conv ON public.chat_messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.lead_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  source_page TEXT NOT NULL DEFAULT 'home',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_leads_store ON public.lead_submissions(store_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_contents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('media', 'announcement', 'policy', 'page')),
  slug TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  media_url TEXT,
  mime_type TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_contents_store_kind ON public.store_contents(store_id, kind);

DROP TRIGGER IF EXISTS trg_contents_updated_at ON public.store_contents;
CREATE TRIGGER trg_contents_updated_at
  BEFORE UPDATE ON public.store_contents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('page_view', 'product_view', 'add_to_cart', 'checkout_start', 'purchase', 'chat_start')),
  path TEXT NOT NULL DEFAULT '/',
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_analytics_store_time ON public.store_analytics_events(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON public.store_analytics_events(store_id, event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.device_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expo_push_token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 9. AGGREGATE & STOCK ATOMIC FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.refresh_store_product_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_store_id UUID;
BEGIN
  target_store_id := COALESCE(NEW.store_id, OLD.store_id);
  UPDATE public.stores
  SET product_count = (
    SELECT count(*)::int FROM public.products WHERE store_id = target_store_id AND status = 'active'
  )
  WHERE id = target_store_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_count ON public.products;
CREATE TRIGGER trg_products_count
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.refresh_store_product_count();

CREATE OR REPLACE FUNCTION public.refresh_store_follower_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_store_id UUID;
BEGIN
  target_store_id := COALESCE(NEW.store_id, OLD.store_id);
  UPDATE public.stores
  SET follower_count = (
    SELECT count(*)::int FROM public.store_follows WHERE store_id = target_store_id
  )
  WHERE id = target_store_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_follows_count ON public.store_follows;
CREATE TRIGGER trg_follows_count
  AFTER INSERT OR DELETE ON public.store_follows
  FOR EACH ROW EXECUTE FUNCTION public.refresh_store_follower_count();

CREATE OR REPLACE FUNCTION public.refresh_product_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_product_id UUID;
BEGIN
  target_product_id := COALESCE(NEW.product_id, OLD.product_id);
  UPDATE public.products
  SET
    rating_avg = COALESCE((SELECT round(avg(rating)::numeric, 2) FROM public.product_reviews WHERE product_id = target_product_id AND status = 'published'), 0.00),
    rating_count = (SELECT count(*)::int FROM public.product_reviews WHERE product_id = target_product_id AND status = 'published')
  WHERE id = target_product_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_rating ON public.product_reviews;
CREATE TRIGGER trg_product_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.refresh_product_rating();

CREATE OR REPLACE FUNCTION public.refresh_store_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_store_id UUID;
BEGIN
  target_store_id := COALESCE(NEW.store_id, OLD.store_id);
  UPDATE public.stores
  SET
    rating_avg = COALESCE((SELECT round(avg(rating)::numeric, 2) FROM public.store_reviews WHERE store_id = target_store_id AND status = 'published'), 0.00),
    rating_count = (SELECT count(*)::int FROM public.store_reviews WHERE store_id = target_store_id AND status = 'published')
  WHERE id = target_store_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_store_rating ON public.store_reviews;
CREATE TRIGGER trg_store_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.store_reviews
  FOR EACH ROW EXECUTE FUNCTION public.refresh_store_rating();

CREATE OR REPLACE FUNCTION public.decrement_stock_atomic(
  p_product_id UUID,
  p_variant_id UUID,
  p_quantity INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  IF p_quantity <= 0 THEN
    RETURN false;
  END IF;

  IF p_variant_id IS NOT NULL THEN
    UPDATE public.product_variants
    SET stock_qty = stock_qty - p_quantity
    WHERE id = p_variant_id AND product_id = p_product_id AND stock_qty >= p_quantity;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated = 0 THEN
      RETURN false;
    END IF;
  END IF;

  UPDATE public.products
  SET
    stock_qty = CASE WHEN track_inventory THEN stock_qty - p_quantity ELSE stock_qty END,
    sales_count = sales_count + p_quantity
  WHERE id = p_product_id AND (NOT track_inventory OR stock_qty >= p_quantity);
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK';
  END IF;

  RETURN true;
END;
$$;

-- ============================================================================
-- 10. ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_qna ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_ai_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "profiles_read_public_basic" ON public.profiles;
CREATE POLICY "profiles_read_public_basic" ON public.profiles FOR SELECT USING (true);
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE USING (auth.uid() = id OR public.is_super_admin());

-- Stores
DROP POLICY IF EXISTS "stores_read_active_or_owner" ON public.stores;
CREATE POLICY "stores_read_active_or_owner" ON public.stores FOR SELECT
  USING (status = 'active' OR owner_id = auth.uid() OR public.is_super_admin());
DROP POLICY IF EXISTS "stores_insert_owner" ON public.stores;
CREATE POLICY "stores_insert_owner" ON public.stores FOR INSERT
  WITH CHECK (auth.uid() = owner_id);
DROP POLICY IF EXISTS "stores_update_owner" ON public.stores;
CREATE POLICY "stores_update_owner" ON public.stores FOR UPDATE
  USING (owner_id = auth.uid() OR public.is_super_admin());
DROP POLICY IF EXISTS "stores_delete_owner" ON public.stores;
CREATE POLICY "stores_delete_owner" ON public.stores FOR DELETE
  USING (owner_id = auth.uid() OR public.is_super_admin());

-- Store websites
DROP POLICY IF EXISTS "websites_read_public_or_owner" ON public.store_websites;
CREATE POLICY "websites_read_public_or_owner" ON public.store_websites FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.status = 'active' OR s.owner_id = auth.uid() OR public.is_super_admin())));
DROP POLICY IF EXISTS "websites_write_owner" ON public.store_websites;
CREATE POLICY "websites_write_owner" ON public.store_websites FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));

-- Collections & Products & Variants
DROP POLICY IF EXISTS "collections_read_public" ON public.collections;
CREATE POLICY "collections_read_public" ON public.collections FOR SELECT
  USING (is_published = true OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));
DROP POLICY IF EXISTS "collections_write_owner" ON public.collections;
CREATE POLICY "collections_write_owner" ON public.collections FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));

DROP POLICY IF EXISTS "products_read_active_or_owner" ON public.products;
CREATE POLICY "products_read_active_or_owner" ON public.products FOR SELECT
  USING (status = 'active' OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));
DROP POLICY IF EXISTS "products_write_owner" ON public.products;
CREATE POLICY "products_write_owner" ON public.products FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));

DROP POLICY IF EXISTS "variants_read_public" ON public.product_variants;
CREATE POLICY "variants_read_public" ON public.product_variants FOR SELECT USING (true);
DROP POLICY IF EXISTS "variants_write_owner" ON public.product_variants;
CREATE POLICY "variants_write_owner" ON public.product_variants FOR ALL
  USING (EXISTS (SELECT 1 FROM public.products p JOIN public.stores s ON s.id = p.store_id WHERE p.id = product_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));

DROP POLICY IF EXISTS "collection_products_read" ON public.collection_products;
CREATE POLICY "collection_products_read" ON public.collection_products FOR SELECT USING (true);
DROP POLICY IF EXISTS "collection_products_write" ON public.collection_products;
CREATE POLICY "collection_products_write" ON public.collection_products FOR ALL
  USING (EXISTS (SELECT 1 FROM public.collections c JOIN public.stores s ON s.id = c.store_id WHERE c.id = collection_id AND s.owner_id = auth.uid()));

-- Shipping & Discounts
DROP POLICY IF EXISTS "shipping_read_public" ON public.shipping_profiles;
CREATE POLICY "shipping_read_public" ON public.shipping_profiles FOR SELECT USING (true);
DROP POLICY IF EXISTS "shipping_write_owner" ON public.shipping_profiles;
CREATE POLICY "shipping_write_owner" ON public.shipping_profiles FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "discounts_read_active_or_owner" ON public.discounts;
CREATE POLICY "discounts_read_active_or_owner" ON public.discounts FOR SELECT
  USING (is_active = true OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));
DROP POLICY IF EXISTS "discounts_write_owner" ON public.discounts;
CREATE POLICY "discounts_write_owner" ON public.discounts FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

-- Carts
DROP POLICY IF EXISTS "carts_own" ON public.carts;
CREATE POLICY "carts_own" ON public.carts FOR ALL
  USING (user_id = auth.uid() OR public.is_super_admin())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "cart_items_own_or_store" ON public.cart_items;
CREATE POLICY "cart_items_own_or_store" ON public.cart_items FOR ALL
  USING (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
  );

-- Orders, Items, Returns, Quotes
DROP POLICY IF EXISTS "orders_read_participant" ON public.orders;
CREATE POLICY "orders_read_participant" ON public.orders FOR SELECT
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
    OR public.is_super_admin()
  );
DROP POLICY IF EXISTS "orders_update_participant" ON public.orders;
CREATE POLICY "orders_update_participant" ON public.orders FOR UPDATE
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "order_items_read_participant" ON public.order_items;
CREATE POLICY "order_items_read_participant" ON public.order_items FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.orders o
    LEFT JOIN public.stores s ON s.id = o.store_id
    WHERE o.id = order_id AND (o.customer_id = auth.uid() OR s.owner_id = auth.uid() OR public.is_super_admin())
  ));

DROP POLICY IF EXISTS "returns_participant" ON public.order_returns;
CREATE POLICY "returns_participant" ON public.order_returns FOR ALL
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "quotes_participant" ON public.quote_requests;
CREATE POLICY "quotes_participant" ON public.quote_requests FOR ALL
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
  );

-- Reviews, Q&A, Wishlists, Follows
DROP POLICY IF EXISTS "product_reviews_read" ON public.product_reviews;
CREATE POLICY "product_reviews_read" ON public.product_reviews FOR SELECT USING (status = 'published' OR user_id = auth.uid() OR public.is_super_admin());
DROP POLICY IF EXISTS "product_reviews_insert" ON public.product_reviews;
CREATE POLICY "product_reviews_insert" ON public.product_reviews FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "product_reviews_mod" ON public.product_reviews;
CREATE POLICY "product_reviews_mod" ON public.product_reviews FOR UPDATE USING (user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "store_reviews_read" ON public.store_reviews;
CREATE POLICY "store_reviews_read" ON public.store_reviews FOR SELECT USING (status = 'published' OR user_id = auth.uid() OR public.is_super_admin());
DROP POLICY IF EXISTS "store_reviews_insert" ON public.store_reviews;
CREATE POLICY "store_reviews_insert" ON public.store_reviews FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "product_qna_read" ON public.product_qna;
CREATE POLICY "product_qna_read" ON public.product_qna FOR SELECT USING (status = 'published' OR user_id = auth.uid() OR public.is_super_admin());
DROP POLICY IF EXISTS "product_qna_insert" ON public.product_qna;
CREATE POLICY "product_qna_insert" ON public.product_qna FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "product_qna_answer_owner" ON public.product_qna;
CREATE POLICY "product_qna_answer_owner" ON public.product_qna FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()) OR public.is_super_admin());

DROP POLICY IF EXISTS "wishlists_own" ON public.wishlists;
CREATE POLICY "wishlists_own" ON public.wishlists FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "store_follows_read" ON public.store_follows;
CREATE POLICY "store_follows_read" ON public.store_follows FOR SELECT USING (true);
DROP POLICY IF EXISTS "store_follows_own" ON public.store_follows;
CREATE POLICY "store_follows_own" ON public.store_follows FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "store_follows_del" ON public.store_follows;
CREATE POLICY "store_follows_del" ON public.store_follows FOR DELETE USING (auth.uid() = user_id);

-- Store AI Config, Chat, Leads, Contents, Notifications, Analytics, Device Tokens
DROP POLICY IF EXISTS "store_ai_owner" ON public.store_ai_configs;
CREATE POLICY "store_ai_owner" ON public.store_ai_configs FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "chat_conv_participant" ON public.chat_conversations;
CREATE POLICY "chat_conv_participant" ON public.chat_conversations FOR ALL
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "chat_msgs_participant" ON public.chat_messages;
CREATE POLICY "chat_msgs_participant" ON public.chat_messages FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.chat_conversations c
    JOIN public.stores s ON s.id = c.store_id
    WHERE c.id = conversation_id AND (c.customer_id = auth.uid() OR s.owner_id = auth.uid())
  ));

DROP POLICY IF EXISTS "leads_insert_public" ON public.lead_submissions;
CREATE POLICY "leads_insert_public" ON public.lead_submissions FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "leads_read_owner" ON public.lead_submissions;
CREATE POLICY "leads_read_owner" ON public.lead_submissions FOR SELECT
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));
DROP POLICY IF EXISTS "leads_update_owner" ON public.lead_submissions;
CREATE POLICY "leads_update_owner" ON public.lead_submissions FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "contents_read_public" ON public.store_contents;
CREATE POLICY "contents_read_public" ON public.store_contents FOR SELECT
  USING (is_published = true OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));
DROP POLICY IF EXISTS "contents_write_owner" ON public.store_contents;
CREATE POLICY "contents_write_owner" ON public.store_contents FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "notifications_own" ON public.notifications;
CREATE POLICY "notifications_own" ON public.notifications FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "analytics_insert_any" ON public.store_analytics_events;
CREATE POLICY "analytics_insert_any" ON public.store_analytics_events FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "analytics_read_owner" ON public.store_analytics_events;
CREATE POLICY "analytics_read_owner" ON public.store_analytics_events FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()) OR public.is_super_admin());

DROP POLICY IF EXISTS "device_tokens_own" ON public.device_tokens;
CREATE POLICY "device_tokens_own" ON public.device_tokens FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 11. STORAGE BUCKETS & REALTIME PUBLICATION
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('store-assets', 'store-assets', true),
  ('product-media', 'product-media', true),
  ('chat-attachments', 'chat-attachments', false)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'chat_messages') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'chat_conversations') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_conversations;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'notifications') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'orders') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
END $$;

-- Backfill profiles for any existing auth.users
INSERT INTO public.profiles (id, email, full_name, role)
SELECT
  id,
  COALESCE(email, ''),
  COALESCE(raw_user_meta_data->>'full_name', split_part(COALESCE(email, ''), '@', 1)),
  CASE WHEN email = 'sakiburrahmannnn@gmail.com' THEN 'super_admin' ELSE 'customer' END
FROM auth.users
ON CONFLICT (id) DO NOTHING;

-- Storage object policies
DROP POLICY IF EXISTS "Public read store-assets and product-media" ON storage.objects;
CREATE POLICY "Public read store-assets and product-media"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('store-assets', 'product-media'));

DROP POLICY IF EXISTS "Authenticated upload store-assets and product-media" ON storage.objects;
CREATE POLICY "Authenticated upload store-assets and product-media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id IN ('store-assets', 'product-media', 'chat-attachments'));

DROP POLICY IF EXISTS "Owner update delete own storage objects" ON storage.objects;
CREATE POLICY "Owner update delete own storage objects"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (owner = auth.uid());
