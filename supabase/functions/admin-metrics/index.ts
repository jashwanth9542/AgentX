import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAdmin } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

type DateRange = '7d' | '30d' | '90d';

function getStartIso(range: DateRange): string {
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function buildDailySeries(timestamps: string[], range: DateRange) {
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const buckets = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    buckets.set(d, 0);
  }
  for (const ts of timestamps) {
    const day = ts.slice(0, 10);
    if (buckets.has(day)) buckets.set(day, (buckets.get(day) ?? 0) + 1);
  }
  return Array.from(buckets.entries()).map(([date, count]) => ({ date, count }));
}

/**
 * Founder admin dashboard metrics (Phase 13).
 * Server-enforced `user_roles` admin check. Returns aggregated counts & time series ONLY.
 * Never exposes private user emails, messages, files, memories, or OAuth tokens.
 */
Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const adminUser = await requireAdmin(req);
    const admin = getSupabaseAdmin();

    let range: DateRange = '30d';
    if (req.method === 'POST') {
      const body = await readJsonWithLimit<{ range?: string }>(req, 4_000).catch(() => ({ range: '30d' }));
      if (body.range === '7d' || body.range === '30d' || body.range === '90d') range = body.range;
    }
    const sinceIso = getStartIso(range);

    const [
      usersRes,
      suspendedRes,
      tasksRes,
      succeededRes,
      failedRes,
      approvalsRes,
      errorsRes,
      securityEventsRes,
      automationsRes,
      activeAutomationsRes,
      connectionsRes,
      healthRes,
      billingEventsRes,
      usageRes,
      recentTasksRes,
      recentErrorsRes,
      auditTrailRes,
    ] = await Promise.all([
      admin.from('profiles').select('id', { count: 'exact', head: true }),
      admin.from('profiles').select('id', { count: 'exact', head: true }).eq('is_suspended', true),
      admin.from('tasks').select('id', { count: 'exact', head: true }).gte('created_at', sinceIso),
      admin.from('tasks').select('id', { count: 'exact', head: true }).eq('status', 'completed').gte('created_at', sinceIso),
      admin.from('tasks').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('created_at', sinceIso),
      admin.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      admin.from('audit_logs').select('id', { count: 'exact', head: true }).ilike('event_type', '%error%').gte('created_at', sinceIso),
      admin.from('audit_logs').select('id, event_type, provider, summary, created_at').or('event_type.ilike.%security%,event_type.ilike.%approval%,event_type.ilike.%admin%').order('created_at', { ascending: false }).limit(25),
      admin.from('automations').select('id', { count: 'exact', head: true }),
      admin.from('automations').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      admin.from('connected_accounts').select('provider, status').eq('status', 'connected'),
      admin.from('integration_health').select('provider, is_configured, status, last_checked_at, detail'),
      admin.from('payment_events').select('id, status, amount_paise, currency, created_at').order('created_at', { ascending: false }).limit(20),
      admin.from('usage_records').select('metric, quantity').gte('created_at', sinceIso),
      admin.from('tasks').select('created_at').gte('created_at', sinceIso).limit(2000),
      admin.from('audit_logs').select('id, event_type, provider, summary, created_at').ilike('event_type', '%error%').order('created_at', { ascending: false }).limit(25),
      admin.from('audit_logs').select('id, event_type, summary, created_at').eq('actor_role', 'admin').order('created_at', { ascending: false }).limit(30),
    ]);

    const providerCounts: Record<string, number> = {};
    for (const row of connectionsRes.data ?? []) {
      const p = String(row.provider ?? 'unknown');
      providerCounts[p] = (providerCounts[p] ?? 0) + 1;
    }

    const usageTotals: Record<string, number> = {};
    for (const row of usageRes.data ?? []) {
      const m = String(row.metric ?? 'unknown');
      usageTotals[m] = (usageTotals[m] ?? 0) + Number(row.quantity ?? 0);
    }

    const taskTimestamps = (recentTasksRes.data ?? []).map((t) => String(t.created_at));

    await admin.from('audit_logs').insert({
      user_id: adminUser.id,
      actor_role: 'admin',
      event_type: 'admin_metrics_viewed',
      summary: `Admin viewed aggregated platform metrics (${range}).`,
    });

    return jsonResponse(req, {
      range,
      generatedAt: new Date().toISOString(),
      totalUsers: usersRes.count ?? 0,
      suspendedUsers: suspendedRes.count ?? 0,
      totalTasks: tasksRes.count ?? 0,
      successfulTasks: succeededRes.count ?? 0,
      failedTasks: failedRes.count ?? 0,
      pendingApprovals: approvalsRes.count ?? 0,
      errorEvents: errorsRes.count ?? 0,
      totalAutomations: automationsRes.count ?? 0,
      activeAutomations: activeAutomationsRes.count ?? 0,
      connectedAccountsByProvider: providerCounts,
      integrationHealth: healthRes.data ?? [],
      usageTotals,
      dailyTaskSeries: buildDailySeries(taskTimestamps, range),
      recentErrors: recentErrorsRes.data ?? [],
      recentSecurityEvents: securityEventsRes.data ?? [],
      recentBillingEvents: billingEventsRes.data ?? [],
      adminAuditTrail: auditTrailRes.data ?? [],
      envHealth: {
        geminiConfigured: Boolean(Deno.env.get('GEMINI_API_KEY')),
        youtubeConfigured: Boolean(Deno.env.get('YOUTUBE_API_KEY')),
        googleOAuthConfigured: Boolean(Deno.env.get('GOOGLE_CLIENT_ID') && Deno.env.get('GOOGLE_CLIENT_SECRET')),
        encryptionKeyConfigured: Boolean(Deno.env.get('OAUTH_TOKEN_ENCRYPTION_KEY')),
        billingEnabled: false,
        razorpayConfigured: false,
        razorpayTestMode: false,
      },
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'FORBIDDEN' ? 403 : 500;
    return errorResponse(req, code === 'FORBIDDEN' ? 'Admin access required.' : 'Unable to fetch metrics.', status, code);
  }
});
