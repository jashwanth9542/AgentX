export type AuthMode = 'guest' | 'authenticated';

export type AuthProviderKind = 'guest' | 'email' | 'google';

export interface AuthSession {
  mode: AuthMode;
  userId: string;
  email: string;
  fullName: string;
  provider: AuthProviderKind;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  isNewSignup?: boolean;
}

export interface AuthActionResult {
  ok: boolean;
  session?: AuthSession | null;
  requiresEmailVerification?: boolean;
  message?: string;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Very weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
}
