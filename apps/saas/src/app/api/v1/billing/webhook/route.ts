import { NextRequest, NextResponse } from 'next/server';
import { processBillingWebhook } from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  await ensureSaasReady();
  const rawBody = await req.text();
  const webhookId = req.headers.get('webhook-id');
  const webhookTimestamp = req.headers.get('webhook-timestamp');
  const webhookSignature = req.headers.get('webhook-signature');
  const legacySignature =
    req.headers.get('x-contentlab-webhook-signature') ||
    req.headers.get('x-signature');

  const result = await processBillingWebhook({
    rawBody,
    signatureHeader: webhookSignature || legacySignature,
    webhookId,
    webhookTimestamp,
    customHmacHeader: legacySignature,
  });

  return NextResponse.json(result, { status: result.status });
}
