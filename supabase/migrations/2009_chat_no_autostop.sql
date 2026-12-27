-- AI chat stays on unless the seller pauses it: the AI shouldn't stop
-- automatically the moment someone clicks chat with the owner. The owner
-- should be the one who pauses AI chat when they see the message and want to
-- chat themselves.
--
-- Customer human-requests and AI outages no longer flip the conversation
-- mode, and auto_escalate_on_uncertainty became opt-in for NEW stores. This
-- migration aligns EXISTING data, which was default-initialized to true by
-- the previous code (not by seller choice):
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
