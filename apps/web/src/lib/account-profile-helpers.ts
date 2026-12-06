import type { UserRole } from '@easyshop/shared';

export interface ProfileUpdateInput {
  fullName: string;
  phone: string;
}

export type ProfileUpdateValidationResult =
  | { ok: true; payload: { fullName: string; phone: string | null } }
  | { ok: false; error: string };

export function validateProfileUpdateInput(
  input: ProfileUpdateInput
): ProfileUpdateValidationResult {
  const fullName = input.fullName.trim();
  if (!fullName) {
    return { ok: false, error: 'Full name cannot be empty.' };
  }
  if (fullName.length > 120) {
    return { ok: false, error: 'Full name must be 120 characters or fewer.' };
  }
  const trimmedPhone = input.phone.trim();
  if (trimmedPhone.length > 40) {
    return { ok: false, error: 'Phone number must be 40 characters or fewer.' };
  }
  return {
    ok: true,
    payload: {
      fullName,
      phone: trimmedPhone ? trimmedPhone : null,
    },
  };
}

export function validatePasswordChangeInput(input: {
  newPassword: string;
  confirmPassword: string;
}): string | null {
  if (input.newPassword.length < 8) {
    return 'Use a password with at least 8 characters.';
  }
  if (input.newPassword.length > 72) {
    return 'Password must be 72 characters or fewer.';
  }
  if (input.newPassword !== input.confirmPassword) {
    return 'The two passwords do not match.';
  }
  return null;
}

export function canAccessSellerStudio(role: UserRole | undefined | null): boolean {
  return role === 'seller' || role === 'super_admin';
}

export function canAccessAdminConsole(role: UserRole | undefined | null): boolean {
  return role === 'super_admin';
}
