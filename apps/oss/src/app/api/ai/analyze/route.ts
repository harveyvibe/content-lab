import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hybridYouTube } from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const bodySchema = z.object({
  videoId: z.string().trim().min(1),
  task: z.enum([
    'outlier_breakdown',
    'thumbnail_audit',
    'packaging_remix',
    'hook_pacing',
  ]),
  userNiche: z.string().trim().max(200).optional(),
  forceRefresh: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Invalid AI analysis body',
        },
        { status: 400 },
      );
    }

    const analysis = await hybridYouTube.runVideoAiAnalysis({
      videoInput: parsed.data.videoId,
      task: parsed.data.task,
      userNiche: parsed.data.userNiche,
      forceRefresh: parsed.data.forceRefresh,
      allowLocalOllama: true,
      strictSsrf: false,
    });

    return NextResponse.json({ analysis });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI analysis failed';
    const status = message.includes('not configured') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
