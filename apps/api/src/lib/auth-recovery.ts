import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Recovery helpers for accounts stuck in the pre-#18 era.
 *
 * Before PR #18, sign-up used the client-side GoTrue flow, which is subject
 * to the project's "Confirm email" setting. The built-in SMTP rate-limits
 * confirmation emails so aggressively (2/hour on free plans) that many users
 * ended up with rows in auth.users that were never confirmed: signing up with
 * such an email answers "already registered" and signing in answers
 * "Email not confirmed" forever — a dead end reported by the owner on
 * 2026-12-05 ("it says the email already exists even if it's a new email",
 * because every retry consumed a fresh address the same way).
 *
 * `activateStuckUnconfirmedAccount` looks up the auth user behind a
 * duplicate-email sign-up and, when that user was never confirmed, flips
 * `email_confirm` so the account becomes usable again (password sign-in and
 * password reset both work afterwards). Confirmed accounts are left
 * untouched and reported as alreadyConfirmed so the caller can answer 409.
 *
 * Security note: activation does NOT reveal or reset any password and never
 * returns session material. It only marks the address confirmed — the same
 * trade-off PR #18 already accepts for brand-new sign-ups. An attacker
 * "activating" someone else's address still cannot sign in (needs the
 * victim's password) and cannot read their inbox (needed for password
 * reset), so the attack surface is unchanged.
 */

const MAX_LIST_PAGES = 5;
const PAGE_SIZE = 200;

/** Minimal structural type so unit tests can inject a fake admin client. */
export interface AdminAuthApi {
  auth: {
    admin: {
      listUsers(options: { page: number; perPage: number }): PromiseLike<{
        data: {
          users: Array<{
            id: string;
            email?: string | null;
            email_confirmed_at?: string | null;
            confirmed_at?: string | null;
          }> | null;
        } | null;
        error: Error | null;
      }>;
      updateUserById(
        userId: string,
        attributes: { email_confirm: boolean }
      ): PromiseLike<{ data: { user: unknown } | null; error: Error | null }>;
    };
  };
}

export interface RecoveryResult {
  /** An existing user was found and activated (email_confirm set). */
  activated: boolean;
  /** The account exists and is already confirmed — caller should answer 409. */
  alreadyConfirmed: boolean;
}

export async function activateStuckUnconfirmedAccount(
  admin: SupabaseClient | AdminAuthApi,
  email: string
): Promise<RecoveryResult> {
  const api = (admin as unknown as AdminAuthApi).auth.admin;
  const target = email.trim().toLowerCase();

  for (let page = 1; page <= MAX_LIST_PAGES; page++) {
    const { data, error } = await api.listUsers({ page, perPage: PAGE_SIZE });
    if (error) return { activated: false, alreadyConfirmed: false };

    const users = data?.users ?? [];
    if (users.length === 0) break;

    const match = users.find((u) => (u.email ?? '').toLowerCase() === target);
    if (match) {
      if (match.email_confirmed_at || match.confirmed_at) {
        return { activated: false, alreadyConfirmed: true };
      }
      const { error: updateError } = await api.updateUserById(match.id, {
        email_confirm: true,
      });
      if (updateError) return { activated: false, alreadyConfirmed: false };
      return { activated: true, alreadyConfirmed: false };
    }

    if (users.length < PAGE_SIZE) break;
  }

  return { activated: false, alreadyConfirmed: false };
}
