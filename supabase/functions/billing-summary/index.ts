import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';

/**
 * Free-access billing status endpoint.
 * Makes Razorpay credentials completely optional and requires NO subscription
 * or billing record for any authenticated user to use AgentX.
 */
Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    await requireAuth(req);
    return jsonResponse(req, {
      billingEnabled: false,
      gatewayConfigured: false,
      mode: 'disabled_free_access',
      allFeaturesUnlocked: true,
      requiresSubscription: false,
      activePlan: {
        plan_code: 'free',
        status: 'active',
        current_period_start: null,
        current_period_end: null,
      },
      orders: [],
      plans: [
        {
          code: 'free',
          name: 'Free Access',
          description: 'All implemented AgentX user-facing features are free within fair-usage quotas.',
          currency: 'INR',
          price_paise: 0,
          billing_interval: 'none',
          enabled: true,
        },
      ],
      schemaPending: false,
      note: 'Payment and subscription features are disabled. No billing record is required.',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Unable to load billing summary.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
