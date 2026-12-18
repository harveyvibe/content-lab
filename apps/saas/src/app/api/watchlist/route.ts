import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addWatchlistChannel,
  hybridYouTube,
  listRecentPackagingChanges,
  listWatchlistChannels,
  removeWatchlistChannel,
} from '@content-lab/core';
import {
  resolveSaasRequestContext,
  resolveWorkspaceYouTubeKey,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const addSchema = z.object({
  channel: z.string().trim().min(1),
  nicheTag: z.string().trim().max(80).optional(),
});

export async function GET(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'watchlist_read',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;

  try {
    const wsId = auth.ctx.workspaceId;
    const includeOutliers =
      req.nextUrl.searchParams.get('includeOutliers') === 'true';
    const channels = await listWatchlistChannels(wsId);
    const channelIds = channels.map((c) => c.channelId);
    const [changes, outliers] = await Promise.all([
      channelIds.length > 0
        ? listRecentPackagingChanges(channelIds)
        : Promise.resolve([]),
      includeOutliers
        ? hybridYouTube.getCachedWatchlistOutliers(1.5, { workspaceId: wsId })
        : Promise.resolve([]),
    ]);

    return NextResponse.json({ channels, changes, outliers });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load watchlist.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'watchlist_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const parsed = addSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid channel payload.' },
        { status: 400 },
      );
    }

    const wsId = auth.ctx.workspaceId;
    const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(wsId);

    const breakdown = await hybridYouTube.getChannelBreakdown(
      parsed.data.channel,
      {
        limit: 20,
        workspaceId: wsId,
        youtubeApiKeyOverride,
      },
    );

    const added = await addWatchlistChannel({
      workspaceId: wsId,
      channelId: breakdown.channel.id,
      handle: breakdown.channel.handle,
      title: breakdown.channel.title,
      avatarUrl: breakdown.channel.avatarUrl,
      nicheTag: parsed.data.nicheTag || null,
    });

    return NextResponse.json({ added }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to add channel.' },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'watchlist_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const channelId = req.nextUrl.searchParams.get('channelId');
    if (!channelId) {
      return NextResponse.json(
        { error: 'channelId query param is required.' },
        { status: 400 },
      );
    }
    const removed = await removeWatchlistChannel(
      channelId,
      auth.ctx.workspaceId,
    );
    return NextResponse.json({ removed, channelId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to remove channel.' },
      { status: 500 },
    );
  }
}
