import { creditWorkspace, getWorkspace } from './billing.js';
import { verifyHmacSha256Signature } from './crypto.js';

export interface BillingWebhookResult {
  ok: boolean;
  status: number;
  duplicate?: boolean;
  workspaceId?: string;
  creditedMicros?: number;
  balanceMicros?: number;
  error?: string;
}

export async function processBillingWebhook(input: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  webhookSecret?: string;
}): Promise<BillingWebhookResult> {
  const secret =
    input.webhookSecret?.trim() ||
    process.env.CONTENT_LAB_WEBHOOK_SECRET?.trim() ||
    '';

  if (!secret) {
    return {
      ok: false,
      status: 500,
      error: 'CONTENT_LAB_WEBHOOK_SECRET is not configured.',
    };
  }

  if (
    !verifyHmacSha256Signature(input.rawBody, input.signatureHeader, secret)
  ) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid webhook signature.',
    };
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Invalid JSON webhook body.',
    };
  }

  const eventType = String(payload.type || payload.event || 'credit.topup');
  const data = (payload.data as Record<string, unknown> | undefined) ?? payload;
  const metadata =
    (data.metadata as Record<string, unknown> | undefined) ??
    (payload.metadata as Record<string, unknown> | undefined) ??
    {};

  const workspaceId = String(
    metadata.workspaceId || data.workspaceId || payload.workspaceId || 'default',
  );

  // Ignore non-credit lifecycle events cleanly
  if (
    eventType &&
    !['order.paid', 'checkout.succeeded', 'credit.topup'].includes(eventType)
  ) {
    const ws = await getWorkspace(workspaceId);
    return {
      ok: true,
      status: 200,
      duplicate: false,
      workspaceId,
      creditedMicros: 0,
      balanceMicros: ws.balanceMicros,
    };
  }

  let amountMicros = 0;
  if (typeof data.amountMicros === 'number') {
    amountMicros = Math.round(data.amountMicros);
  } else if (typeof payload.amountMicros === 'number') {
    amountMicros = Math.round(payload.amountMicros);
  } else if (typeof data.amount_cents === 'number') {
    amountMicros = Math.round(data.amount_cents * 10_000);
  } else if (typeof data.amount === 'number') {
    // Polar.sh reports order.amount in cents
    amountMicros = Math.round(data.amount * 10_000);
  } else if (typeof metadata.creditMicros === 'number') {
    amountMicros = Math.round(metadata.creditMicros);
  }

  if (amountMicros <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'Webhook payload missing positive credit amount.',
    };
  }

  const referenceId = String(
    payload.id || data.id || data.order_id || '',
  ).trim();
  const effectiveRef = referenceId ? `webhook:${referenceId}` : null;

  const credited = await creditWorkspace({
    workspaceId,
    amountMicros,
    entryType: 'topup',
    referenceId: effectiveRef,
    description: `Cloud credit top-up (${eventType})`,
  });

  return {
    ok: true,
    status: 200,
    duplicate: credited.duplicate,
    workspaceId: credited.workspace.id,
    creditedMicros: credited.creditedMicros,
    balanceMicros: credited.workspace.balanceMicros,
  };
}
