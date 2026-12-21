import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ApiError } from './errors.js';

export const SignUpPayloadSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.').max(200),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(72, 'Password must be 72 characters or fewer.'),
  fullName: z.string().trim().min(1, 'Full name is required.').max(120),
});

export type SignUpPayload = z.infer<typeof SignUpPayloadSchema>;

export interface AuthUserSnapshot {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export function isDuplicateEmailErrorMessage(msg: string): boolean {
  return /already (been )?registered|already exists|duplicate|email_exists/i.test(msg);
}

/**
 * Gate for the stuck-confirmation cohort: unconfirmed AND never signed in.
 * These are the accounts that can never be reached by their owner through
 * normal sign-in (client-side supabase.auth.signUp fallbacks and the
 * pre-2026-12-05 legacy signups), so the duplicate-email branch of
 * POST /auth/sign-up re-sends their signup confirmation link.
 *
 * SECURITY: this predicate must never be read as "we may set a new password
 * for this account". Passwords for existing accounts are never written by the
 * sign-up endpoint — recovery requires proof of mailbox ownership (the
 * confirmation link GoTrue emails to the address), never caller-supplied
 * credentials.
 */
export function canRecoverUnconfirmedUser(user: AuthUserSnapshot | null | undefined): user is AuthUserSnapshot {
  if (!user) return false;
  return !user.email_confirmed_at && !user.last_sign_in_at;
}

export function mapAdminCreateUserError(msg: string): ApiError {
  if (isDuplicateEmailErrorMessage(msg)) {
    return new ApiError(
      409,
      'EMAIL_EXISTS',
      'An account with this email already exists. Please sign in or reset your password.'
    );
  }
  if (/email_address_invalid|invalid email/i.test(msg)) {
    return new ApiError(
      400,
      'EMAIL_INVALID',
      'This email address is not accepted. Please use a standard email domain.'
    );
  }
  if (/password/i.test(msg)) {
    return new ApiError(400, 'VALIDATION_ERROR', 'Password must be between 8 and 72 characters.');
  }
  if (/rate.?limit|too many/i.test(msg)) {
    return new ApiError(429, 'RATE_LIMITED', 'Too many sign-up attempts. Please try again in a few minutes.');
  }
  return new ApiError(502, 'SIGNUP_FAILED', `Sign-up is temporarily unavailable: ${msg}`);
}

export async function findAuthUserByEmail(
  admin: SupabaseClient,
  email: string
): Promise<AuthUserSnapshot | null> {
  const target = email.trim().toLowerCase();
  try {
    const { data: profileMatches } = await admin
      .from('profiles')
      .select('id')
      .ilike('email', target)
      .limit(5);
    if (profileMatches && profileMatches.length > 0) {
      for (const row of profileMatches) {
        if (!row?.id) continue;
        const { data: byId } = await admin.auth.admin.getUserById(row.id);
        if (byId?.user && (byId.user.email ?? '').trim().toLowerCase() === target) {
          return {
            id: byId.user.id,
            email: byId.user.email,
            email_confirmed_at: byId.user.email_confirmed_at,
            last_sign_in_at: byId.user.last_sign_in_at,
            user_metadata: byId.user.user_metadata,
          };
        }
      }
    }
  } catch {
    // Fall back cleanly to paginated Admin user listing if profiles lookup fails.
  }

  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) break;
    const match = data.users.find((u) => (u.email ?? '').trim().toLowerCase() === target);
    if (match) {
      return {
        id: match.id,
        email: match.email,
        email_confirmed_at: match.email_confirmed_at,
        last_sign_in_at: match.last_sign_in_at,
        user_metadata: match.user_metadata,
      };
    }
    if (data.users.length < 1000) break;
  }
  return null;
}
