import { NextRequest, NextResponse } from 'next/server';
import { hybridYouTube } from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const type = req.nextUrl.searchParams.get('type') || 'heatmap';
    const forceRefresh = req.nextUrl.searchParams.get('refresh') === 'true';

    if (type !== 'heatmap' && type !== 'comments' && type !== 'sponsors') {
      return NextResponse.json(
        { error: 'Invalid intel type. Use heatmap, comments, or sponsors.' },
        { status: 400 },
      );
    }

    const rawLimit = Number(req.nextUrl.searchParams.get('limit') || '60');
    const commentsLimit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.round(rawLimit), 10), 120)
      : 60;

    if (type === 'heatmap') {
      return NextResponse.json(
        await hybridYouTube.getVideoHeatmap(id, { forceRefresh }),
      );
    }
    if (type === 'comments') {
      return NextResponse.json(
        await hybridYouTube.mineVideoComments(id, {
          limit: commentsLimit,
          forceRefresh,
        }),
      );
    }
    return NextResponse.json(
      await hybridYouTube.getVideoSponsorIntel(id, { forceRefresh }),
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load deep video intelligence',
      },
      { status: 500 },
    );
  }
}
