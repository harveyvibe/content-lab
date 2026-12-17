import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  executeGatewayTool,
  hybridYouTube,
  saveAuditRun,
} from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  resolveWebRequestContext,
  resolveWorkspaceYouTubeKey,
} from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const getQuerySchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Channel @handle, URL, or UC... ID is required'),
  includeThumbnails: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  includeTranscripts: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const postBodySchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Channel @handle, URL, or UC... ID is required'),
  includeThumbnails: z.boolean().optional().default(true),
  includeTranscripts: z.boolean().optional().default(true),
  includeAiReview: z.boolean().optional().default(false),
  forceRefresh: z.boolean().optional().default(false),
});

async function executeDemonetizationAudit(params: {
  workspaceId: string;
  cloudMode: boolean;
  authToken: string | null;
  channelInput: string;
  includeThumbnails: boolean;
  includeTranscripts: boolean;
  includeAiReview: boolean;
  forceRefresh: boolean;
}): Promise<NextResponse> {
  if (!params.cloudMode) {
    const audit = await hybridYouTube.auditChannelDemonetization(
      params.channelInput,
      {
        includeThumbnails: params.includeThumbnails,
        includeTranscripts: params.includeTranscripts,
        includeAiReview: params.includeAiReview,
        forceRefresh: params.forceRefresh,
        workspaceId: params.workspaceId,
      },
    );
    const run = await saveAuditRun(audit, params.workspaceId);
    return NextResponse.json({ ...audit, auditRunId: run.id });
  }

  const gatewayRes = await executeGatewayTool({
    toolId: 'ypp.audit_channel',
    input: {
      channel: params.channelInput,
      includeThumbnails: params.includeThumbnails,
      includeTranscripts: params.includeTranscripts,
      includeAiReview: params.includeAiReview,
    },
    transport: 'web',
    workspaceId: params.workspaceId,
    authToken: params.authToken,
    enforceBilling: true,
    handlerOverride: async () => {
      const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(
        params.workspaceId,
      );
      const audit = await hybridYouTube.auditChannelDemonetization(
        params.channelInput,
        {
          includeThumbnails: params.includeThumbnails,
          includeTranscripts: params.includeTranscripts,
          includeAiReview: params.includeAiReview,
          forceRefresh: params.forceRefresh,
          workspaceId: params.workspaceId,
          youtubeApiKeyOverride,
        },
      );
      const run = await saveAuditRun(audit, params.workspaceId);
      return { data: { ...audit, auditRunId: run.id } };
    },
  });

  if (!gatewayRes.ok) {
    return buildGatewayFailureResponse(gatewayRes, {
      mapNotConfiguredTo400: true,
    });
  }

  return NextResponse.json(gatewayRes.data, {
    headers: buildGatewayMetaHeaders(gatewayRes.meta),
  });
}

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'demonetization_audit',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = getQuerySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid channel input' },
        { status: 400 },
      );
    }

    return await executeDemonetizationAudit({
      workspaceId: auth.ctx.workspaceId,
      cloudMode: auth.ctx.cloudMode,
      authToken: auth.ctx.authToken,
      channelInput: parsed.data.input,
      includeThumbnails: parsed.data.includeThumbnails,
      includeTranscripts: parsed.data.includeTranscripts,
      includeAiReview: false,
      forceRefresh: parsed.data.refresh,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to run demonetization risk audit',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'demonetization_audit',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = postBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid audit payload' },
        { status: 400 },
      );
    }

    return await executeDemonetizationAudit({
      workspaceId: auth.ctx.workspaceId,
      cloudMode: auth.ctx.cloudMode,
      authToken: auth.ctx.authToken,
      channelInput: parsed.data.input,
      includeThumbnails: parsed.data.includeThumbnails,
      includeTranscripts: parsed.data.includeTranscripts,
      includeAiReview: parsed.data.includeAiReview,
      forceRefresh: parsed.data.forceRefresh,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to run demonetization risk audit';
    const status = message.includes('not configured') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
