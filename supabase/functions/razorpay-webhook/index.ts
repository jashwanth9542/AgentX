import { errorResponse } from '../_shared/http.ts';

/**
 * Dormant Razorpay webhook endpoint.
 * Rejects incoming payment webhooks with BILLING_DISABLED so no orders or
 * subscriptions can ever be activated while AgentX operates in free-access mode.
 */
Deno.serve((req) => {
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  return errorResponse(
    req,
    'Billing and Razorpay webhooks are disabled. AgentX is free for all authenticated users.',
    403,
    'BILLING_DISABLED',
    { freeAccessActive: true },
  );
});
