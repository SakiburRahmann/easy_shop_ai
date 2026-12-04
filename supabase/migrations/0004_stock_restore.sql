-- Migration 0004: Stock restore for cancelled orders and failed checkouts,
-- and RPC hardening.

-- ============================================================================
-- 1. RESTORE STOCK
-- `decrement_stock_atomic` only accepts positive quantities, so it cannot put
-- reserved stock back. Cancelling an order, or a checkout that fails after some
-- lines were already reserved, needs the reverse operation. Stock is only
-- returned for products that track inventory, mirroring the decrement, and the
-- sales counter never drops below zero.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.restore_stock_atomic(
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
    SET stock_qty = stock_qty + p_quantity
    WHERE id = p_variant_id AND product_id = p_product_id;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated = 0 THEN
      RETURN false;
    END IF;
  END IF;

  UPDATE public.products
  SET
    stock_qty = CASE WHEN track_inventory THEN stock_qty + p_quantity ELSE stock_qty END,
    sales_count = GREATEST(sales_count - p_quantity, 0)
  WHERE id = p_product_id;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN true;
END;
$$;

-- ============================================================================
-- 3. RETURN REQUESTS REMEMBER THE ORDER STATUS
-- Requesting a return moves the order to `refund_requested`. When the store
-- rejects the request the order goes back to the status it had before, which
-- this column records.
-- ============================================================================
ALTER TABLE public.order_returns ADD COLUMN IF NOT EXISTS previous_order_status TEXT;

-- ============================================================================
-- 4. RPC EXECUTION PRIVILEGES
-- Stock is server-authoritative: only the Worker (service role) may change it.
-- Without this revoke any browser holding the public anon key could call the
-- functions through PostgREST and drain or inflate stock without an order.
-- ============================================================================
REVOKE EXECUTE ON FUNCTION public.decrement_stock_atomic(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.restore_stock_atomic(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_stock_atomic(UUID, UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_stock_atomic(UUID, UUID, INTEGER) TO service_role;
