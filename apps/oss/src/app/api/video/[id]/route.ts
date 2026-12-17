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
    const includeTranscript =
      req.nextUrl.searchParams.get('includeTranscript') !== 'false';

    const detail = await hybridYouTube.getVideoDetail(id, {
      includeTranscript,
    });
    return NextResponse.json(detail);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load video details',
      },
      { status: 400 },
    );
  }
}
