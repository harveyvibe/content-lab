import { NextRequest, NextResponse } from 'next/server';
import { hybridYouTube } from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const type = req.nextUrl.searchParams.get('type') || 'heatmap';
    const forceRefresh = req.nextUrl.searchParams.get('refresh') === 'true';

    if (type === 'heatmap') {
      return NextResponse.json(
        await hybridYouTube.getVideoHeatmap(id, { forceRefresh }),
      );
    }
    if (type === 'comments') {
      const limit = Number(req.nextUrl.searchParams.get('limit') || '60');
      return NextResponse.json(
        await hybridYouTube.mineVideoComments(id, { limit, forceRefresh }),
      );
    }
    if (type === 'sponsors') {
      return NextResponse.json(
        await hybridYouTube.getVideoSponsorIntel(id, { forceRefresh }),
      );
    }

    return NextResponse.json(
      { error: 'Invalid intel type. Use heatmap, comments, or sponsors.' },
      { status: 400 },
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
