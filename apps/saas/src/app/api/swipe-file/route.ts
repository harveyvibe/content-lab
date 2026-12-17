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
import {
  resolveSaasRequestContext,
  resolveWorkspaceYouTubeKey,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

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

export async function GET(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'swipe_file_read',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;

  try {
    const items = await listSavedOutliers(auth.ctx.workspaceId);
    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list saved videos.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'swipe_file_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const parsed = saveSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid save payload.' },
        { status: 400 },
      );
    }

    const cleanId = parseVideoId(parsed.data.videoId);
    if (!cleanId) {
      return NextResponse.json({ error: 'Invalid video ID.' }, { status: 400 });
    }

    const wsId = auth.ctx.workspaceId;
    let channelId = parsed.data.channelId;
    let outlierScore = parsed.data.outlierScore;

    if (!channelId || outlierScore === undefined) {
      const youtubeApiKeyOverride = await resolveWorkspaceYouTubeKey(wsId);
      const detail = await hybridYouTube.getVideoDetail(cleanId, {
        includeTranscript: false,
        workspaceId: wsId,
        youtubeApiKeyOverride,
      });
      channelId = detail.enriched.video.channelId;
      outlierScore = detail.enriched.outlier.outlierScore;
    }

    const saved = await saveOutlier({
      workspaceId: wsId,
      videoId: cleanId,
      channelId,
      outlierScore,
      notes: parsed.data.notes ?? '',
      tags: parsed.data.tags ?? [],
    });

    return NextResponse.json({ saved }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save video.' },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'swipe_file_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload.' },
        { status: 400 },
      );
    }

    const updated = await updateSavedOutlier({
      workspaceId: auth.ctx.workspaceId,
      videoId: parsed.data.videoId,
      notes: parsed.data.notes,
      tags: parsed.data.tags,
    });
    if (!updated) {
      return NextResponse.json(
        { error: 'Saved video not found.' },
        { status: 404 },
      );
    }

    return NextResponse.json({ saved: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update notes.' },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'swipe_file_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const videoId = req.nextUrl.searchParams.get('videoId');
    if (!videoId) {
      return NextResponse.json(
        { error: 'videoId query param is required.' },
        { status: 400 },
      );
    }
    const removed = await removeSavedOutlier(videoId, auth.ctx.workspaceId);
    return NextResponse.json({ removed, videoId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to remove video.' },
      { status: 500 },
    );
  }
}
