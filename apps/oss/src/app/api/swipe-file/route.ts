import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  hybridYouTube,
  listSavedOutliers,
  parseVideoId,
  removeSavedOutlier,
  saveOutlier,
  updateSavedOutlier,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const saveSchema = z.object({
  videoId: z.string().min(1),
  channelId: z.string().optional(),
  outlierScore: z.number().optional(),
  notes: z.string().max(2000).optional(),
  tags: z.array(z.string().trim().min(1)).max(20).optional(),
});

const patchSchema = z.object({
  videoId: z.string().min(1),
  notes: z.string().max(2000).optional(),
  tags: z.array(z.string().trim().min(1)).max(20).optional(),
});

export async function GET() {
  try {
    const items = await listSavedOutliers();
    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to list swipe file',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = saveSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid swipe file payload',
        },
        { status: 400 },
      );
    }

    const cleanId = parseVideoId(parsed.data.videoId);
    if (!cleanId) {
      return NextResponse.json({ error: 'Invalid videoId' }, { status: 400 });
    }

    let channelId = parsed.data.channelId;
    let outlierScore = parsed.data.outlierScore;

    if (!channelId || outlierScore === undefined) {
      const detail = await hybridYouTube.getVideoDetail(cleanId, {
        includeTranscript: false,
      });
      channelId = detail.enriched.video.channelId;
      outlierScore = detail.enriched.outlier.outlierScore;
    }

    const saved = await saveOutlier({
      videoId: cleanId,
      channelId,
      outlierScore,
      notes: parsed.data.notes ?? '',
      tags: parsed.data.tags ?? [],
    });

    return NextResponse.json({ saved }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save outlier' },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload' },
        { status: 400 },
      );
    }

    const updated = await updateSavedOutlier({
      videoId: parsed.data.videoId,
      notes: parsed.data.notes,
      tags: parsed.data.tags,
    });
    if (!updated) {
      return NextResponse.json(
        { error: 'Saved outlier not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ saved: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update notes' },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const videoId = req.nextUrl.searchParams.get('videoId');
    if (!videoId) {
      return NextResponse.json(
        { error: 'videoId query param is required' },
        { status: 400 },
      );
    }
    const removed = await removeSavedOutlier(videoId);
    return NextResponse.json({ removed, videoId });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to remove outlier',
      },
      { status: 500 },
    );
  }
}
