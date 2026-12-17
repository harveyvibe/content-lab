import { NextRequest, NextResponse } from 'next/server';
import {
  createPolarCustomerPortalSession,
  resolveSaasRequestContext,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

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
    rateLimitBucket: 'billing_portal',
    rateLimitMax: 20,
  });
  if (!auth.ok) return auth.response;

  try {
    const origin = resolveSafeOrigin(req);
    const portal = await createPolarCustomerPortalSession({
      externalCustomerId: auth.ctx.workspaceId,
      returnUrl: `${origin}/billing`,
    });

    return NextResponse.json({
      portalUrl: portal.portalUrl,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Could not open subscription portal. Complete a checkout first to manage your billing profile.',
      },
      { status: 500 },
    );
  }
}
