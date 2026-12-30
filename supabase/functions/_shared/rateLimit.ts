import { getSupabaseAdmin } from './supabaseAdmin.ts';

export async function checkRateLimit(
  scope: string,
  userId: string,
  maxRequests = 30,
  windowSeconds = 60,
): Promise<boolean> {
  const admin = getSupabaseAdmin();
  const key = `${scope}:${userId}`;
  const now = new Date();
  const windowCutoff = new Date(now.getTime() - windowSeconds * 1000).toISOString();

  const { data, error } = await admin
    .from('rate_limit_records')
    .select('count, window_start')
    .eq('key', key)
    .maybeSingle();

  // Fail-open if rate_limit_records table permissions are temporarily unavailable so chat doesn't break silently
  if (error) return true;

  if (!data || data.window_start < windowCutoff) {
    await admin.from('rate_limit_records').upsert({
      key,
      window_start: now.toISOString(),
      count: 1,
    });
    return true;
  }

  if (data.count >= maxRequests) {
    return false;
  }

  await admin
    .from('rate_limit_records')
    .update({ count: data.count + 1 })
    .eq('key', key);

  return true;
}
