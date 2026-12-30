import { hmacSha256Hex, timingSafeEqualString } from './security.ts';

export type OrderStatus =
  | 'created'
  | 'attempted'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refunded'
  | 'cancelled';

const STATUS_PRECEDENCE: Record<OrderStatus, number> = {
  created: 10,
  attempted: 20,
  failed: 30,
  authorized: 40,
  captured: 50,
  refunded: 60,
  cancelled: 70,
};

export function isTestModeKey(keyId: string | undefined): boolean {
  return Boolean(keyId && keyId.startsWith('rzp_test_'));
}

export function canTransitionOrderStatus(current: OrderStatus, next: OrderStatus): boolean {
  if (current === next) return false;
  if (current === 'refunded' || current === 'cancelled') return false;
  return STATUS_PRECEDENCE[next] > STATUS_PRECEDENCE[current];
}

export function mapWebhookEventToStatus(event: string): OrderStatus | null {
  switch (event) {
    case 'order.paid':
    case 'payment.captured':
      return 'captured';
    case 'payment.authorized':
      return 'authorized';
    case 'payment.failed':
      return 'failed';
    case 'refund.processed':
    case 'refund.created':
      return 'refunded';
    default:
      return null;
  }
}

export async function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string,
): Promise<boolean> {
  if (!signature || !webhookSecret) return false;
  const expected = await hmacSha256Hex(webhookSecret, rawBody);
  return timingSafeEqualString(signature.trim().toLowerCase(), expected.toLowerCase());
}

export async function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string,
): Promise<boolean> {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);
  return timingSafeEqualString(signature.trim().toLowerCase(), expected.toLowerCase());
}
