import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAdmin } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { redactSensitiveText } from '../_shared/security.ts';

const DEFAULTS = {
  signupEnabled: true,
  maintenanceMode: false,
  paidPlansEnabled: false,
  maxDailyCommandsPerUser: 100,
  maxUploadSizeMb: 25,
  defaultRetentionDays: null as number | null,
  publicNoticeBanner: null as string | null,
};

function validateSettings(raw: Record<string, unknown>) {
  const maxDaily = Number(raw.maxDailyCommandsPerUser);
  const maxMb = Number(raw.maxUploadSizeMb);
  const retentionRaw = raw.defaultRetentionDays;
  const retention = retentionRaw === null || retentionRaw === '' || retentionRaw === undefined ? null : Number(retentionRaw);

  if (typeof raw.signupEnabled !== 'boolean' || typeof raw.maintenanceMode !== 'boolean' || typeof raw.paidPlansEnabled !== 'boolean') {
    throw new Error('INVALID_BOOLEAN_FLAG');
  }
  if (!Number.isInteger(maxDaily) || maxDaily < 1 || maxDaily > 10_000) {
    throw new Error('INVALID_MAX_DAILY_COMMANDS');
  }
  if (!Number.isInteger(maxMb) || maxMb < 1 || maxMb > 100) {
    throw new Error('INVALID_MAX_UPLOAD_MB');
  }
  if (retention !== null && (!Number.isInteger(retention) || retention < 7 || retention > 3650)) {
    throw new Error('INVALID_RETENTION_DAYS');
  }

  const banner =
    typeof raw.publicNoticeBanner === 'string' && raw.publicNoticeBanner.trim()
      ? redactSensitiveText(raw.publicNoticeBanner.trim()).slice(0, 240)
      : null;

  if (raw.paidPlansEnabled === true) {
    throw new Error('BILLING_DISABLED');
  }

  return {
    signupEnabled: raw.signupEnabled,
    maintenanceMode: raw.maintenanceMode,
    paidPlansEnabled: false,
    maxDailyCommandsPerUser: maxDaily,
    maxUploadSizeMb: maxMb,
    defaultRetentionDays: retention,
    publicNoticeBanner: banner,
  };
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const adminUser = await requireAdmin(req);
    const admin = getSupabaseAdmin();

    if (req.method === 'GET') {
      const { data, error } = await admin
        .from('platform_settings')
        .select('value, updated_at')
        .eq('key', 'global')
        .maybeSingle();

      if (error) {
        return jsonResponse(req, { settings: DEFAULTS, persisted: false, note: 'Phase 13 migration pending.' });
      }
      return jsonResponse(req, {
        settings: { ...DEFAULTS, ...(data?.value as Record<string, unknown> | undefined) },
        updatedAt: data?.updated_at ?? null,
        persisted: Boolean(data),
      });
    }

    if (req.method === 'POST') {
      const body = await readJsonWithLimit<{ settings?: Record<string, unknown>; reason?: string }>(req, 16_000);
      if (!body.settings || typeof body.settings !== 'object') {
        return errorResponse(req, 'settings object is required.', 400, 'INVALID_INPUT');
      }

      let validated;
      try {
        validated = validateSettings(body.settings);
      } catch (vErr) {
        return errorResponse(req, vErr instanceof Error ? vErr.message : 'Invalid settings.', 400, 'VALIDATION_FAILED');
      }

      const reason = redactSensitiveText((body.reason ?? 'Platform settings updated').trim()).slice(0, 240);

      const { error } = await admin
        .from('platform_settings')
        .upsert({
          key: 'global',
          value: validated,
          updated_by: adminUser.id,
          updated_at: new Date().toISOString(),
        });

      if (error) {
        return errorResponse(
          req,
          'Could not save platform settings. Ensure Phase 13 SQL migration has been applied.',
          503,
          'MIGRATION_PENDING',
        );
      }

      await admin.from('audit_logs').insert({
        user_id: adminUser.id,
        actor_role: 'admin',
        event_type: 'admin_settings_updated',
        summary: `Admin updated platform settings — ${reason}`,
        metadata: { settings: validated },
      });

      const { error: adminAuditErr } = await admin.from('admin_audit_logs').insert({
        admin_user_id: adminUser.id,
        action: 'settings_update',
        target_type: 'platform_settings',
        target_id: 'global',
        reason,
        metadata: { settings: validated },
      });
      if (adminAuditErr) {
        // Phase 13 admin_audit_logs migration may still be pending; audit_logs already recorded the event.
      }

      return jsonResponse(req, { settings: validated, saved: true });
    }

    return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'FORBIDDEN' ? 403 : 500;
    return errorResponse(req, code === 'FORBIDDEN' ? 'Admin access required.' : 'Admin settings operation failed.', status, code);
  }
});
