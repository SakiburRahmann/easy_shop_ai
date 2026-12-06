export type AdminModerationStatus = 'flagged' | 'published' | 'hidden';
export type UserRole = 'customer' | 'seller' | 'super_admin';

export function resolveStoreAdminStatus(
  status: string | undefined
): 'active' | 'draft' | 'suspended' | undefined {
  if (status === undefined) return undefined;
  if (status === 'suspended' || status === 'hidden') return 'suspended';
  if (status === 'draft') return 'draft';
  return 'active';
}

export function resolveProductAdminStatus(
  status: string | undefined
): 'active' | 'draft' | 'archived' | 'suspended' | undefined {
  if (status === undefined) return undefined;
  if (status === 'suspended' || status === 'hidden') return 'suspended';
  if (status === 'draft' || status === 'archived') return status;
  return 'active';
}

export function resolveModerationStatusesFilter(statusParam: string | undefined): AdminModerationStatus[] {
  if (statusParam === 'flagged' || statusParam === 'published' || statusParam === 'hidden') {
    return [statusParam];
  }
  return ['flagged', 'published', 'hidden'];
}

export function canUpdateUserRole(actorId: string, targetUserId: string, nextRole: UserRole): boolean {
  if (actorId === targetUserId && nextRole !== 'super_admin') {
    return false;
  }
  return true;
}
/**
 * Sanitize free-text search terms interpolated into PostgREST `.or()` /
 * `.ilike()` filter strings so `,`, `(`, `)`, `*`, `%`, `_`, and `\` cannot
 * break filter grammar or inject full-table wildcard scans.
 */
export function sanitizeSearchFilterTerm(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/[,()*\\%_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
