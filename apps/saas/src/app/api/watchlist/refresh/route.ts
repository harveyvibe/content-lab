import { NextRequest, NextResponse } from 'next/server';
import {
  listRecentPackagingChanges,
  listWatchlistChannels,
} from '@content-lab/core';
import {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  executeGatewayTool,
  resolveSaasRequestContext,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'watchlist_refresh',
    rateLimitMax: 20,
  });
  if (!auth.ok) return auth.response;

  try {
    const wsId = auth.ctx.workspaceId;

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
          err instanceof Error ? err.message : 'Failed to refresh watchlist.',
      },
      { status: 500 },
    );
  }
}
