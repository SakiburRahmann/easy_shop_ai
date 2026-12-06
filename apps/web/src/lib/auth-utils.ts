export function normalizeAuthEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSignInInput(email: string, password: string): string | null {
  const cleanEmail = normalizeAuthEmail(email);
  if (!EMAIL_RE.test(cleanEmail)) {
    return 'Enter a valid email address.';
  }
  if (!password) {
    return 'Enter your password.';
  }
  return null;
}

export function validateSignUpInput(input: {
  email: string;
  password: string;
  confirmPassword?: string;
  fullName: string;
  minNameLength?: number;
}): string | null {
  const minName = input.minNameLength ?? 2;
  if (input.fullName.trim().length < minName) {
    return minName <= 1
      ? 'Enter your full name.'
      : `Enter your full name (at least ${minName} characters).`;
  }
  const cleanEmail = normalizeAuthEmail(input.email);
  if (!EMAIL_RE.test(cleanEmail)) {
    return 'Enter a valid email address.';
  }
  if (input.password.length < 8) {
    return 'Use a password with at least 8 characters.';
  }
  if (input.password.length > 72) {
    return 'Password must be 72 characters or fewer.';
  }
  if (input.confirmPassword !== undefined && input.password !== input.confirmPassword) {
    return 'The two passwords do not match.';
  }
  return null;
}

export function mapAuthError(msg: string): string {
  const clean = msg.trim();
  if (!clean) return 'Authentication failed. Please try again.';
  if (/email not confirmed/i.test(clean)) {
    return 'Your email is not confirmed yet. Try creating the account again to activate it instantly, or use "Forgot password?".';
  }
  if (/invalid login credentials/i.test(clean)) {
    return 'Wrong email or password. Double-check them, or use "Forgot password?" to reset.';
  }
  if (/already (been )?registered|already exists|email_exists/i.test(clean)) {
    return 'An account with this email already exists. Please sign in or reset your password.';
  }
  if (/over_email_send_rate_limit|email rate limit/i.test(clean)) {
    return 'Too many attempts: Supabase built-in email sending is temporarily rate-limited (2/hour). Please wait or create an account with a fresh email.';
  }
  if (/rate.?limit|too many/i.test(clean)) {
    return 'Too many attempts right now. Please wait a minute and try again.';
  }
  if (/email_address_invalid|invalid email/i.test(clean)) {
    return 'Please enter a valid email address with a standard domain.';
  }
  if (/weak_password|password should be at least|invalid request payload/i.test(clean)) {
    return 'Please check your name, email, and password (at least 8 characters).';
  }
  if (/same password/i.test(clean)) {
    return 'Choose a new password that differs from your previous one.';
  }
  return clean;
}

export function isEmailExistsError(msg: string | null | undefined): boolean {
  if (!msg) return false;
  return /already exists|already (been )?registered|email_exists/i.test(msg);
}

/**
 * Whether an auth error message is about a specific field. Used to set
 * `aria-invalid` on the offending input so screen readers announce which
 * field needs attention instead of only reading a generic alert.
 */
export function errorMentions(
  msg: string | null | undefined,
  field: 'email' | 'password' | 'name',
): boolean {
  if (!msg) return false;
  switch (field) {
    case 'email':
      return /email/i.test(msg) && !/password/i.test(msg);
    case 'password':
      return /password/i.test(msg);
    case 'name':
      return /full name|your name/i.test(msg);
  }
}
