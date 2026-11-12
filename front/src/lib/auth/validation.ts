/**
 * Client-side checks that mirror the backend validators, so users see
 * problems before submitting:
 * identity/auth/validators/password.py and the UserBase.username validator.
 */

export interface PasswordRule {
  id: string;
  label: string;
  test(value: string): boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  { id: "length", label: "Kamida 8 belgi", test: (v) => v.length >= 8 },
  { id: "upper", label: "Katta harf", test: (v) => /[A-ZА-Я]/.test(v) },
  { id: "lower", label: "Kichik harf", test: (v) => /[a-zа-я]/.test(v) },
  { id: "digit", label: "Raqam", test: (v) => /[0-9]/.test(v) },
  { id: "special", label: "Maxsus belgi (!@#…)", test: (v) => /[\W_]/.test(v) },
];

export function passwordValid(value: string): boolean {
  return PASSWORD_RULES.every((r) => r.test(value));
}

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 100;

/** Returns an error message, or null when the username is valid. */
export function usernameError(value: string): string | null {
  if (value.length < USERNAME_MIN) return `Kamida ${USERNAME_MIN} ta belgi`;
  if (value.length > USERNAME_MAX) return `Ko'pi bilan ${USERNAME_MAX} ta belgi`;
  if (!/^[A-Za-z]/.test(value)) return "Lotin harfi bilan boshlanishi kerak";
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(value)) return "Faqat lotin harflari, raqamlar va _";
  return null;
}

export function emailError(value: string): string | null {
  if (!value.trim()) return "Elektron pochtani kiriting";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return "Elektron pochta noto'g'ri";
  return null;
}
