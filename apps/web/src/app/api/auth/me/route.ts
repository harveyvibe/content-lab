import { NextRequest, NextResponse } from 'next/server';
import { ensureDefaultWorkspace, isCloudMode } from '@content-lab/core';
import {
  getServerSessionFromHeaders,
  isGoogleAuthEnabled,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const cloudMode = isCloudMode();
  try {
    if (!cloudMode) {
      const workspace = await ensureDefaultWorkspace();
      return NextResponse.json({
        cloudMode: false,
        authenticated: true,
        user: null,
        workspace: {
          ...workspace,
          freeAuditsRemaining: 0,
          freeTrialsRemaining: 0,
        },
        googleEnabled: false,
      });
    }

    const googleEnabled = isGoogleAuthEnabled();
    const session = await getServerSessionFromHeaders(req.headers);
    if (!session) {
      return NextResponse.json({
        cloudMode: true,
        authenticated: false,
        user: null,
        workspace: null,
        googleEnabled,
      });
    }

    const ws = session.workspace;
    return NextResponse.json({
      cloudMode: true,
      authenticated: true,
      user: session.user,
      workspace: {
        ...ws,
        freeAuditsRemaining: Math.max(0, ws.freeAuditsLimit - ws.freeAuditsUsed),
        freeTrialsRemaining: Math.max(0, ws.freeTrialsLimit - ws.freeTrialsUsed),
      },
      googleEnabled,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: cloudMode
          ? 'Failed to load authentication state'
          : err instanceof Error
            ? err.message
            : 'Failed to load authentication state',
      },
      { status: 500 },
    );
  }
}
