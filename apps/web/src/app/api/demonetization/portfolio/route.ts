import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  executeGatewayTool,
  hybridYouTube,
  listPortfolioChannels,
  removePortfolioChannel,
  upsertPortfolioChannel,
} from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  resolveWebRequestContext,
  resolveWorkspaceYouTubeKey,
} from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('add'),
    channel: z.string().trim().min(1),
    name: z.string().trim().optional(),
  }),
  z.object({
    action: z.literal('audit_all'),
    channels: z.array(z.string().trim().min(1)).min(1).max(25).optional(),
    includeThumbnails: z.boolean().optional().default(true),
    includeTranscripts: z.boolean().optional().default(false),
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'demonetization_portfolio_read',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;

  try {
    const channels = await listPortfolioChannels(auth.ctx.workspaceId);
    return NextResponse.json({ channels });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load portfolio monitors',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'demonetization_portfolio_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid portfolio request' },
        { status: 400 },
      );
    }

    const wsId = auth.ctx.workspaceId;

    if (parsed.data.action === 'add') {
      const youtubeApiKeyOverride = auth.ctx.cloudMode
        ? await resolveWorkspaceYouTubeKey(wsId)
        : undefined;
      const summary = await hybridYouTube.resolveChannelSummary(
        parsed.data.channel,
        { workspaceId: wsId, youtubeApiKeyOverride },
      );
      const record = await upsertPortfolioChannel({
        workspaceId: wsId,
        name: parsed.data.name || 'Agency Portfolio',
        channelId: summary.id,
        channelHandle: summary.handle,
        channelTitle: summary.title,
        avatarUrl: summary.avatarUrl,
      });
      return NextResponse.json({
        record,
        channels: await listPortfolioChannels(wsId),
      });
    }

    let targets = parsed.data.channels;
    if (!targets || targets.length === 0) {
      const existing = await listPortfolioChannels(wsId);
      targets = existing.map((c) => c.channelId);
    }
    if (targets.length === 0) {
      return NextResponse.json(
        { error: 'Add at least one channel to the portfolio before auditing.' },
        { status: 400 },
      );
    }

    if (auth.ctx.cloudMode && targets.length > 3) {
      return NextResponse.json(
        { error: 'Cloud Mode supports up to 3 channels per batch request.' },
        { status: 400 },
      );
    }

    if (!auth.ctx.cloudMode) {
      const batch = await hybridYouTube.auditChannelPortfolio(targets, {
        workspaceId: wsId,
        includeThumbnails: parsed.data.includeThumbnails,
        includeTranscripts: parsed.data.includeTranscripts,
        persistToPortfolio: true,
      });

      return NextResponse.json({
        batch,
        channels: await listPortfolioChannels(wsId),
      });
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'ypp.audit_portfolio',
      input: {
        channels: targets,
        includeThumbnails: parsed.data.includeThumbnails,
        includeTranscripts: parsed.data.includeTranscripts,
        persistToPortfolio: true,
      },
      transport: 'web',
      workspaceId: wsId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
    });

    if (!gatewayRes.ok) {
      return buildGatewayFailureResponse(gatewayRes);
    }

    return NextResponse.json(
      {
        batch: gatewayRes.data,
        channels: await listPortfolioChannels(wsId),
      },
      { headers: buildGatewayMetaHeaders(gatewayRes.meta) },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Portfolio operation failed',
      },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'demonetization_portfolio_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const channelId = req.nextUrl.searchParams.get('channelId')?.trim();
    if (!channelId) {
      return NextResponse.json(
        { error: 'channelId query parameter is required' },
        { status: 400 },
      );
    }
    const wsId = auth.ctx.workspaceId;
    const removed = await removePortfolioChannel(channelId, wsId);
    return NextResponse.json({
      removed,
      channels: await listPortfolioChannels(wsId),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to remove channel from portfolio',
      },
      { status: 500 },
    );
  }
}
