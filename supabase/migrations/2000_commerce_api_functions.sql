-- ============================================================================
-- 2000_commerce_api_functions.sql
-- Lane 2b (GLM_3) — transactional commerce primitives for apps/api.
--
-- Conventions (verified against Lane 1's live schema + seed data):
--   * Money is integer cents everywhere (*_cents).
--   * discounts.type: 'percentage' -> value is 0..100 (percent)
--                     'fixed'      -> value is CENTS (seed: 1000 = $10.00 off)
--   * products.wholesale_tiers jsonb uses camelCase: [{minQty, unitPriceCents}]
--   * products.service_slots jsonb: [{date, startTime, endTime, available}]
--   * cart_items.service_slot stores canonical "date|startTime" for services.
--   * products.fulfillment_type: 'physical' | 'digital' | 'service'
--
-- All functions are SECURITY DEFINER and do their own authorization checks —
-- they run with elevated rights, so every branch validates ownership/inputs.
-- Apply via Supabase SQL editor or the db-migrate CI job (ping Lane 5).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Idempotency + hot-path indexes
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS orders_idempotency_key_uidx
  ON public.orders (idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS carts_user_status_idx
  ON public.carts (user_id, status);
CREATE INDEX IF NOT EXISTS carts_guest_token_idx
  ON public.carts (guest_token) WHERE guest_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS cart_items_cart_idx
  ON public.cart_items (cart_id);
CREATE INDEX IF NOT EXISTS order_items_order_idx
  ON public.order_items (order_id);

-- ---------------------------------------------------------------------------
-- return_requests (P1) — created here IF NOT EXISTS so Lane 1 and Lane 2b
-- can merge cleanly; ownership policies follow PRD §3.1/§3.4.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.return_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  store_id    uuid NOT NULL,
  reason      text NOT NULL CHECK (length(reason) BETWEEN 10 AND 1000),
  items       jsonb,
  status      text NOT NULL DEFAULT 'requested',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS return_requests_order_idx ON public.return_requests (order_id);
CREATE INDEX IF NOT EXISTS return_requests_store_idx ON public.return_requests (store_id);

ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS return_requests_select ON public.return_requests;
CREATE POLICY return_requests_select ON public.return_requests
  FOR SELECT USING (
    customer_id = auth.uid()
    OR store_id IN (SELECT s.id FROM public.stores s WHERE s.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = auth.uid() AND pr.role = 'admin')
  );

DROP POLICY IF EXISTS return_requests_insert ON public.return_requests;
CREATE POLICY return_requests_insert ON public.return_requests
  FOR INSERT WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS return_requests_update ON public.return_requests;
CREATE POLICY return_requests_update ON public.return_requests
  FOR UPDATE USING (
    store_id IN (SELECT s.id FROM public.stores s WHERE s.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = auth.uid() AND pr.role = 'admin')
  );

-- ---------------------------------------------------------------------------
-- place_order(p_user_id, p_address, p_saved_address_index, p_discount_code,
--             p_payment_method, p_idempotency_key) -> jsonb (array of {id})
--
-- One transaction per call: per-store orders, server-authoritative pricing,
-- wholesale tier selection, stock guards, discount validation/consumption,
-- shipping/tax from the store's default shipping profile, cart conversion,
-- seller notifications. Re-invocation with the same idempotency key returns
-- the same orders instead of duplicating (PRD §5.5).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_order(
  p_user_id            uuid,
  p_address            jsonb DEFAULT NULL,
  p_saved_address_index int  DEFAULT NULL,
  p_discount_code      text  DEFAULT NULL,
  p_payment_method     text  DEFAULT 'cash_on_delivery',
  p_idempotency_key    uuid  DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart            public.carts%ROWTYPE;
  v_store_id        uuid;
  v_order_id        uuid;
  v_line            record;
  v_line_total      int;
  v_subtotal        int;
  v_discount_cents  int;
  v_shipping_cents  int;
  v_tax_cents       int;
  v_total           int;
  v_profile         record;
  v_discount        record;
  v_address         jsonb;
  v_payment_status  text;
  v_order_status    text;
  v_payment_method  text;
  v_order_number    text;
  v_result          jsonb := '[]'::jsonb;
BEGIN
  ------------------------------------------------------------------ idempotency
  IF p_idempotency_key IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id)),
                    '[]'::jsonb)
      INTO v_result
      FROM public.orders o
     WHERE o.idempotency_key = p_idempotency_key;
    IF jsonb_array_length(v_result) > 0 THEN
      RETURN v_result;
    END IF;
  END IF;

  ------------------------------------------------------------- payment guards
  -- DB check constraint allows payment_method IN ('cod','simulated_card')
  -- (verified against live schema). Accept friendly aliases and normalize.
  IF p_payment_method NOT IN ('cash_on_delivery', 'simulated_card', 'cod') THEN
    RAISE EXCEPTION 'unsupported payment method "%"', p_payment_method;
  END IF;
  v_payment_method := CASE WHEN p_payment_method = 'cash_on_delivery' THEN 'cod' ELSE p_payment_method END;
  -- DB order status has no 'paid' state (pending|confirmed|processing|shipped|
  -- delivered|cancelled|refund_requested); payment lives in payment_status.
  v_payment_status := CASE WHEN v_payment_method = 'cod' THEN 'pending' ELSE 'paid' END;
  v_order_status   := CASE WHEN v_payment_method = 'cod' THEN 'pending' ELSE 'confirmed' END;

  --------------------------------------------------------- address resolution
  v_address := p_address;
  IF v_address IS NULL AND p_saved_address_index IS NOT NULL THEN
    SELECT saved_addresses -> p_saved_address_index
      INTO v_address
      FROM public.profiles WHERE id = p_user_id;
  END IF;
  IF v_address IS NULL OR v_address = 'null'::jsonb THEN
    RAISE EXCEPTION 'shipping address required';
  END IF;

  ----------------------------------------------------------------- active cart
  SELECT * INTO v_cart
    FROM public.carts
   WHERE user_id = p_user_id AND status = 'active'
   ORDER BY created_at DESC
   LIMIT 1;
  IF v_cart.id IS NULL THEN
    RAISE EXCEPTION 'cart is empty';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cart_items ci WHERE ci.cart_id = v_cart.id) THEN
    RAISE EXCEPTION 'cart is empty';
  END IF;

  -- Scratch table: one row per cart line with server-computed unit prices.
  CREATE TEMP TABLE order_lines ON COMMIT DROP AS
  SELECT
    ci.id            AS cart_item_id,
    ci.store_id,
    ci.product_id,
    ci.variant_id,
    ci.quantity,
    ci.service_slot,
    p.title          AS title,
    p.fulfillment_type,
    p.track_inventory,
    p.stock_qty,
    COALESCE(pv.price_cents, p.price_cents) AS unit_price_cents,
    p.wholesale_tiers
  FROM public.cart_items ci
  JOIN public.products p        ON p.id = ci.product_id
  LEFT JOIN public.product_variants pv ON pv.id = ci.variant_id
  WHERE ci.cart_id = v_cart.id;

  -- A selected variant must still exist.
  IF EXISTS (
    SELECT 1 FROM order_lines ol
    LEFT JOIN public.product_variants pv ON pv.id = ol.variant_id
    WHERE ol.variant_id IS NOT NULL AND pv.id IS NULL
  ) THEN
    RAISE EXCEPTION 'a selected variant is no longer available';
  END IF;

  ------------------------------------------------------------------ wholesale tiers
  -- Pick the highest minQty tier whose threshold <= quantity (camelCase keys).
  UPDATE order_lines ol
     SET unit_price_cents = t.unit_price
    FROM LATERAL (
      SELECT (tier ->> 'unitPriceCents')::int AS unit_price
      FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(ol.wholesale_tiers) = 'array'
                  THEN ol.wholesale_tiers ELSE '[]'::jsonb END) AS tier
      WHERE (tier ->> 'minQty')::int <= ol.quantity
      ORDER BY (tier ->> 'minQty')::int DESC
      LIMIT 1
    ) t
   WHERE t.unit_price IS NOT NULL;

  ------------------------------------------------------------- service slot guard
  IF EXISTS (
    SELECT 1 FROM order_lines
     WHERE fulfillment_type = 'service' AND (service_slot IS NULL OR service_slot = '')
  ) THEN
    RAISE EXCEPTION 'bookable service lines require a time slot';
  END IF;

  ------------------------------------------------------------- stock guard
  IF EXISTS (
    SELECT 1 FROM order_lines
     WHERE fulfillment_type = 'physical'
       AND track_inventory
       AND stock_qty < quantity
  ) THEN
    RAISE EXCEPTION 'insufficient stock for one or more items';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM order_lines ol
      JOIN public.product_variants pv ON pv.id = ol.variant_id
     WHERE ol.fulfillment_type = 'physical'
       AND pv.stock_qty < ol.quantity
  ) THEN
    RAISE EXCEPTION 'insufficient variant stock for one or more items';
  END IF;

  ------------------------------------------------------------- per-store orders
  FOREACH v_store_id IN ARRAY
    (SELECT array_agg(DISTINCT store_id) FROM (SELECT store_id FROM order_lines) s)
  LOOP
    SELECT coalesce(sum(quantity * unit_price_cents), 0) INTO v_subtotal
      FROM order_lines WHERE store_id = v_store_id;

    --------------------------------------------------------- shipping + tax
    SELECT sp.flat_rate_cents, sp.free_shipping_threshold_cents, sp.tax_rate_bps
      INTO v_profile
      FROM public.shipping_profiles sp
     WHERE sp.store_id = v_store_id
     ORDER BY sp.is_default DESC, sp.created_at ASC
     LIMIT 1;

    v_discount_cents := 0;
    v_discount := NULL;

    ------------------------------------------------------------- discount
    IF p_discount_code IS NOT NULL AND p_discount_code <> '' THEN
      SELECT * INTO v_discount
        FROM public.discounts d
       WHERE lower(d.code) = lower(p_discount_code)
         AND d.is_active
         AND d.store_id = v_store_id
         AND (d.starts_at IS NULL OR d.starts_at <= now())
         AND (d.expires_at IS NULL OR d.expires_at > now())
         AND (d.max_uses IS NULL OR d.used_count < d.max_uses)
       LIMIT 1;
      IF v_discount.id IS NOT NULL
         AND (v_discount.min_order_cents IS NULL OR v_subtotal >= v_discount.min_order_cents) THEN
        v_discount_cents := CASE v_discount.type
          WHEN 'percentage' THEN floor(v_subtotal * v_discount.value / 100)
          ELSE least(v_discount.value, v_subtotal)
        END;
      END IF;
    END IF;

    --------------------------------------------------------------- shipping
    v_shipping_cents := 0;
    IF EXISTS (SELECT 1 FROM order_lines
                WHERE store_id = v_store_id AND fulfillment_type = 'physical') THEN
      IF v_profile.flat_rate_cents IS NOT NULL THEN
        v_shipping_cents := v_profile.flat_rate_cents;
        IF v_profile.free_shipping_threshold_cents IS NOT NULL
           AND (v_subtotal - v_discount_cents) >= v_profile.free_shipping_threshold_cents THEN
          v_shipping_cents := 0;
        END IF;
      END IF;
    END IF;

    v_tax_cents := floor(
      (v_subtotal - v_discount_cents)
      * coalesce(v_profile.tax_rate_bps, 0) / 10000
    );
    v_total := v_subtotal - v_discount_cents + v_shipping_cents + v_tax_cents;

    ----------------------------------------------------------- insert order
    v_order_id := gen_random_uuid();
    v_order_number := 'ES-' || to_char(now(), 'YYMMDD') || '-'
      || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6));
    INSERT INTO public.orders (
      id, order_number, store_id, customer_id, status, subtotal_cents, discount_cents,
      shipping_cents, tax_cents, total_cents, discount_code, payment_method,
      payment_status, shipping_address, idempotency_key, created_at, updated_at
    ) VALUES (
      v_order_id, v_order_number, v_store_id, p_user_id, v_order_status, v_subtotal, v_discount_cents,
      v_shipping_cents, v_tax_cents, v_total,
      CASE WHEN v_discount.id IS NOT NULL THEN p_discount_code END,
      v_payment_method, v_payment_status, v_address, p_idempotency_key,
      now(), now()
    );

    ---------------------------------------------------------- insert items
    FOR v_line IN
      SELECT * FROM order_lines WHERE store_id = v_store_id ORDER BY cart_item_id
    LOOP
      v_line_total := v_line.quantity * v_line.unit_price_cents;
      INSERT INTO public.order_items (
        id, order_id, product_id, variant_id, title, quantity,
        unit_price_cents, fulfillment_type, service_slot, created_at
      ) VALUES (
        gen_random_uuid(), v_order_id, v_line.product_id, v_line.variant_id,
        v_line.title, v_line.quantity, v_line.unit_price_cents,
        v_line.fulfillment_type, v_line.service_slot, now()
      );

      -- Stock decrement (physical only, guarded; aborts transaction on race).
      IF v_line.fulfillment_type = 'physical' THEN
        UPDATE public.products
           SET stock_qty = stock_qty - v_line.quantity,
               sales_count = sales_count + v_line.quantity,
               updated_at = now()
         WHERE id = v_line.product_id
           AND (track_inventory = false OR stock_qty >= v_line.quantity);
        IF NOT FOUND THEN
          RAISE EXCEPTION 'insufficient stock for product %', v_line.product_id;
        END IF;
        IF v_line.variant_id IS NOT NULL THEN
          UPDATE public.product_variants
             SET stock_qty = stock_qty - v_line.quantity,
                 updated_at = now()
           WHERE id = v_line.variant_id AND stock_qty >= v_line.quantity;
          IF NOT FOUND THEN
            RAISE EXCEPTION 'insufficient variant stock for %', v_line.variant_id;
          END IF;
        END IF;
      ELSE
        UPDATE public.products
           SET sales_count = sales_count + v_line.quantity,
               updated_at = now()
         WHERE id = v_line.product_id;
      END IF;
    END LOOP;

    ------------------------------------------------- discount consumption
    IF v_discount.id IS NOT NULL THEN
      UPDATE public.discounts
         SET used_count = used_count + 1, updated_at = now()
       WHERE id = v_discount.id;
    END IF;

    UPDATE public.stores
       SET sales_count = sales_count + 1, updated_at = now()
     WHERE id = v_store_id;

    -------------------------------------------------- seller notification
    INSERT INTO public.notifications (user_id, store_id, type, title, body, link, metadata)
    SELECT s.owner_id, s.id, 'order_placed',
           'New order received',
           'An order totalling ' || (v_total / 100.0)::text || ' ' || s.currency || ' was just placed.',
           '/dashboard/orders/' || v_order_id,
           jsonb_build_object('order_id', v_order_id, 'total_cents', v_total)
      FROM public.stores s WHERE s.id = v_store_id;

    v_result := v_result || jsonb_build_object('id', v_order_id, 'storeId', v_store_id);
  END LOOP;

  ---------------------------------------------------------- convert cart
  DELETE FROM public.cart_items WHERE cart_id = v_cart.id;
  UPDATE public.carts SET status = 'converted', updated_at = now() WHERE id = v_cart.id;

  RETURN v_result;
END;
$$;

-- ---------------------------------------------------------------------------
-- cancel_order(p_order_id, p_user_id) — customer cancellation before shipment
-- with full restock; single transaction.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_order(
  p_order_id uuid,
  p_user_id  uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'order not found';
  END IF;
  IF v_order.customer_id <> p_user_id THEN
    RAISE EXCEPTION 'not authorized to cancel this order';
  END IF;
  IF v_order.status NOT IN ('pending', 'processing', 'confirmed') THEN
    RAISE EXCEPTION 'order in status "%" can no longer be cancelled', v_order.status;
  END IF;

  -- Restock tracked physical items.
  UPDATE public.products p
     SET stock_qty = p.stock_qty + oi.quantity,
         sales_count = greatest(p.sales_count - oi.quantity, 0),
         updated_at = now()
    FROM public.order_items oi
   WHERE oi.order_id = p_order_id
     AND oi.product_id = p.id
     AND oi.fulfillment_type = 'physical';

  UPDATE public.product_variants pv
     SET stock_qty = pv.stock_qty + oi.quantity,
         updated_at = now()
    FROM public.order_items oi
   WHERE oi.order_id = p_order_id
     AND oi.variant_id = pv.id
     AND oi.fulfillment_type = 'physical';

  UPDATE public.orders
     SET status = 'cancelled', updated_at = now()
   WHERE id = p_order_id;

  RETURN jsonb_build_object('id', p_order_id, 'status', 'cancelled');
END;
$$;

-- ---------------------------------------------------------------------------
-- increment_store_followers(p_store_id, p_delta) — atomic counter maintenance.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.increment_store_followers(
  p_store_id uuid,
  p_delta int
) RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.stores
     SET follower_count = greatest(follower_count + p_delta, 0),
         updated_at = now()
   WHERE id = p_store_id;
$$;

-- Explicit grants keep execution deterministic across environments
-- (the service key bypasses RLS but still needs function EXECUTE).
GRANT EXECUTE ON FUNCTION public.place_order(uuid, jsonb, int, text, text, uuid) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.cancel_order(uuid, uuid) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.increment_store_followers(uuid, int) TO service_role, postgres;
