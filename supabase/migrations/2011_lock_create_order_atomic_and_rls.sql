-- ============================================================================
-- 2011: Revoke PUBLIC EXECUTE on create_store_order_atomic, scope order
--       idempotency replay to customer_id, enforce atomic promo max_uses,
--       lock review verified_purchase spoofing, and pin trigger search_path
-- ============================================================================

-- 1. Harden create_store_order_atomic(jsonb, jsonb):
--    (a) Scope idempotency replay + unique_violation fallback strictly to
--        customer_id so Customer B sending Customer A's idempotency_key for the
--        same store receives IDEMPOTENCY_CONFLICT instead of Customer A's order
--        row, shipping PII, and digital download URLs.
--    (b) Enforce atomic max_uses / is_active / expires_at guard when
--        incrementing discounts.used_count (SEC-08), raising DISCOUNT_EXHAUSTED
--        on oversubscription races.
CREATE OR REPLACE FUNCTION public.create_store_order_atomic(
  p_order jsonb,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order               public.orders%ROWTYPE;
  v_items               jsonb;
  v_existing_id         uuid;
  v_existing_customer   uuid;
  v_customer_id         uuid := (p_order->>'customer_id')::uuid;
  v_store_id            uuid := (p_order->>'store_id')::uuid;
  v_idempotency_key     text := p_order->>'idempotency_key';
  v_item                jsonb;
  v_ok                  boolean;
  v_owner               uuid;
  v_item_count          int;
BEGIN
  IF v_customer_id IS NULL OR v_store_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ORDER_PAYLOAD: customer_id and store_id are required';
  END IF;

  -- Replay fast-path (same customer retrying the same checkout).
  IF v_idempotency_key IS NOT NULL AND length(v_idempotency_key) > 0 THEN
    SELECT id, customer_id INTO v_existing_id, v_existing_customer
      FROM public.orders
     WHERE idempotency_key = v_idempotency_key
       AND store_id = v_store_id
     LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      IF v_existing_customer IS DISTINCT FROM v_customer_id THEN
        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: idempotency key belongs to another customer';
      END IF;
      SELECT * INTO v_order FROM public.orders WHERE id = v_existing_id;
      SELECT coalesce(jsonb_agg(row_to_json(oi.*)), '[]'::jsonb) INTO v_items
        FROM public.order_items oi WHERE oi.order_id = v_existing_id;
      RETURN jsonb_build_object('replayed', true, 'order', to_jsonb(v_order), 'items', v_items);
    END IF;
  END IF;

  INSERT INTO public.orders (
    order_number, customer_id, store_id, idempotency_key, status,
    payment_method, payment_status, subtotal_cents, discount_cents,
    shipping_cents, tax_cents, total_cents, discount_code,
    shipping_address, notes, created_at, updated_at
  ) VALUES (
    'ES-' || to_char(now(), 'YYMMDD') || '-'
      || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6)),
    v_customer_id,
    v_store_id,
    v_idempotency_key,
    coalesce(p_order->>'status', 'confirmed'),
    coalesce(p_order->>'payment_method', 'cod'),
    coalesce(p_order->>'payment_status', 'pending'),
    (p_order->>'subtotal_cents')::int,
    coalesce((p_order->>'discount_cents')::int, 0),
    coalesce((p_order->>'shipping_cents')::int, 0),
    coalesce((p_order->>'tax_cents')::int, 0),
    (p_order->>'total_cents')::int,
    p_order->>'discount_code',
    p_order->'shipping_address',
    p_order->>'notes',
    now(), now()
  ) RETURNING * INTO v_order;

  v_item_count := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.order_items (
      order_id, product_id, variant_id, title, variant_title,
      fulfillment_type, quantity, unit_price_cents, line_total_cents,
      digital_download_url, service_slot, created_at
    ) VALUES (
      v_order.id,
      (v_item->>'product_id')::uuid,
      (v_item->>'variant_id')::uuid,
      v_item->>'title',
      v_item->>'variant_title',
      v_item->>'fulfillment_type',
      (v_item->>'quantity')::int,
      (v_item->>'unit_price_cents')::int,
      (v_item->>'line_total_cents')::int,
      v_item->>'digital_download_url',
      v_item->'service_slot',
      now()
    );
    v_item_count := v_item_count + 1;

    IF v_item->>'fulfillment_type' = 'physical' THEN
      v_ok := public.decrement_stock_atomic(
        (v_item->>'product_id')::uuid,
        (v_item->>'variant_id')::uuid,
        (v_item->>'quantity')::int
      );
      IF NOT v_ok THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK: %', v_item->>'title';
      END IF;
    ELSE
      UPDATE public.products
         SET sales_count = sales_count + (v_item->>'quantity')::int
       WHERE id = (v_item->>'product_id')::uuid;
    END IF;
  END LOOP;

  -- Atomic promo-code redemption guard (SEC-08).
  IF (p_order->>'discount_id') IS NOT NULL
     AND coalesce((p_order->>'discount_cents')::int, 0) > 0 THEN
    UPDATE public.discounts
       SET used_count = used_count + 1, updated_at = now()
     WHERE id = (p_order->>'discount_id')::uuid
       AND store_id = v_store_id
       AND is_active = true
       AND (expires_at IS NULL OR expires_at > now())
       AND (max_uses IS NULL OR used_count < max_uses);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'DISCOUNT_EXHAUSTED: promo code is no longer available';
    END IF;
  END IF;

  SELECT owner_id INTO v_owner FROM public.stores WHERE id = v_order.store_id;
  IF v_owner IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, store_id, type, title, body, link)
    VALUES (
      v_owner, v_order.store_id, 'new_order',
      'New order ' || v_order.order_number,
      'Total $' || (round(v_order.total_cents / 100.0, 2))::text
        || ' (' || v_item_count || ' items)',
      '/seller?storeId=' || v_order.store_id || '&tab=orders'
    );
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(oi.*)), '[]'::jsonb) INTO v_items
    FROM public.order_items oi WHERE oi.order_id = v_order.id;

  RETURN jsonb_build_object('replayed', false, 'order', to_jsonb(v_order), 'items', v_items);

EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_order
      FROM public.orders
     WHERE idempotency_key = v_idempotency_key
       AND store_id = v_store_id
     LIMIT 1;
    IF v_order.id IS NOT NULL THEN
      IF v_order.customer_id IS DISTINCT FROM v_customer_id THEN
        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: idempotency key belongs to another customer';
      END IF;
      SELECT coalesce(jsonb_agg(row_to_json(oi.*)), '[]'::jsonb) INTO v_items
        FROM public.order_items oi WHERE oi.order_id = v_order.id;
      RETURN jsonb_build_object('replayed', true, 'order', to_jsonb(v_order), 'items', v_items);
    END IF;
    RAISE;
END;
$$;

-- Revoke PostgreSQL default PUBLIC execute (matches 0004 and 2008).
REVOKE ALL ON FUNCTION public.create_store_order_atomic(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_store_order_atomic(jsonb, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.set_product_embedding(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_product_embedding(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.set_store_embedding(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_store_embedding(UUID, TEXT) TO service_role;

-- 2. Prevent direct PostgREST callers from forging verified_purchase = true
--    (or non-published initial status) when inserting product_reviews or
--    store_reviews. Only the Worker API (service_role) may assert ledger-backed
--    verified purchase flags.
CREATE OR REPLACE FUNCTION public.guard_review_insert_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    NEW.verified_purchase := false;
    NEW.status := 'published';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_product_reviews_insert ON public.product_reviews;
CREATE TRIGGER trg_guard_product_reviews_insert
  BEFORE INSERT ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_insert_fields();

DROP TRIGGER IF EXISTS trg_guard_store_reviews_insert ON public.store_reviews;
CREATE TRIGGER trg_guard_store_reviews_insert
  BEFORE INSERT ON public.store_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_insert_fields();

-- 3. Pin search_path on remaining trigger functions lacking explicit search_path.
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.record_order_status_event() SET search_path = public;
