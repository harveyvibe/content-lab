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

const prePublishSchema = z.object({
  channel: z.string().trim().min(1, 'Channel handle, URL, or ID is required'),
  title: z.string().trim().min(1, 'Draft title is required'),
  script: z.string().optional(),
  durationSeconds: z.number().int().min(1).max(43_200).optional(),
  thumbnailUrl: z.string().url().optional().or(z.literal('')),
  thumbnailBase64: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'demonetization_pre_publish',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = prePublishSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid pre-publish payload' },
        { status: 400 },
      );
    }

    const payload = {
      channel: parsed.data.channel,
      title: parsed.data.title,
      script: parsed.data.script,
      durationSeconds: parsed.data.durationSeconds,
      thumbnailUrl: parsed.data.thumbnailUrl || undefined,
      thumbnailBase64: parsed.data.thumbnailBase64,
    };

    if (!auth.ctx.cloudMode) {
      const result = await hybridYouTube.runPrePublishCheck(payload, {
        workspaceId: auth.ctx.workspaceId,
      });
      return NextResponse.json(result);
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'ypp.pre_publish_check',
      input: payload,
      transport: 'web',
      workspaceId: auth.ctx.workspaceId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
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
            : 'Pre-publish YPP flight check failed',
      },
      { status: 500 },
    );
  }
}
