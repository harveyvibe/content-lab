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
    rateLimitBucket: 'video_intel',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const type = req.nextUrl.searchParams.get('type') || 'heatmap';
    const forceRefresh = req.nextUrl.searchParams.get('refresh') === 'true';

    if (type !== 'heatmap' && type !== 'comments' && type !== 'sponsors') {
      return NextResponse.json(
        { error: 'Invalid intel type. Use heatmap, comments, or sponsors.' },
        { status: 400 },
      );
    }

    const rawLimit = Number(req.nextUrl.searchParams.get('limit') || '60');
    const commentsLimit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.round(rawLimit), 10), 120)
      : 60;

    if (!auth.ctx.cloudMode) {
      if (type === 'heatmap') {
        return NextResponse.json(
          await hybridYouTube.getVideoHeatmap(id, {
            forceRefresh,
            workspaceId: auth.ctx.workspaceId,
          }),
        );
      }
      if (type === 'comments') {
        return NextResponse.json(
          await hybridYouTube.mineVideoComments(id, {
            limit: commentsLimit,
            forceRefresh,
            workspaceId: auth.ctx.workspaceId,
          }),
        );
      }
      return NextResponse.json(
        await hybridYouTube.getVideoSponsorIntel(id, {
          forceRefresh,
          workspaceId: auth.ctx.workspaceId,
        }),
      );
    }

    const toolId =
      type === 'heatmap'
        ? 'youtube.retention_heatmap'
        : type === 'comments'
          ? 'youtube.mine_comments'
          : 'youtube.sponsor_intel';

    const toolInput =
      type === 'comments'
        ? { video: id, limit: commentsLimit, sortBy: 'TOP_COMMENTS' as const }
        : { video: id, forceRefresh };

    const gatewayRes = await executeGatewayTool({
      toolId,
      input: toolInput,
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
      handlerOverride: async () => {
        const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(
          auth.ctx.workspaceId,
        );
        if (type === 'heatmap') {
          const heatmap = await hybridYouTube.getVideoHeatmap(id, {
            forceRefresh,
            workspaceId: auth.ctx.workspaceId,
            youtubeApiKeyOverride,
          });
          return { data: heatmap, isMiss: !heatmap.available };
        }
        if (type === 'comments') {
          const mined = await hybridYouTube.mineVideoComments(id, {
            limit: commentsLimit,
            forceRefresh,
            workspaceId: auth.ctx.workspaceId,
            youtubeApiKeyOverride,
          });
          return { data: mined, isMiss: !mined.available };
        }
        const sponsorIntel = await hybridYouTube.getVideoSponsorIntel(id, {
          forceRefresh,
          workspaceId: auth.ctx.workspaceId,
          youtubeApiKeyOverride,
        });
        return { data: sponsorIntel };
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
            : 'Failed to load deep video intelligence',
      },
      { status: 500 },
    );
  }
}
