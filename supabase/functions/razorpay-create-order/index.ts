import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse } from '../_shared/http.ts';
import { requireActiveAuth } from '../_shared/auth.ts';

/**
 * Dormant Razorpay order creation endpoint.
 * AgentX is completely free for all authenticated users.
 * All payment initiation requests are rejected with BILLING_DISABLED.
 * Existing billing tables and helper code remain dormant for potential future use.
 */
Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    await requireActiveAuth(req);
    return errorResponse(
      req,
      'Billing and payments are disabled. All AgentX user features are free for authenticated users within fair-usage quotas.',
      403,
      'BILLING_DISABLED',
      { freeAccessActive: true, requiresSubscription: false },
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'ACCOUNT_SUSPENDED' ? 403 : 500;
    return errorResponse(req, code === 'ACCOUNT_SUSPENDED' ? 'Account is suspended.' : 'Unauthorized.', status, code);
  }
});
