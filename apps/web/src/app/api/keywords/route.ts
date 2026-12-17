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
  q: z.string().trim().min(1, 'Keyword query "q" is required'),
  hl: z.string().trim().min(2).max(10).optional(),
  gl: z.string().trim().min(2).max(4).optional(),
  expand: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  score: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'keywords',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid keyword query' },
        { status: 400 },
      );
    }

    if (!auth.ctx.cloudMode) {
      const result = await hybridYouTube.researchKeywords(parsed.data.q, {
        hl: parsed.data.hl,
        gl: parsed.data.gl,
        expandQuestions: parsed.data.expand,
        analyzeCompetition: parsed.data.score,
        workspaceId: auth.ctx.workspaceId,
      });
      return NextResponse.json(result);
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'youtube.research_keywords',
      input: {
        seed: parsed.data.q,
        hl: parsed.data.hl,
        gl: parsed.data.gl,
        expandQuestions: parsed.data.expand,
        analyzeCompetition: parsed.data.score,
      },
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
      handlerOverride: async () => {
        const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(
          auth.ctx.workspaceId,
        );
        const result = await hybridYouTube.researchKeywords(parsed.data.q, {
          hl: parsed.data.hl,
          gl: parsed.data.gl,
          expandQuestions: parsed.data.expand,
          analyzeCompetition: parsed.data.score,
          workspaceId: auth.ctx.workspaceId,
          youtubeApiKeyOverride,
        });
        return {
          data: result,
          isMiss: result.suggestions.length === 0 && !result.competition,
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
          err instanceof Error ? err.message : 'Failed to research keywords',
      },
      { status: 500 },
    );
  }
}
