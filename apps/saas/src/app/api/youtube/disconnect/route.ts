import { NextRequest, NextResponse } from 'next/server';
import {
  disconnectYouTubeConnection,
  resolveSaasRequestContext,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export async function DELETE(req: NextRequest) {
  await ensureSaasReady();

  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'youtube_oauth_disconnect',
    rateLimitMax: 20,
  });
  if (!auth.ok) return auth.response;
  if (auth.ctx.authToken) return new Response(null, { status: 403 });

  try {
    const disconnected = await disconnectYouTubeConnection(
      auth.ctx.workspaceId,
    );
    return NextResponse.json({ ok: true, disconnected });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to disconnect YouTube channel.',
      },
      { status: 500 },
    );
  }
}
