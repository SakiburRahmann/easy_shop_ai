-- ============================================================================
-- 2001_atomic_order_writes.sql
-- Fix branch: fix/checkout-atomicity-restock (maintainer, Lane 2b QA follow-up)
--
-- Problem 1 (integrity): apps/api checkout decremented stock via
--   `decrement_stock_atomic` BEFORE inserting the order row. Any failure
--   between the two steps (order insert error, worker eviction, discount
--   write failure) permanently lost stock with NO order. Multi-step writes
--   also violated PRD §5.5 ("order creation and stock updates
--   transactional/idempotent to prevent duplicate orders or race conditions").
-- Problem 2 (integrity): cancelling an order flipped status without
--   restocking tracked inventory, so stock leaked on every cancellation.
-- Problem 3 (latent): digital/service lines also decremented stock_qty;
--   digital stock (seed 999) would eventually sell out and block purchases.
--
-- Fix: single-transaction SQL primitives used by the API routes:
--   * create_store_order_atomic  — order + items + stock + discount +
--     notification in ONE transaction, replay-safe under concurrency
--     (unique (idempotency_key, store_id) violation → returns winner).
--   * cancel_order_restock       — cancel + restock in ONE transaction.
--   * restock_order_items        — reusable restock helper (also used when
--     a seller marks a return refunded).
--
-- Pricing stays server-authoritative in @easyshop/shared (packages/shared);
-- this RPC persists precomputed totals but re-guards stock atomically.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- restock_order_items(p_order_id) — return physical, tracked items to stock
-- and correct sales_count. Caller wraps in a transaction (or uses the
-- cancel RPC below).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.restock_order_items(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ri record;
BEGIN
  FOR ri IN
    SELECT oi.quantity, oi.variant_id, oi.product_id, p.track_inventory
      FROM public.order_items oi
      JOIN public.products p ON p.id = oi.product_id
     WHERE oi.order_id = p_order_id
       AND oi.fulfillment_type = 'physical'
  LOOP
    IF ri.track_inventory THEN
      UPDATE public.products
         SET stock_qty = stock_qty + ri.quantity,
             updated_at = now()
       WHERE id = ri.product_id;
      IF ri.variant_id IS NOT NULL THEN
        UPDATE public.product_variants
           SET stock_qty = stock_qty + ri.quantity,
               updated_at = now()
         WHERE id = ri.variant_id;
      END IF;
    END IF;
    UPDATE public.products
       SET sales_count = greatest(sales_count - ri.quantity, 0)
     WHERE id = ri.product_id;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- create_store_order_atomic(p_order jsonb, p_items jsonb) -> jsonb
--   p_order: { store_id, customer_id, idempotency_key, status, payment_method,
--              payment_status, subtotal_cents, discount_cents, shipping_cents,
--              tax_cents, total_cents, discount_code?, discount_id?,
--              shipping_address?, notes? }
--   p_items: [{ product_id, variant_id?, title, variant_title?,
--               fulfillment_type, quantity, unit_price_cents, line_total_cents,
--               digital_download_url?, service_slot? }]
--   returns: { replayed: bool, order: {...}, items: [...] }
-- ---------------------------------------------------------------------------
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
  v_order        public.orders%ROWTYPE;
  v_items        jsonb;
  v_existing_id  uuid;
  v_item         jsonb;
  v_ok           boolean;
  v_owner        uuid;
  v_item_count   int;
BEGIN
  -- Replay fast-path (same checkout retried).
  SELECT id INTO v_existing_id
    FROM public.orders
   WHERE idempotency_key = (p_order->>'idempotency_key')
     AND store_id = (p_order->>'store_id')::uuid
   LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = v_existing_id;
    SELECT coalesce(jsonb_agg(row_to_json(oi.*)), '[]'::jsonb) INTO v_items
      FROM public.order_items oi WHERE oi.order_id = v_existing_id;
    RETURN jsonb_build_object('replayed', true, 'order', to_jsonb(v_order), 'items', v_items);
  END IF;

  INSERT INTO public.orders (
    order_number, customer_id, store_id, idempotency_key, status,
    payment_method, payment_status, subtotal_cents, discount_cents,
    shipping_cents, tax_cents, total_cents, discount_code,
    shipping_address, notes, created_at, updated_at
  ) VALUES (
    'ES-' || to_char(now(), 'YYMMDD') || '-'
      || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6)),
    (p_order->>'customer_id')::uuid,
    (p_order->>'store_id')::uuid,
    p_order->>'idempotency_key',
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
      -- Raises INSUFFICIENT_STOCK inside the same transaction on failure,
      -- rolling back the order + items written above.
      v_ok := public.decrement_stock_atomic(
        (v_item->>'product_id')::uuid,
        (v_item->>'variant_id')::uuid,
        (v_item->>'quantity')::int
      );
      IF NOT v_ok THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK: %', v_item->>'title';
      END IF;
    ELSE
      -- Digital/service lines must not drain stock_qty (fixes digital
      -- products eventually "selling out"); sales_count still advances.
      UPDATE public.products
         SET sales_count = sales_count + (v_item->>'quantity')::int
       WHERE id = (v_item->>'product_id')::uuid;
    END IF;
  END LOOP;

  IF (p_order->>'discount_id') IS NOT NULL
     AND coalesce((p_order->>'discount_cents')::int, 0) > 0 THEN
    UPDATE public.discounts
       SET used_count = used_count + 1, updated_at = now()
     WHERE id = (p_order->>'discount_id')::uuid;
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
    -- Concurrent checkout with the same idempotency key: return the winner.
    SELECT * INTO v_order
      FROM public.orders
     WHERE idempotency_key = (p_order->>'idempotency_key')
       AND store_id = (p_order->>'store_id')::uuid
     LIMIT 1;
    IF v_order.id IS NOT NULL THEN
      SELECT coalesce(jsonb_agg(row_to_json(oi.*)), '[]'::jsonb) INTO v_items
        FROM public.order_items oi WHERE oi.order_id = v_order.id;
      RETURN jsonb_build_object('replayed', true, 'order', to_jsonb(v_order), 'items', v_items);
    END IF;
    RAISE;
END;
$$;

-- ---------------------------------------------------------------------------
-- cancel_order_restock(p_order_id, p_customer_id) -> jsonb(order)
-- Single transaction: guard → status flip → restock.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_order_restock(
  p_order_id   uuid,
  p_customer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF v_order.id IS NULL OR v_order.customer_id <> p_customer_id THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;
  IF v_order.status NOT IN ('pending', 'confirmed', 'processing') THEN
    RAISE EXCEPTION 'CANNOT_CANCEL: order is %', v_order.status;
  END IF;

  UPDATE public.orders
     SET status = 'cancelled', updated_at = now()
   WHERE id = p_order_id;

  PERFORM public.restock_order_items(p_order_id);

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  RETURN to_jsonb(v_order);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_store_order_atomic(jsonb, jsonb) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.cancel_order_restock(uuid, uuid) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.restock_order_items(uuid) TO service_role, postgres;
