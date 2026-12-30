import type {
  AuthActionResult,
  AuthSession,
  PasswordStrengthResult,
} from '../types/auth';
import { isSupabaseConfigured, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, supabase } from './supabaseClient';

export const AUTH_SESSION_STORAGE_KEY = 'agentx_auth_session_v1';

export function isSupabaseAuthConfigured(): boolean {
  return isSupabaseConfigured();
}

export async function checkGoogleLoginAvailable(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    });
    if (!resp.ok) return false;
    const data = (await resp.json()) as { external?: { google?: boolean } };
    return Boolean(data.external?.google);
  } catch {
    return false;
  }
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Please enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  const clamped = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    0: 'Very weak',
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Very strong',
  };
  return { score: clamped, label: labels[clamped] };
}

function persistLocalSession(session: AuthSession | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!session) {
      window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

export function enterGuestSession(): AuthSession {
  const guest: AuthSession = {
    mode: 'guest',
    userId: 'guest',
    email: '',
    fullName: 'Guest',
    provider: 'guest',
  };
  persistLocalSession(guest);
  return guest;
}

export function restoreAuthSession(): AuthSession | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed?.userId || !parsed?.mode) return null;
    if (parsed.mode === 'authenticated' && !isSupabaseConfigured()) {
      persistLocalSession(null);
      return null;
    }
    return parsed as AuthSession;
  } catch {
    return null;
  }
}

export async function syncSupabaseSession(): Promise<AuthSession | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  if (!s?.user) return null;
  const session: AuthSession = {
    mode: 'authenticated',
    userId: s.user.id,
    email: s.user.email ?? '',
    fullName:
      (s.user.user_metadata?.full_name as string | undefined) ||
      s.user.email?.split('@')[0] ||
      'AgentX User',
    provider: s.user.app_metadata?.provider === 'google' ? 'google' : 'email',
    accessToken: s.access_token,
    refreshToken: s.refresh_token,
    expiresAt: s.expires_at ? s.expires_at * 1000 : undefined,
  };
  persistLocalSession(session);
  return session;
}

export async function signInWithEmail(
  email: string,
  password: string,
  _rememberMe = true
): Promise<AuthActionResult> {
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, message: emailErr };
  if (!password) return { ok: false, message: 'Please enter your password.' };

  if (!supabase) {
    return {
      ok: false,
      message:
        'Supabase authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or continue as Guest.',
    };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error || !data.session || !data.user) {
    return {
      ok: false,
      message: error?.message || 'Invalid email or password.',
    };
  }

  const session: AuthSession = {
    mode: 'authenticated',
    userId: data.user.id,
    email: data.user.email ?? email.trim(),
    fullName:
      (data.user.user_metadata?.full_name as string | undefined) ||
      email.trim().split('@')[0],
    provider: 'email',
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at ? data.session.expires_at * 1000 : undefined,
  };
  persistLocalSession(session);
  return { ok: true, session };
}

export async function signUpWithEmail(
  fullName: string,
  email: string,
  password: string
): Promise<AuthActionResult> {
  if (!fullName.trim()) {
    return { ok: false, message: 'Please enter your full name.' };
  }
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, message: emailErr };
  if (password.length < 8) {
    return { ok: false, message: 'Password must be at least 8 characters long.' };
  }

  if (!supabase) {
    return {
      ok: false,
      message:
        'Supabase authentication is not configured. Continue as Guest or configure public Supabase keys.',
    };
  }

  const emailRedirectTo =
    typeof window !== 'undefined' ? window.location.origin : undefined;
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { full_name: fullName.trim() },
      emailRedirectTo,
    },
  });

  if (error) {
    return { ok: false, message: error.message };
  }

  if (!data.session || !data.user) {
    return {
      ok: true,
      requiresEmailVerification: true,
      message: 'Account created! Please check your email to verify your address before signing in.',
    };
  }

  const session: AuthSession = {
    mode: 'authenticated',
    userId: data.user.id,
    email: data.user.email ?? email.trim(),
    fullName: fullName.trim(),
    provider: 'email',
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at ? data.session.expires_at * 1000 : undefined,
    isNewSignup: true,
  };
  persistLocalSession(session);
  return { ok: true, session };
}

export function startGoogleOAuth(): AuthActionResult {
  if (!supabase || typeof window === 'undefined') {
    return {
      ok: false,
      message: 'Google sign-in is unavailable because Supabase is not configured.',
    };
  }
  void supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  return { ok: true };
}

export async function requestPasswordReset(email: string): Promise<AuthActionResult> {
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, message: emailErr };
  if (!supabase) {
    return {
      ok: false,
      message: 'Password recovery is unavailable because Supabase is not configured.',
    };
  }
  const redirectTo =
    typeof window !== 'undefined' ? window.location.origin : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo,
  });
  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: 'If an account exists for that email, a password reset link has been sent.',
  };
}

export async function logoutAuthSession(): Promise<void> {
  if (supabase) {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Clear local session regardless
    }
  }
  persistLocalSession(null);
}
