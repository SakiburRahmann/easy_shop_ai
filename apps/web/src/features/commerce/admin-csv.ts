/**
 * Admin overview CSV export — kept in its own module ON PURPOSE.
 *
 * The download needs a raw authenticated fetch (session bearer token via the
 * supabase client), while `features/commerce/api.ts` sits in the import graph
 * of many customer routes (marketplace, compare, search...). Importing the
 * supabase module there for one admin-only function grew every one of those
 * route chunks (RFC-004 caught /compare +434 bytes). Only the admin overview
 * page imports this file, so the cost stays where the feature lives — the
 * same isolation the seller export gets from `lib/studio-api.ts`.
 */
import { API_BASE_URL, ApiClientError } from '@/lib/api-client';
import { loadSupabaseClient } from '@/lib/supabase';

import type { AdminOverviewRangeDays } from './api';

/** CSV download of the daily activity series (mirrors the seller export pattern). */
export async function exportAdminOverviewCsv(days: AdminOverviewRangeDays): Promise<Blob> {
  const supabase = await loadSupabaseClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const headers = new Headers();
  if (session?.access_token) {
    headers.set('Authorization', `Bearer ${session.access_token}`);
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1/admin/overview/export.csv?days=${days}`, { headers });
  } catch {
    throw new ApiClientError('NETWORK_ERROR', 'Network error while exporting the CSV.', 0);
  }
  if (!res.ok) {
    throw new ApiClientError('EXPORT_FAILED', `CSV export failed (HTTP ${res.status}).`, res.status);
  }
  return res.blob();
}
