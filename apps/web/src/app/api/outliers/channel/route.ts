import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { executeGatewayTool, hybridYouTube } from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  resolveWebRequestContext,
  resolveWorkspaceYouTubeKey,
} from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const querySchema = z.object({
  input: z.string().trim().min(1, 'Channel @handle, URL, or UC... ID is required'),
  limit: z.coerce.number().int().min(5).max(60).default(30),
  includeShorts: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'outliers_channel',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid channel input' },
        { status: 400 },
      );
    }

    if (!auth.ctx.cloudMode) {
      const result = await hybridYouTube.getChannelBreakdown(
        parsed.data.input,
        {
          limit: parsed.data.limit,
          includeShorts: parsed.data.includeShorts,
          forceRefresh: parsed.data.refresh,
          workspaceId: auth.ctx.workspaceId,
        },
      );
      return NextResponse.json(result);
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'youtube.analyze_channel_outliers',
      input: {
        channel: parsed.data.input,
        limit: Math.min(parsed.data.limit, 50),
        includeShorts: parsed.data.includeShorts,
      },
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
      handlerOverride: async () => {
        const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(
          auth.ctx.workspaceId,
        );
        const result = await hybridYouTube.getChannelBreakdown(
          parsed.data.input,
          {
            limit: parsed.data.limit,
            includeShorts: parsed.data.includeShorts,
            forceRefresh: parsed.data.refresh,
            workspaceId: auth.ctx.workspaceId,
            youtubeApiKeyOverride,
          },
        );
        return {
          data: result,
          isMiss: result.videos.length === 0,
          cacheHit: result.sourceUsed === 'cache',
        };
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
            : 'Failed to analyze YouTube channel',
      },
      { status: 500 },
    );
  }
}
