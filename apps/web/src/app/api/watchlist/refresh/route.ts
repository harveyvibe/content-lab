import { NextResponse } from 'next/server';
import {
  hybridYouTube,
  listRecentPackagingChanges,
  listWatchlistChannels,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const refreshed = await hybridYouTube.refreshWatchlist(1.5);
    const channels = await listWatchlistChannels();
    const changes = await listRecentPackagingChanges(
      channels.map((c) => c.channelId),
    );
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
