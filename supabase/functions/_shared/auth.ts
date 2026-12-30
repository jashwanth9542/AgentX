import { getSupabaseAdmin, getSupabaseUserClient } from './supabaseAdmin.ts';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

export async function requireAuth(req: Request): Promise<AuthenticatedUser> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('UNAUTHORIZED');
  }

  const client = getSupabaseUserClient(authHeader);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('UNAUTHORIZED');
  }

  return {
    id: data.user.id,
    email: data.user.email ?? null,
  };
}

/**
 * Ensures the authenticated account exists and is not suspended.
 * Used for privileged mutation/execution endpoints (AI commands, approvals, billing).
 */
export async function requireActiveAuth(req: Request): Promise<AuthenticatedUser> {
  const user = await requireAuth(req);
  const admin = getSupabaseAdmin();
  const { data: profile } = await admin
    .from('profiles')
    .select('is_suspended')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.is_suspended) {
    throw new Error('ACCOUNT_SUSPENDED');
  }
  return user;
}

export async function requireAdmin(req: Request): Promise<AuthenticatedUser> {
  const user = await requireActiveAuth(req);
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'admin')
    .maybeSingle();

  if (error || !data) {
    throw new Error('FORBIDDEN');
  }
  return user;
}
