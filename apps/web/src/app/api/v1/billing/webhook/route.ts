import { NextRequest, NextResponse } from 'next/server';
import { processBillingWebhook } from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig =
    req.headers.get('webhook-signature') ||
    req.headers.get('x-contentlab-webhook-signature') ||
    req.headers.get('x-signature');

  const result = await processBillingWebhook({
    rawBody,
    signatureHeader: sig,
  });

  return NextResponse.json(result, { status: result.status });
}
