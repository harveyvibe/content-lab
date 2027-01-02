import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createPolarCheckoutSession,
  createPolarCustomerPortalSession,
  ensureCloudDbReady,
  ensureUserWorkspace,
  getWorkspace,
  processBillingWebhook,
  resetCloudDbForTesting,
} from '../src/index.js';

let tempDir = '';

function signStandardWebhook(
  secret: string,
  id: string,
  tsSec: number,
  body: string,
): string {
  const keyBytes = secret.startsWith('polar_whs_')
    ? Buffer.from(secret.slice('polar_whs_'.length), 'utf8')
    : Buffer.from(secret, 'base64');
  const sig = crypto
    .createHmac('sha256', keyBytes)
    .update(`${id}.${tsSec}.${body}`)
    .digest('base64');
  return `v1,${sig}`;
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clab-polar-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'polar.db');
  process.env.CONTENT_LAB_VAULT_SECRET = '0123456789abcdef0123456789abcdef';
  resetCloudDbForTesting();
  await ensureCloudDbReady();
});

afterAll(async () => {
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
  resetCloudDbForTesting();
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('gateway/polar webhooks, checkout & customer portal', () => {
  it('verifies Standard Webhooks signatures, rejects stale replay (>5m) & tampering, and handles credit + pro events idempotently', async () => {
    const ws = await ensureUserWorkspace('u_polar', 'Polar User');
    const secret = Buffer.from('super-secret-polar-key-32-bytes!!').toString(
      'base64',
    );
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      type: 'order.paid',
      data: {
        id: 'ord_std_001',
        amount: 2000, // $20.00
        metadata: { workspaceId: ws.id, packId: 'pack_20' },
      },
    });

    const staleSig = signStandardWebhook(
      secret,
      'msg_stale',
      nowSec - 600,
      body,
    );
    const staleRes = await processBillingWebhook({
      rawBody: body,
      signatureHeader: staleSig,
      webhookId: 'msg_stale',
      webhookTimestamp: String(nowSec - 600),
      webhookSecret: secret,
    });
    expect(staleRes.ok).toBe(false);
    expect(staleRes.status).toBe(401);

    const validSig = signStandardWebhook(secret, 'msg_ok_1', nowSec, body);
    const tamperedRes = await processBillingWebhook({
      rawBody: body.replace('2000', '999999'),
      signatureHeader: validSig,
      webhookId: 'msg_ok_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(tamperedRes.ok).toBe(false);
    expect(tamperedRes.status).toBe(401);

    const ok1 = await processBillingWebhook({
      rawBody: body,
      signatureHeader: validSig,
      webhookId: 'msg_ok_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(ok1.ok).toBe(true);
    expect(ok1.creditedMicros).toBe(20_000_000);
    expect((await getWorkspace(ws.id)).balanceMicros).toBe(20_000_000);

    const ok2 = await processBillingWebhook({
      rawBody: body,
      signatureHeader: validSig,
      webhookId: 'msg_ok_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(ok2.duplicate).toBe(true);
    expect(ok2.creditedMicros).toBe(0);

    const subBody = JSON.stringify({
      type: 'subscription.active',
      data: {
        id: 'sub_001',
        current_period_end: new Date(
          Date.now() + 30 * 86_400_000,
        ).toISOString(),
        metadata: { workspaceId: ws.id },
      },
    });
    const subSig = signStandardWebhook(secret, 'msg_sub_1', nowSec, subBody);
    const subRes = await processBillingWebhook({
      rawBody: subBody,
      signatureHeader: subSig,
      webhookId: 'msg_sub_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(subRes.ok).toBe(true);
    expect((await getWorkspace(ws.id)).plan).toBe('pro');

    const cancelBody = JSON.stringify({
      type: 'subscription.canceled',
      data: {
        id: 'sub_001',
        metadata: { workspaceId: ws.id },
      },
    });
    const cancelSig = signStandardWebhook(
      secret,
      'msg_sub_cancel',
      nowSec,
      cancelBody,
    );
    const cancelRes = await processBillingWebhook({
      rawBody: cancelBody,
      signatureHeader: cancelSig,
      webhookId: 'msg_sub_cancel',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(cancelRes.ok).toBe(true);
    const wsAfterCancel = await getWorkspace(ws.id);
    expect(wsAfterCancel.plan).toBe('free_trial');
    expect(wsAfterCancel.proExpiresAt).toBeNull();
  });

  it('preserves Pro access until current_period_end on subscription.canceled/updated, and revokes immediately on subscription.revoked', async () => {
    const ws = await ensureUserWorkspace('u_polar_grace', 'Polar Grace User');
    const secret = Buffer.from('super-secret-polar-key-32-bytes!!').toString(
      'base64',
    );
    const nowSec = Math.floor(Date.now() / 1000);
    const futureEnd = new Date(Date.now() + 14 * 86_400_000).toISOString();

    // Activate Pro
    const activeBody = JSON.stringify({
      type: 'subscription.active',
      data: {
        id: 'sub_grace_001',
        current_period_end: futureEnd,
        metadata: { workspaceId: ws.id },
      },
    });
    const activeRes = await processBillingWebhook({
      rawBody: activeBody,
      signatureHeader: signStandardWebhook(secret, 'msg_g_act', nowSec, activeBody),
      webhookId: 'msg_g_act',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(activeRes.ok).toBe(true);
    expect((await getWorkspace(ws.id)).plan).toBe('pro');

    // subscription.canceled WITH future current_period_end keeps Pro until futureEnd
    const cancelWithEndBody = JSON.stringify({
      type: 'subscription.canceled',
      data: {
        id: 'sub_grace_001',
        status: 'canceled',
        current_period_end: futureEnd,
        metadata: { workspaceId: ws.id },
      },
    });
    const cancelWithEndRes = await processBillingWebhook({
      rawBody: cancelWithEndBody,
      signatureHeader: signStandardWebhook(
        secret,
        'msg_g_cancel',
        nowSec,
        cancelWithEndBody,
      ),
      webhookId: 'msg_g_cancel',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(cancelWithEndRes.ok).toBe(true);
    const wsAfterCancelGrace = await getWorkspace(ws.id);
    expect(wsAfterCancelGrace.plan).toBe('pro');
    expect(wsAfterCancelGrace.proExpiresAt).toBe(futureEnd);

    // subscription.updated with status=canceled and future current_period_end also keeps Pro
    const updatedCancelBody = JSON.stringify({
      type: 'subscription.updated',
      data: {
        id: 'sub_grace_001',
        status: 'canceled',
        current_period_end: futureEnd,
        metadata: { workspaceId: ws.id },
      },
    });
    const updatedCancelRes = await processBillingWebhook({
      rawBody: updatedCancelBody,
      signatureHeader: signStandardWebhook(
        secret,
        'msg_g_upd_cancel',
        nowSec,
        updatedCancelBody,
      ),
      webhookId: 'msg_g_upd_cancel',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(updatedCancelRes.ok).toBe(true);
    const wsAfterUpdatedCancel = await getWorkspace(ws.id);
    expect(wsAfterUpdatedCancel.plan).toBe('pro');
    expect(wsAfterUpdatedCancel.proExpiresAt).toBe(futureEnd);

    // subscription.revoked revokes Pro immediately even with a future current_period_end
    const revokeBody = JSON.stringify({
      type: 'subscription.revoked',
      data: {
        id: 'sub_grace_001',
        status: 'revoked',
        current_period_end: futureEnd,
        metadata: { workspaceId: ws.id },
      },
    });
    const revokeRes = await processBillingWebhook({
      rawBody: revokeBody,
      signatureHeader: signStandardWebhook(
        secret,
        'msg_g_revoke',
        nowSec,
        revokeBody,
      ),
      webhookId: 'msg_g_revoke',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(revokeRes.ok).toBe(true);
    const wsAfterRevoke = await getWorkspace(ws.id);
    expect(wsAfterRevoke.plan).toBe('free_trial');
    expect(wsAfterRevoke.proExpiresAt).toBeNull();

    // Out-of-order subscription.updated with status='canceled', ended_at in past, and future current_period_end must NOT restore Pro
    const endedUpdateBody = JSON.stringify({
      type: 'subscription.updated',
      data: {
        id: 'sub_grace_001',
        status: 'canceled',
        ended_at: new Date(Date.now() - 60_000).toISOString(),
        current_period_end: futureEnd,
        metadata: { workspaceId: ws.id },
      },
    });
    const endedUpdateRes = await processBillingWebhook({
      rawBody: endedUpdateBody,
      signatureHeader: signStandardWebhook(
        secret,
        'msg_g_ended_after_revoke',
        nowSec,
        endedUpdateBody,
      ),
      webhookId: 'msg_g_ended_after_revoke',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(endedUpdateRes.ok).toBe(true);
    const wsAfterEndedUpdate = await getWorkspace(ws.id);
    expect(wsAfterEndedUpdate.plan).toBe('free_trial');
    expect(wsAfterEndedUpdate.proExpiresAt).toBeNull();

    // Immediate cancellation (cancel_at_period_end: false) with future current_period_end must also revoke immediately
    await processBillingWebhook({
      rawBody: activeBody,
      signatureHeader: signStandardWebhook(secret, 'msg_g_reactivate', nowSec, activeBody),
      webhookId: 'msg_g_reactivate',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    const immediateCancelBody = JSON.stringify({
      type: 'subscription.updated',
      data: {
        id: 'sub_grace_001',
        status: 'canceled',
        cancel_at_period_end: false,
        current_period_end: futureEnd,
        metadata: { workspaceId: ws.id },
      },
    });
    const immediateCancelRes = await processBillingWebhook({
      rawBody: immediateCancelBody,
      signatureHeader: signStandardWebhook(
        secret,
        'msg_g_immediate_cancel',
        nowSec,
        immediateCancelBody,
      ),
      webhookId: 'msg_g_immediate_cancel',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(immediateCancelRes.ok).toBe(true);
    const wsAfterImmediateCancel = await getWorkspace(ws.id);
    expect(wsAfterImmediateCancel.plan).toBe('free_trial');
    expect(wsAfterImmediateCancel.proExpiresAt).toBeNull();
  });

  it('creates Polar.sh checkout session and self-serve customer portal session', async () => {
    process.env.POLAR_ACCESS_TOKEN = 'polar_oat_test';
    process.env.POLAR_PRODUCT_CREDIT_5 = 'prod_5_id';
    let capturedBody = '';
    const session = await createPolarCheckoutSession({
      packId: 'pack_5',
      workspaceId: 'ws_user_123',
      customerEmail: 'creator@example.com',
      successUrl: 'https://example.com/account?checkout=success',
      fetchFn: (async (_url, init) => {
        capturedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            id: 'chk_123',
            url: 'https://polar.sh/checkout/chk_123',
          }),
          { status: 201 },
        );
      }) as typeof fetch,
    });
    expect(session.checkoutUrl).toBe('https://polar.sh/checkout/chk_123');
    expect(JSON.parse(capturedBody).metadata.workspaceId).toBe('ws_user_123');

    let portalUrlRequested = '';
    const portal = await createPolarCustomerPortalSession({
      externalCustomerId: 'ws_user_123',
      returnUrl: 'https://example.com/account',
      fetchFn: (async (url, _init) => {
        portalUrlRequested = String(url);
        return new Response(
          JSON.stringify({
            customer_portal_url: 'https://polar.sh/portal/session_abc',
            token: 'polar_cst_123',
          }),
          { status: 201 },
        );
      }) as typeof fetch,
    });
    expect(portalUrlRequested).toContain('/v1/customer-sessions/');
    expect(portal.portalUrl).toBe('https://polar.sh/portal/session_abc');

    delete process.env.POLAR_ACCESS_TOKEN;
    delete process.env.POLAR_PRODUCT_CREDIT_5;
  });
});
