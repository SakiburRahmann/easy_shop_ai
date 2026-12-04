-- ============================================================================
-- 2002_superseded_rpcs.sql
-- Follow-up to 2001: Lane 3b shipped restore_stock_atomic (migration 0004)
-- plus richer cancel/refund flows in apps/api (payment refund + promo-code
-- rollback + concurrent-cancel guard). The two RPCs below from 2001 are
-- therefore superseded — drop them so the platform keeps ONE mechanism per
-- concern (checkout writes = create_store_order_atomic; restock =
-- restore_stock_atomic).
-- ============================================================================

DROP FUNCTION IF EXISTS public.cancel_order_restock(uuid, uuid);
DROP FUNCTION IF EXISTS public.restock_order_items(uuid);
