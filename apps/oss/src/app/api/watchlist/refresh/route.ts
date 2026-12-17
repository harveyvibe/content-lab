import { NextResponse } from 'next/server';
import {
  hybridYouTube,
  listRecentPackagingChanges,
  listWatchlistChannels,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST() {
  try {
    const refreshed = await hybridYouTube.refreshWatchlist(1.5);
    const channels = await listWatchlistChannels();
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
