import type { ChatMessageDTO } from '@easyshop/shared';

export interface QuickDateChoice {
  label: string;
  isoDate: string;
}

export interface QuickTimeChoice {
  label: string;
  value: string;
}

export const QUICK_TIME_CHOICES: QuickTimeChoice[] = [
  { label: '9:00 AM', value: '09:00' },
  { label: '11:00 AM', value: '11:00' },
  { label: '2:00 PM', value: '14:00' },
  { label: '4:30 PM', value: '16:30' },
];

export function mergeConversationMessages(
  prev: ChatMessageDTO[],
  incoming: Array<ChatMessageDTO | null | undefined>
): ChatMessageDTO[] {
  const byId = new Map<string, ChatMessageDTO>();
  for (const m of prev) {
    if (m && m.id) byId.set(m.id, m);
  }
  for (const m of incoming) {
    if (m && m.id) byId.set(m.id, m);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export function getStoreChatStarterPrompts(storeName: string): string[] {
  const cleanName = storeName.trim() || 'this store';
  return [
    `What is your top bestseller at ${cleanName}?`,
    'What are your shipping times & return policy?',
    'Do you offer bulk or wholesale pricing?',
  ];
}

export function formatChatRoleLabel(
  senderRole: ChatMessageDTO['senderRole'],
  storeName: string,
  personaName: string
): string {
  if (senderRole === 'customer') return 'You';
  if (senderRole === 'seller') return `${storeName || 'Store'} Owner`;
  if (senderRole === 'system') return 'System';
  return personaName || `${storeName || 'Store'} Concierge`;
}

export function buildQuickDateChoices(daysCount = 4, baseDate = new Date()): QuickDateChoice[] {
  const count = Math.max(1, Math.min(7, Math.floor(daysCount)));
  const out: QuickDateChoice[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const isoDate = `${yyyy}-${mm}-${dd}`;
    const label =
      i === 0
        ? 'Today'
        : i === 1
          ? 'Tomorrow'
          : dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    out.push({ label, isoDate });
  }
  return out;
}
