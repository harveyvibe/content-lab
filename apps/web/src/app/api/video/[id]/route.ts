import { NextRequest, NextResponse } from 'next/server';
import { executeGatewayTool, hybridYouTube } from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  resolveWebRequestContext,
  resolveWorkspaceYouTubeKey,
} from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'video_detail',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const includeTranscript =
      req.nextUrl.searchParams.get('includeTranscript') !== 'false';

    if (!auth.ctx.cloudMode) {
      const detail = await hybridYouTube.getVideoDetail(id, {
        includeTranscript,
        workspaceId: auth.ctx.workspaceId,
      });
      return NextResponse.json(detail);
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'youtube.get_video_breakdown',
      input: {
        video: id,
        includeTranscript,
      },
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
      handlerOverride: async () => {
        const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(
          auth.ctx.workspaceId,
        );
        const detail = await hybridYouTube.getVideoDetail(id, {
          includeTranscript,
          workspaceId: auth.ctx.workspaceId,
          youtubeApiKeyOverride,
        });
        return { data: detail };
      },
    });

    if (!gatewayRes.ok) {
      return buildGatewayFailureResponse(gatewayRes);
    }

    return NextResponse.json(gatewayRes.data, {
      headers: buildGatewayMetaHeaders(gatewayRes.meta),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load video details',
      },
      { status: 400 },
    );
  }
}
