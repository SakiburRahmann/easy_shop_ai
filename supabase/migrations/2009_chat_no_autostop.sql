-- Owner directive 2026-12-07 02:19: "the ai shouldn't stop automatically the
-- moment they click chat with the owner. The owner should be the one who
-- pauses ai chat when he sees the message and wants to chat himself."
--
-- Code-level half of this directive shipped in the chat-notify-dont-stop PR:
-- customer human-requests and AI outages no longer flip the conversation mode,
-- and auto_escalate_on_uncertainty became opt-in for NEW stores. This
-- migration aligns EXISTING data, which was default-initialized to true by
-- the pre-directive code (not by seller choice):
--
-- 1. Every store's config returns to AI-always-on. Sellers can re-enable
--    uncertainty escalation per store via PUT /seller/stores/:id/ai-config.
-- 2. Conversations stuck in 'escalated' (artifacts of the old default) return
--    to AI. Conversations in 'human' mode are untouched — that is the
--    seller's deliberate Take Over state, exactly what the owner wants to be
--    the only pause mechanism.

UPDATE public.store_ai_configs
SET auto_escalate_on_uncertainty = false
WHERE auto_escalate_on_uncertainty = true;

UPDATE public.chat_conversations
SET mode = 'ai'
WHERE mode = 'escalated';
