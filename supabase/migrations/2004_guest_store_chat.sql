-- 2004: Guest store chat (owner request, 2026-12-06)
-- Visitors can chat with a store's AI without creating an account. Anonymous
-- threads are keyed by the same X-Guest-Token the web client already sends
-- for guest carts; customer_id becomes nullable and guest threads carry
-- guest_token instead. chat_messages.sender_id was already nullable.

ALTER TABLE public.chat_conversations ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.chat_conversations ADD COLUMN IF NOT EXISTS guest_token TEXT;

-- One thread per guest token per store (mirrors UNIQUE(store_id, customer_id)).
-- Postgres unique constraints already tolerate multiple NULL customer_ids,
-- so guest rows never collide with the existing constraint.
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_conv_store_guest
  ON public.chat_conversations (store_id, guest_token)
  WHERE guest_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_conv_guest_token
  ON public.chat_conversations (guest_token)
  WHERE guest_token IS NOT NULL;
