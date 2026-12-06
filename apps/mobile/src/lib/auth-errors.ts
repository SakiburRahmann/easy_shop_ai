/**
 * Mobile auth error classification + friendly copy.
 *
 * Parity with web (PR #19 auth hardening + PR #20 guided auth UX):
 * both surfaces map the same GoTrue / Worker error messages to stable
 * codes so the UI can guide the user instead of showing dead-end errors.
 */

export type AuthErrorCode =
  | 'EMAIL_NOT_CONFIRMED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_EXISTS'
  | 'RATE_LIMITED'
  | 'VALIDATION'
  | 'UNKNOWN';

/**
 * Map a raw auth error message (GoTrue, Worker ApiError, or legacy flow)
 * to a stable code the UI can branch on.
 */
export function classifyAuthMessage(msg: string): AuthErrorCode {
  const m = msg ?? '';
  if (/email not confirmed/i.test(m)) return 'EMAIL_NOT_CONFIRMED';
  if (/invalid login credentials|incorrect email|wrong email or password/i.test(m)) {
    return 'INVALID_CREDENTIALS';
  }
  if (/already (been )?registered|already exists|email_exists|duplicate/i.test(m)) {
    return 'EMAIL_EXISTS';
  }
  if (/rate.?limit|too many|over_email_send_rate_limit|over_request_rate_limit/i.test(m)) {
    return 'RATE_LIMITED';
  }
  if (/invalid email|valid email|at least 8|password/i.test(m)) return 'VALIDATION';
  return 'UNKNOWN';
}

/**
 * Human-friendly copy for sign-in / sign-up errors. Keeps any unknown
 * message verbatim (definitive API answers must never be masked).
 */
export function friendlyAuthMessage(msg: string): string {
  switch (classifyAuthMessage(msg)) {
    case 'EMAIL_NOT_CONFIRMED':
      return 'Your email is not confirmed yet. Try creating the account again to confirm it automatically.';
    case 'INVALID_CREDENTIALS':
      return 'Wrong email or password. Please double-check and try again, or use Forgot password.';
    case 'EMAIL_EXISTS':
      return 'An account with this email already exists. Please sign in instead.';
    case 'RATE_LIMITED':
      return 'Too many attempts. Please wait a minute and try again.';
    default:
      return msg;
  }
}

/**
 * Human-friendly copy for password-reset emails. Supabase's built-in SMTP
 * allows only 2 reset emails per hour, so the rate-limit case is expected.
 */
export function friendlyResetMessage(msg: string): string {
  switch (classifyAuthMessage(msg)) {
    case 'RATE_LIMITED':
      return 'Reset emails are limited to 2 per hour. Please wait a bit and try again.';
    case 'VALIDATION':
      return 'Enter a valid email address to receive a reset link.';
    case 'EMAIL_EXISTS':
      // Reset links are only sent to existing accounts; this should not
      // normally surface, but keep the guidance actionable.
      return 'We could not send a reset link for this email. Double-check the address and try again.';
    default:
      return msg;
  }
}
