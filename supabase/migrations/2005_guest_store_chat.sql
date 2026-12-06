-- Guest store chat (owner directive 2026-12-06 02:06, part 2): the public
-- storefront AI chat must not require sign-up. Conversations are keyed either
-- by the signed-in customer (unchanged) or by the guest token the web/mobile
-- clients already send on every request (same mechanism as guest carts).
--
-- customer_id becomes NULLable for guest conversations; chat_messages
-- .sender_id was already nullable, so guest messages need no change here.
-- The partial unique index keeps one conversation per (store, guest token)
-- while the original UNIQUE(store_id, customer_id) keeps covering signed-in
-- shoppers — Postgres UNIQUE treats NULLs as distinct, so guest rows would
-- otherwise duplicate on every visit.

ALTER TABLE public.chat_conversations
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE public.chat_conversations
  ADD COLUMN IF NOT EXISTS guest_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_conv_store_guest
  ON public.chat_conversations (store_id, guest_token)
  WHERE guest_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_conv_guest
  ON public.chat_conversations (guest_token)
  WHERE guest_token IS NOT NULL;
