/**
 * Shared auth error mapping for sign-in / sign-up surfaces (web).
 *
 * GoTrue's raw messages are terse ("Invalid login credentials"); map them to
 * actionable copy so users always know their next step. Unknown messages are
 * passed through unchanged.
 */
export function mapAuthError(msg: string): string {
  if (/email not confirmed/i.test(msg)) {
    return 'Your email is not confirmed yet. Please confirm via the link we emailed you, then try again — or use "Forgot password?" below.';
  }
  if (/invalid login credentials/i.test(msg)) {
    return 'Wrong email or password. Double-check them, or use "Forgot password?" below.';
  }
  if (/rate limit|too many/i.test(msg)) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (/signup requires a valid password|password should be at least/i.test(msg)) {
    return 'Your password must be at least 8 characters. Try a longer one.';
  }
  return msg;
}
