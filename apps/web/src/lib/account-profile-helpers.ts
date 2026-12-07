export type AccountRole = 'customer' | 'seller' | 'super_admin' | string;

export interface ProfileUpdateValidationResult {
  valid: boolean;
  fullName: string;
  phone: string;
  error: string | null;
}

export function validateProfileUpdateInput(input: {
  fullName: string;
  phone: string;
}): ProfileUpdateValidationResult {
  const fullName = input.fullName.trim();
  const phone = input.phone.trim();

  if (!fullName) {
    return { valid: false, fullName, phone, error: 'Please enter your full name.' };
  }
  if (fullName.length > 120) {
    return {
      valid: false,
      fullName,
      phone,
      error: 'Full name must be 120 characters or fewer.',
    };
  }
  if (phone.length > 32) {
    return {
      valid: false,
      fullName,
      phone,
      error: 'Phone number must be 32 characters or fewer.',
    };
  }
  return { valid: true, fullName, phone, error: null };
}

export function validatePasswordChangeInput(input: {
  newPassword: string;
  confirmPassword: string;
}): { valid: boolean; error: string | null } {
  if (input.newPassword.length < 8) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters long.',
    };
  }
  if (input.newPassword !== input.confirmPassword) {
    return {
      valid: false,
      error: 'Passwords do not match. Check both fields and try again.',
    };
  }
  return { valid: true, error: null };
}

export function canAccessSellerStudio(role: AccountRole | null | undefined): boolean {
  return role === 'seller' || role === 'super_admin';
}

export function canAccessAdminConsole(role: AccountRole | null | undefined): boolean {
  return role === 'super_admin';
}

export function formatAccountRoleLabel(role: AccountRole | null | undefined): string {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'seller') return 'Seller';
  return 'Customer';
}
