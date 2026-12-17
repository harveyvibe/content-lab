import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createPolarCheckoutSession,
  resolveSaasRequestContext,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const checkoutSchema = z.object({
  packId: z.enum(['pack_5', 'pack_20', 'pack_50', 'pro_monthly']),
});

function resolveSafeOrigin(req: NextRequest): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.BETTER_AUTH_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall back to request origin if configured URL is malformed
    }
  }
  return req.nextUrl.origin;
}

export async function POST(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'billing_checkout',
    rateLimitMax: 20,
  });
  if (!auth.ok) return auth.response;

  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Request body must be valid JSON.' },
        { status: 400 },
      );
    }

    const parsed = checkoutSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Invalid checkout packId. Expected pack_5, pack_20, pack_50, or pro_monthly.',
        },
        { status: 400 },
      );
    }

    const origin = resolveSafeOrigin(req);
    const session = await createPolarCheckoutSession({
      packId: parsed.data.packId,
      workspaceId: auth.ctx.workspaceId,
      customerEmail: auth.ctx.userEmail,
      externalCustomerId: auth.ctx.workspaceId,
      successUrl: `${origin}/billing?checkout=success`,
    });

    return NextResponse.json({
      checkoutUrl: session.checkoutUrl,
      checkoutId: session.checkoutId,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to create checkout session.',
      },
      { status: 500 },
    );
  }
}
