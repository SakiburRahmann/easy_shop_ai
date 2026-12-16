-- ============================================================================
-- 2016: Admin action audit trail (append-only log of super-admin mutations)
--
-- Problem: every super-admin mutation — PATCH /admin/stores/:id, both
-- batch-status endpoints, PATCH /admin/products/:id,
-- PATCH /admin/moderation/:kind/:id and PATCH /admin/users/:userId — is
-- unwritten history. Nothing on main records who changed what, when, or from
-- which previous value. Multi-admin platforms treat this as table stakes
-- (Shopify: order/store activity timeline; Stripe: audit log; AWS:
-- CloudTrail), and the S1-C bulk actions (migration-free, PR #391) multiplied
-- each action's blast radius to 100 rows per click.
--
-- Fix contract:
--   * public.admin_action_log — append-only: actor_id, action, entity_kind,
--     entity_id (text: uuids today, but moderation/user ids are uuids and we
--     never want a type change to break the trail), details jsonb (from/to
--     captures), created_at (UTC default).
--   * Writes happen ONLY through the admin API service client
--     (createAdminClient => service_role key), which bypasses RLS.
--   * RLS enabled, NO policies => anon/authenticated are denied everything
--     (the 2012 lesson: RLS alone denies, REVOKE is belt and braces).
--   * No UPDATE/DELETE grants exist anyway, and the db-security-audit CI
--     guard fails the build if any public table ships without RLS, so a
--     regression cannot merge silently.
--   * Read path: GET /admin/action-log (admin-read.ts, requireSuperAdmin) —
--     the trail is consumed through the admin API only, never by clients.
--
-- Indexes: created_at DESC for the default "latest activity" listing;
-- (entity_kind, entity_id) for "history of this store/product/user".
--
-- Idempotent: CREATE TABLE IF NOT EXISTS + IF NOT EXISTS indexes, safe to
-- re-run (dry-run harness replays every migration into a scratch schema).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  action text NOT NULL,
  entity_kind text NOT NULL,
  entity_id text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_admin_action_log_created_at
  ON public.admin_action_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_action_log_entity
  ON public.admin_action_log (entity_kind, entity_id);

ALTER TABLE public.admin_action_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_action_log FROM anon, authenticated;

COMMENT ON TABLE public.admin_action_log IS
  'Append-only audit trail of super-admin API mutations: actor, action, entity, before/after details. Written by the admin API service client only; RLS deny-all for client roles.';
