import { NextRequest, NextResponse } from 'next/server';
import {
  getServerSessionFromHeaders,
  isGoogleAuthEnabled,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await ensureSaasReady();
    const googleEnabled = isGoogleAuthEnabled();
    const session = await getServerSessionFromHeaders(req.headers);

    if (!session) {
      return NextResponse.json({
        authenticated: false,
        user: null,
        workspace: null,
        googleEnabled,
      });
    }

    const ws = session.workspace;
    return NextResponse.json({
      authenticated: true,
      user: session.user,
      workspace: {
        ...ws,
        freeAuditsRemaining: Math.max(0, ws.freeAuditsLimit - ws.freeAuditsUsed),
        freeTrialsRemaining: Math.max(0, ws.freeTrialsLimit - ws.freeTrialsUsed),
      },
      googleEnabled,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to load authentication state.' },
      { status: 500 },
    );
  }
}
