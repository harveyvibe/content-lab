import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { executeGatewayTool, hybridYouTube } from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  resolveWebRequestContext,
} from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const bodySchema = z.object({
  videoId: z.string().trim().min(1),
  task: z.enum([
    'outlier_breakdown',
    'thumbnail_audit',
    'packaging_remix',
    'hook_pacing',
  ]),
  userNiche: z.string().trim().max(200).optional(),
  forceRefresh: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'ai_analyze',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid AI analysis body' },
        { status: 400 },
      );
    }

    if (!auth.ctx.cloudMode) {
      const analysis = await hybridYouTube.runVideoAiAnalysis({
        videoInput: parsed.data.videoId,
        task: parsed.data.task,
        userNiche: parsed.data.userNiche,
        forceRefresh: parsed.data.forceRefresh,
        workspaceId: auth.ctx.workspaceId,
      });

      return NextResponse.json({ analysis });
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'ai.analyze_outlier',
      input: {
        video: parsed.data.videoId,
        task: parsed.data.task,
        userNiche: parsed.data.userNiche,
        forceRefresh: parsed.data.forceRefresh,
      },
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
    });

    if (!gatewayRes.ok) {
      return buildGatewayFailureResponse(gatewayRes, {
        mapNotConfiguredTo400: true,
      });
    }

    return NextResponse.json(
      { analysis: gatewayRes.data },
      { headers: buildGatewayMetaHeaders(gatewayRes.meta) },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'AI analysis failed';
    const status = message.includes('not configured') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
