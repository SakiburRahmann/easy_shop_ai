-- ============================================================================
-- 2005: Order status history (buyer/seller order timeline)
-- ============================================================================
-- Established marketplaces show every order as a timeline ("Placed -> Confirmed
-- -> Shipped -> Delivered"). Our order status changes already happen through
-- many paths (checkout RPC place_order, seller PATCH status, buyer cancel,
-- return accept/reject) — instead of touching every writer, a trigger records
-- each transition. Zero application-code changes for capture.
--
-- RLS: enabled with NO policies (service-role/admin API reads and writes only),
-- matching the privacy posture of 0005_privacy_grants.sql.

CREATE TABLE IF NOT EXISTS public.order_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_order_status_events_order
  ON public.order_status_events(order_id, created_at);

ALTER TABLE public.order_status_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.record_order_status_event()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.order_status_events(order_id, from_status, to_status)
    VALUES (NEW.id, NULL, NEW.status);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.order_status_events(order_id, from_status, to_status)
    VALUES (NEW.id, OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_status_event_insert ON public.orders;
CREATE TRIGGER trg_order_status_event_insert
AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.record_order_status_event();

DROP TRIGGER IF EXISTS trg_order_status_event_update ON public.orders;
CREATE TRIGGER trg_order_status_event_update
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.record_order_status_event();
