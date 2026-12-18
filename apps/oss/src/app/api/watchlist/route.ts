import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addWatchlistChannel,
  hybridYouTube,
  listRecentPackagingChanges,
  listWatchlistChannels,
  removeWatchlistChannel,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const addSchema = z.object({
  channel: z.string().trim().min(1),
  nicheTag: z.string().trim().max(80).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const includeOutliers =
      req.nextUrl.searchParams.get('includeOutliers') === 'true';
    const channels = await listWatchlistChannels();
    const channelIds = channels.map((c) => c.channelId);
    const [changes, outliers] = await Promise.all([
      channelIds.length > 0
        ? listRecentPackagingChanges(channelIds)
        : Promise.resolve([]),
      includeOutliers
        ? hybridYouTube.getCachedWatchlistOutliers(1.5)
        : Promise.resolve([]),
    ]);

    return NextResponse.json({ channels, changes, outliers });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load watchlist' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = addSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid channel payload' },
        { status: 400 },
      );
    }

    const breakdown = await hybridYouTube.getChannelBreakdown(
      parsed.data.channel,
      { limit: 20 },
    );

    const added = await addWatchlistChannel({
      channelId: breakdown.channel.id,
      handle: breakdown.channel.handle,
      title: breakdown.channel.title,
      avatarUrl: breakdown.channel.avatarUrl,
      nicheTag: parsed.data.nicheTag || null,
    });

    return NextResponse.json({ added }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to add channel' },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const channelId = req.nextUrl.searchParams.get('channelId');
    if (!channelId) {
      return NextResponse.json(
        { error: 'channelId query param is required' },
        { status: 400 },
      );
    }
    const removed = await removeWatchlistChannel(channelId);
    return NextResponse.json({ removed, channelId });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to remove channel',
      },
      { status: 500 },
    );
  }
}
