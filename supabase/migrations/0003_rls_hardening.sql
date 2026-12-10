-- Migration 0003: Strict Column-Level Grants, Transition Guards & Multi-Tenant Hardening

-- ============================================================================
-- 1. PROFILES: Prevent privilege escalation (role/email/id tampering)
-- ============================================================================
REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (full_name, avatar_url, phone, saved_addresses) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_profiles_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Cannot change profile id' USING ERRCODE = '42501';
  END IF;
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Cannot change profile email directly' USING ERRCODE = '42501';
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF NOT public.is_super_admin() THEN
      RAISE EXCEPTION 'Only super_admin or service_role can modify role' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profiles_update ON public.profiles;
CREATE TRIGGER trg_guard_profiles_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profiles_update();

-- ============================================================================
-- 2. ORDERS & RETURNS: Server-authoritative mutations only (keep Realtime SELECT)
-- ============================================================================
DROP POLICY IF EXISTS "orders_update_participant" ON public.orders;
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.order_items FROM authenticated, anon;

DROP POLICY IF EXISTS "returns_participant" ON public.order_returns;
DROP POLICY IF EXISTS "returns_read_participant" ON public.order_returns;
CREATE POLICY "returns_read_participant" ON public.order_returns FOR SELECT
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
    OR public.is_super_admin()
  );
REVOKE INSERT, UPDATE, DELETE ON public.order_returns FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.guard_financial_tables_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Financial and order mutations must execute through the verified API' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_orders_write ON public.orders;
CREATE TRIGGER trg_guard_orders_write
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_financial_tables_write();

DROP TRIGGER IF EXISTS trg_guard_returns_write ON public.order_returns;
CREATE TRIGGER trg_guard_returns_write
  BEFORE INSERT OR UPDATE ON public.order_returns
  FOR EACH ROW EXECUTE FUNCTION public.guard_financial_tables_write();

-- ============================================================================
-- 3. REVIEWS & Q&A: Prevent authors from unflagging / unhiding moderated content
-- ============================================================================
REVOKE UPDATE ON public.product_reviews FROM authenticated, anon;
GRANT UPDATE (rating, title, body) ON public.product_reviews TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_moderation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Only moderators can change moderation status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_product_reviews_mod ON public.product_reviews;
CREATE TRIGGER trg_guard_product_reviews_mod
  BEFORE UPDATE ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_moderation_status();

DROP TRIGGER IF EXISTS trg_guard_product_qna_mod ON public.product_qna;
CREATE TRIGGER trg_guard_product_qna_mod
  BEFORE UPDATE ON public.product_qna
  FOR EACH ROW EXECUTE FUNCTION public.guard_moderation_status();

-- ============================================================================
-- 4. CART ITEMS: Restrict seller access to read-only (abandoned cart insights)
-- ============================================================================
DROP POLICY IF EXISTS "cart_items_own_or_store" ON public.cart_items;
DROP POLICY IF EXISTS "cart_items_read_own_or_store" ON public.cart_items;
CREATE POLICY "cart_items_read_own_or_store" ON public.cart_items FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
  );
DROP POLICY IF EXISTS "cart_items_write_own" ON public.cart_items;
CREATE POLICY "cart_items_write_own" ON public.cart_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid()));

-- ============================================================================
-- 5. STORES & PRODUCTS: Protect system counters, featured flag & suspended status
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_store_system_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_featured := false;
    NEW.rating_avg := 0.00;
    NEW.rating_count := 0;
    NEW.follower_count := 0;
    NEW.product_count := 0;
    NEW.sales_count := 0;
    IF NEW.status = 'suspended' THEN
      NEW.status := 'draft';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Cannot transfer store ownership directly' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured THEN
    RAISE EXCEPTION 'Only super_admin can change is_featured' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'suspended' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Suspended stores can only be restored by super_admin' USING ERRCODE = '42501';
  END IF;
  NEW.rating_avg := OLD.rating_avg;
  NEW.rating_count := OLD.rating_count;
  NEW.follower_count := OLD.follower_count;
  NEW.product_count := OLD.product_count;
  NEW.sales_count := OLD.sales_count;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_store_system_fields ON public.stores;
CREATE TRIGGER trg_guard_store_system_fields
  BEFORE INSERT OR UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.guard_store_system_fields();

CREATE OR REPLACE FUNCTION public.guard_product_system_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_featured := false;
    NEW.rating_avg := 0.00;
    NEW.rating_count := 0;
    NEW.sales_count := 0;
    IF NEW.status = 'suspended' THEN
      NEW.status := 'draft';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured THEN
    RAISE EXCEPTION 'Only super_admin can change is_featured' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'suspended' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Suspended products can only be restored by super_admin' USING ERRCODE = '42501';
  END IF;
  NEW.rating_avg := OLD.rating_avg;
  NEW.rating_count := OLD.rating_count;
  NEW.sales_count := OLD.sales_count;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_product_system_fields ON public.products;
CREATE TRIGGER trg_guard_product_system_fields
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_product_system_fields();
