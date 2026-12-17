import { isCloudMode } from '../config/runtime.js';
import {
  creditWorkspace,
  getWorkspace,
  setWorkspaceProStatus,
} from './billing.js';
import {
  verifyHmacSha256Signature,
  verifyPolarStandardWebhook,
} from './crypto.js';

export interface BillingWebhookResult {
  ok: boolean;
  status: number;
  duplicate?: boolean;
  workspaceId?: string;
  creditedMicros?: number;
  balanceMicros?: number;
  error?: string;
}

const PACK_CREDIT_MICROS: Record<string, number> = {
  pack_5: 5_000_000,
  pack_20: 20_000_000,
  pack_50: 50_000_000,
};

export async function processBillingWebhook(input: {
  rawBody: string;
  signatureHeader?: string | null;
  webhookId?: string | null;
  webhookTimestamp?: string | null;
  customHmacHeader?: string | null;
  webhookSecret?: string;
  nowMs?: number;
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

  const hasStandardHeaders = Boolean(
    input.webhookId?.trim() ||
      input.webhookTimestamp?.trim() ||
      input.signatureHeader?.trim().startsWith('v1,'),
  );
  const useStandardWebhook =
    hasStandardHeaders || (isCloudMode() && !input.customHmacHeader?.trim());

  const valid = useStandardWebhook
    ? verifyPolarStandardWebhook({
        rawBody: input.rawBody,
        headers: {
          webhookId: input.webhookId,
          webhookTimestamp: input.webhookTimestamp,
          webhookSignature: input.signatureHeader,
        },
        secret,
        nowMs: input.nowMs,
      })
    : verifyHmacSha256Signature(
        input.rawBody,
        input.customHmacHeader || input.signatureHeader,
        secret,
      );

  if (!valid) {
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

  if (
    eventType === 'subscription.active' ||
    eventType === 'subscription.updated'
  ) {
    const subStatus = String(data.status ?? '').toLowerCase();
    if (subStatus === 'canceled' || subStatus === 'revoked') {
      const updated = await setWorkspaceProStatus(workspaceId, null);
      return {
        ok: true,
        status: 200,
        duplicate: false,
        workspaceId: updated.id,
        creditedMicros: 0,
        balanceMicros: updated.balanceMicros,
      };
    }

    const rawEnd =
      data.current_period_end ??
      data.currentPeriodEnd ??
      payload.current_period_end;
    const parsedEnd =
      typeof rawEnd === 'string' && !Number.isNaN(Date.parse(rawEnd))
        ? rawEnd
        : new Date(Date.now() + 30 * 86_400_000).toISOString();
    const updated = await setWorkspaceProStatus(workspaceId, parsedEnd);
    return {
      ok: true,
      status: 200,
      duplicate: false,
      workspaceId: updated.id,
      creditedMicros: 0,
      balanceMicros: updated.balanceMicros,
    };
  }

  if (
    eventType === 'subscription.canceled' ||
    eventType === 'subscription.revoked'
  ) {
    const updated = await setWorkspaceProStatus(workspaceId, null);
    return {
      ok: true,
      status: 200,
      duplicate: false,
      workspaceId: updated.id,
      creditedMicros: 0,
      balanceMicros: updated.balanceMicros,
    };
  }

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

  const packId = typeof metadata.packId === 'string' ? metadata.packId : '';
  if (packId === 'pro_monthly') {
    const ws = await getWorkspace(workspaceId);
    return {
      ok: true,
      status: 200,
      duplicate: false,
      workspaceId: ws.id,
      creditedMicros: 0,
      balanceMicros: ws.balanceMicros,
    };
  }

  let amountMicros = 0;
  if (packId && packId in PACK_CREDIT_MICROS) {
    amountMicros = PACK_CREDIT_MICROS[packId]!;
  } else if (typeof data.amountMicros === 'number') {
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
    payload.id || data.id || data.order_id || input.webhookId || '',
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
