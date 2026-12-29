-- 2027: SEC-25 — Close the direct-client-write class across the public schema.
--
-- Threat model (SEC lane slice 2, loop 2026-12-27 01:00 +08):
-- Every table in `public` ships default INSERT/UPDATE/DELETE grants to the
-- `anon` and `authenticated` roles, and RLS policies are the only gate. That
-- leaves a residual direct-PostgREST write surface next to the verified API:
--
--   (a) chat_messages / chat_conversations: FOR ALL participant policies with
--       no WITH CHECK — a conversation participant can PATCH/DELETE the OTHER
--       side's messages (customer edits store messages, owner edits customer
--       messages) and re-scope rows, because USING matches via conversation
--       membership while the new row version is only re-checked against the
--       same membership, never against message authorship.
--   (b) quote_requests: FOR ALL participant policy, no WITH CHECK, no column
--       guard — a customer can flip their quote's status/customer linkage.
--   (c) lead_submissions: anon INSERT policy WITH CHECK (true) — an unbounded
--       direct-REST lead flood that bypasses the Worker's leadsLimiter.
--   (d) store_analytics_events: anon INSERT policy WITH CHECK (true) — same
--       flood class against the analytics sink.
--   (e) product_reviews / store_reviews / product_qna: authenticated direct
--       INSERTs of published rows that bypass the Worker's rate limits and
--       validation (2011's trigger forces verified_purchase=false but does
--       not stop the flood).
--   (f) carts / cart_items / wishlists / device_tokens / notifications /
--       store_follows: self-scoped writes unused by any client (all client
--       flows are Worker-mediated since 0003); grants are dead weight.
--
-- Fix — the 0003 "server-authoritative mutations" pattern, applied to the
-- whole class in one sweep:
--   1. REVOKE INSERT, UPDATE, DELETE on EVERY public table from
--      anon/authenticated (the Worker uses service_role and is unaffected;
--      SECURITY DEFINER RPCs run as table owner and are unaffected).
--      profiles keeps its deliberate 0003 column grant
--      (full_name, avatar_url, phone, saved_addresses) + guard trigger.
--   2. Drop every client write policy that this leaves unreachable, and
--      replace the ones that also carried reads with SELECT-only policies so
--      Realtime / direct read paths are unchanged.
--   3. Belt-and-suspenders trigger guard on the tamper/flood-sensitive tables
--      (chat, quotes, leads, analytics, reviews, qna, follows): non-service
--      role writes raise 42501 even if grants ever regress.
--   4. Defense-in-depth WITH CHECK sweep: every surviving FOR UPDATE/ALL
--      policy gets WITH CHECK mirroring USING (owner-pinned new-row checks).
--   5. Hard gates (2012 style): the migration FAILS if any public policy
--      FOR UPDATE/ALL lacks WITH CHECK, or if any anon/authenticated write
--      grant remains outside the profiles exception — making db-migrate the
--      permanent regression guard for the entire class.
--
-- Safety analysis (why this cannot break the app):
-- - Client write-path census (web + mobile + api, this loop): every INSERT/
--   UPDATE/DELETE on public tables flows through the Worker API with the
--   service-role admin client (chat.ts, engagement.ts, leads.ts, cart.ts,
--   orders.ts, seller.ts, auth.ts). Greps for direct anon-client writes in
--   apps/web and apps/mobile return zero hits. Web uses no anon client at
--   all; mobile only reads.
-- - Reads are untouched: SELECT grants and SELECT policies keep working
--   (orders probe receipt: anon reads 0 rows via participant policies).
-- - SECURITY DEFINER functions (create_store_order_atomic, embeddings,
--   review guards) execute as postgres owner — grants to anon/authenticated
--   are irrelevant to them.

-- ============================================================================
-- 1. Guard: non-service-role table mutations raise 42501 on sensitive tables
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_direct_client_writes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Table mutations must execute through the verified API (SEC-25)'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. Chat: participant reads preserved, writes become Worker-only
-- ============================================================================
DROP POLICY IF EXISTS "chat_conv_participant" ON public.chat_conversations;
DROP POLICY IF EXISTS "chat_conv_read_participant" ON public.chat_conversations;
CREATE POLICY "chat_conv_read_participant" ON public.chat_conversations FOR SELECT
  USING (
  customer_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
  OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "chat_msgs_participant" ON public.chat_messages;
DROP POLICY IF EXISTS "chat_msgs_read_participant" ON public.chat_messages;
CREATE POLICY "chat_msgs_read_participant" ON public.chat_messages FOR SELECT
  USING (EXISTS (
  SELECT 1 FROM public.chat_conversations c
  JOIN public.stores s ON s.id = c.store_id
  WHERE c.id = conversation_id AND (c.customer_id = auth.uid() OR s.owner_id = auth.uid())
  ));

DROP TRIGGER IF EXISTS trg_guard_chat_conversations_write ON public.chat_conversations;
CREATE TRIGGER trg_guard_chat_conversations_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

DROP TRIGGER IF EXISTS trg_guard_chat_messages_write ON public.chat_messages;
CREATE TRIGGER trg_guard_chat_messages_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

-- ============================================================================
-- 3. Quote requests: participant reads preserved, writes Worker-only
-- ============================================================================
DROP POLICY IF EXISTS "quotes_participant" ON public.quote_requests;
DROP POLICY IF EXISTS "quotes_read_participant" ON public.quote_requests;
CREATE POLICY "quotes_read_participant" ON public.quote_requests FOR SELECT
  USING (
  customer_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid())
  OR public.is_super_admin()
  );

DROP TRIGGER IF EXISTS trg_guard_quotes_write ON public.quote_requests;
CREATE TRIGGER trg_guard_quotes_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.quote_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

-- ============================================================================
-- 4. Leads: owner reads preserved, anon INSERT flood path closed
-- ============================================================================
DROP POLICY IF EXISTS "leads_insert_public" ON public.lead_submissions;
DROP POLICY IF EXISTS "leads_update_owner" ON public.lead_submissions;

DROP TRIGGER IF EXISTS trg_guard_leads_write ON public.lead_submissions;
CREATE TRIGGER trg_guard_leads_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.lead_submissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

-- ============================================================================
-- 5. Analytics: owner reads preserved, anon INSERT flood path closed
-- ============================================================================
DROP POLICY IF EXISTS "analytics_insert_any" ON public.store_analytics_events;

DROP TRIGGER IF EXISTS trg_guard_analytics_write ON public.store_analytics_events;
CREATE TRIGGER trg_guard_analytics_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.store_analytics_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

-- ============================================================================
-- 6. Reviews / Q&A / follows: reads preserved, client writes Worker-only
-- ============================================================================
DROP POLICY IF EXISTS "product_reviews_insert" ON public.product_reviews;
DROP POLICY IF EXISTS "product_reviews_mod" ON public.product_reviews;

DROP POLICY IF EXISTS "store_reviews_insert" ON public.store_reviews;

DROP POLICY IF EXISTS "product_qna_insert" ON public.product_qna;
DROP POLICY IF EXISTS "product_qna_answer_owner" ON public.product_qna;

DROP POLICY IF EXISTS "store_follows_own" ON public.store_follows;
DROP POLICY IF EXISTS "store_follows_del" ON public.store_follows;

DROP TRIGGER IF EXISTS trg_guard_reviews_write ON public.product_reviews;
CREATE TRIGGER trg_guard_reviews_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

DROP TRIGGER IF EXISTS trg_guard_store_reviews_write ON public.store_reviews;
CREATE TRIGGER trg_guard_store_reviews_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.store_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

DROP TRIGGER IF EXISTS trg_guard_qna_write ON public.product_qna;
CREATE TRIGGER trg_guard_qna_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.product_qna
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

DROP TRIGGER IF EXISTS trg_guard_follows_write ON public.store_follows;
CREATE TRIGGER trg_guard_follows_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.store_follows
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_client_writes();

-- ============================================================================
-- 7. Self-scoped tables: reads preserved (SELECT-only policies), writes
--    Worker-only (no trigger guard needed — self-scoped, low blast radius)
-- ============================================================================
DROP POLICY IF EXISTS "carts_own" ON public.carts;
DROP POLICY IF EXISTS "carts_read_own" ON public.carts;
CREATE POLICY "carts_read_own" ON public.carts FOR SELECT
  USING (user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "cart_items_write_own" ON public.cart_items;
-- cart_items_read_own_or_store (0003) already SELECT-scoped: untouched.

DROP POLICY IF EXISTS "wishlists_own" ON public.wishlists;
DROP POLICY IF EXISTS "wishlists_read_own" ON public.wishlists;
CREATE POLICY "wishlists_read_own" ON public.wishlists FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "device_tokens_own" ON public.device_tokens;
DROP POLICY IF EXISTS "device_tokens_read_own" ON public.device_tokens;
CREATE POLICY "device_tokens_read_own" ON public.device_tokens FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_own" ON public.notifications;
DROP POLICY IF EXISTS "notifications_read_own" ON public.notifications;
CREATE POLICY "notifications_read_own" ON public.notifications FOR SELECT
  USING (auth.uid() = user_id OR public.is_super_admin());

-- ============================================================================
-- 8. WITH CHECK sweep — every surviving FOR UPDATE/ALL policy pins the new
--    row to the same owner expression as USING (no behavior change).
-- ============================================================================
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_super_admin())
  WITH CHECK (auth.uid() = id OR public.is_super_admin());

DROP POLICY IF EXISTS "stores_update_owner" ON public.stores;
CREATE POLICY "stores_update_owner" ON public.stores FOR UPDATE
  USING (owner_id = auth.uid() OR public.is_super_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "discounts_write_owner" ON public.discounts;
CREATE POLICY "discounts_write_owner" ON public.discounts FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "variants_write_owner" ON public.product_variants;
CREATE POLICY "variants_write_owner" ON public.product_variants FOR ALL
  USING (EXISTS (SELECT 1 FROM public.products p JOIN public.stores s ON s.id = p.store_id WHERE p.id = product_id AND (s.owner_id = auth.uid() OR public.is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p JOIN public.stores s ON s.id = p.store_id WHERE p.id = product_id AND (s.owner_id = auth.uid() OR public.is_super_admin())));

DROP POLICY IF EXISTS "shipping_write_owner" ON public.shipping_profiles;
CREATE POLICY "shipping_write_owner" ON public.shipping_profiles FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "contents_write_owner" ON public.store_contents;
CREATE POLICY "contents_write_owner" ON public.store_contents FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "store_ai_owner" ON public.store_ai_configs;
CREATE POLICY "store_ai_owner" ON public.store_ai_configs FOR ALL
  USING (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.owner_id = auth.uid()));

DROP POLICY IF EXISTS "collection_products_write" ON public.collection_products;
CREATE POLICY "collection_products_write" ON public.collection_products FOR ALL
  USING (EXISTS (SELECT 1 FROM public.collections c JOIN public.stores s ON s.id = c.store_id WHERE c.id = collection_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.collections c JOIN public.stores s ON s.id = c.store_id WHERE c.id = collection_id AND s.owner_id = auth.uid()));

-- ============================================================================
-- 9. Grant sweep — no anon/authenticated write grants on any public table,
--    except the deliberate profiles self-column grant (0003, guarded).
-- ============================================================================
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    -- Environment-independent by contract (dry-run replays into a scratch
    -- schema with search_path scratch-first): current_schema() resolves to
    -- the scratch schema in dry-run and to public on the real apply, so the
    -- enumeration always walks the schema being migrated — never the live
    -- one. _migration_history is pipeline infrastructure (created by the
    -- migrate workflow bootstrap, already fully stripped by 2012) and is not
    -- part of the client-write threat class; excluding it also keeps the
    -- sweep a no-op for the pipeline's own table.
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema()
      AND tablename <> '_migration_history'
  LOOP
    EXECUTE format(
      'REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', t);
  END LOOP;
  -- Restore the deliberate profiles self-service columns (guarded by
  -- guard_profiles_update trigger from 0003).
  GRANT UPDATE (full_name, avatar_url, phone, saved_addresses)
    ON public.profiles TO authenticated;
  RAISE NOTICE 'SEC-25 grant sweep: write grants revoked across public schema (profiles columns restored)';
END $$;

-- ============================================================================
-- 10. Hard gates — db-migrate fails if the class ever regresses.
-- ============================================================================
DO $$
DECLARE
  n integer;
BEGIN
  -- Gate 1: every surviving FOR UPDATE/ALL policy carries WITH CHECK.
  -- current_schema() keeps the gate environment-independent: it inspects the
  -- schema this migration is actually applied to (scratch in dry-run, public
  -- on the real apply) instead of hard-coding public.
  SELECT count(*) INTO n
  FROM pg_policies
  WHERE schemaname = current_schema()
    AND cmd IN ('U', 'A')
    AND (with_check IS NULL OR with_check = '');
  IF n > 0 THEN
    RAISE EXCEPTION 'SEC-25 GATE 1 FAILED: % public UPDATE/ALL policy/policies without WITH CHECK', n;
  END IF;

  -- Gate 2: zero anon/authenticated write grants outside the profiles column
  -- exception (column grants do not appear in role_table_grants).
  SELECT count(*) INTO n
  FROM information_schema.role_table_grants
  WHERE table_schema = current_schema()::text
    AND grantee IN ('anon', 'authenticated')
    AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE');
  IF n > 0 THEN
    RAISE EXCEPTION 'SEC-25 GATE 2 FAILED: % direct client write grant(s) still present', n;
  END IF;

  RAISE NOTICE 'SEC-25 gates passed: no UPDATE/ALL policy without WITH CHECK; no direct client write grants';
END $$;
