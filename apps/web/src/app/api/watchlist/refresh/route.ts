import { NextRequest, NextResponse } from 'next/server';
import {
  executeGatewayTool,
  hybridYouTube,
  listRecentPackagingChanges,
  listWatchlistChannels,
} from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  resolveWebRequestContext,
} from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'watchlist_refresh',
    rateLimitMax: 20,
  });
  if (!auth.ok) return auth.response;

  try {
    const wsId = auth.ctx.workspaceId;

    if (!auth.ctx.cloudMode) {
      const refreshed = await hybridYouTube.refreshWatchlist(1.5, {
        workspaceId: wsId,
      });
      const channels = await listWatchlistChannels(wsId);
      const channelIds = channels.map((c) => c.channelId);
      const changes =
        channelIds.length > 0
          ? await listRecentPackagingChanges(channelIds)
          : [];
      return NextResponse.json({
        ...refreshed,
        channels,
        changes,
      });
    }

    const gatewayRes = await executeGatewayTool({
      toolId: 'workspace.manage_watchlist',
      input: { action: 'refresh' },
      transport: 'web',
      workspaceId: wsId,
      authToken: auth.ctx.authToken,
      enforceBilling: true,
    });

    if (!gatewayRes.ok) {
      return buildGatewayFailureResponse(gatewayRes);
    }

    const channels = await listWatchlistChannels(wsId);
    const channelIds = channels.map((c) => c.channelId);
    const changes =
      channelIds.length > 0
        ? await listRecentPackagingChanges(channelIds)
        : [];
    const refreshed =
      gatewayRes.data && typeof gatewayRes.data === 'object'
        ? (gatewayRes.data as Record<string, unknown>)
        : {};

    return NextResponse.json(
      {
        ...refreshed,
        channels,
        changes,
      },
      { headers: buildGatewayMetaHeaders(gatewayRes.meta) },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to refresh watchlist',
      },
      { status: 500 },
    );
  }
}
