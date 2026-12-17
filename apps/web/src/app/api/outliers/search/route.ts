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
  q: z.string().trim().min(1, 'Search query "q" is required'),
  format: z.enum(['all', 'long', 'short']).default('all'),
  minScore: z.coerce.number().min(0).max(1000).default(0),
  uploadDate: z
    .enum(['any', 'today', 'week', 'month', 'year'])
    .default('any'),
  sort: z.enum(['outlier', 'vph', 'views', 'recent']).default('outlier'),
  hl: z.string().trim().min(2).max(10).optional(),
  gl: z.string().trim().min(2).max(4).optional(),
  limit: z.coerce.number().int().min(4).max(35).default(20),
});

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'outliers_search',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid search params' },
        { status: 400 },
      );
    }

    if (!auth.ctx.cloudMode) {
      const result = await hybridYouTube.searchNicheOutliers(
        {
          query: parsed.data.q,
          format: parsed.data.format,
          minOutlierScore: parsed.data.minScore,
          uploadDate: parsed.data.uploadDate,
          sortBy: parsed.data.sort,
          hl: parsed.data.hl,
          gl: parsed.data.gl,
          limit: parsed.data.limit,
        },
        { workspaceId: auth.ctx.workspaceId },
      );
      return NextResponse.json(result);
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'youtube.search_niche_outliers',
      input: {
        query: parsed.data.q,
        format: parsed.data.format,
        minOutlierScore: parsed.data.minScore,
        uploadDate: parsed.data.uploadDate,
        sortBy: parsed.data.sort,
        hl: parsed.data.hl,
        gl: parsed.data.gl,
        limit: Math.min(parsed.data.limit, 30),
      },
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
      handlerOverride: async () => {
        const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(
          auth.ctx.workspaceId,
        );
        const result = await hybridYouTube.searchNicheOutliers(
          {
            query: parsed.data.q,
            format: parsed.data.format,
            minOutlierScore: parsed.data.minScore,
            uploadDate: parsed.data.uploadDate,
            sortBy: parsed.data.sort,
            hl: parsed.data.hl,
            gl: parsed.data.gl,
            limit: parsed.data.limit,
          },
          {
            workspaceId: auth.ctx.workspaceId,
            youtubeApiKeyOverride,
          },
        );
        return {
          data: result,
          isMiss: result.videos.length === 0,
          cacheHit: result.telemetry.sourceUsed === 'cache',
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
            : 'Failed to search niche outliers',
      },
      { status: 500 },
    );
  }
}
