import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hybridYouTube } from '@content-lab/core';

export const dynamic = 'force-dynamic';

const quizSchema = z
  .object({
    voiceSource: z.enum(['human', 'custom_edited_ai', 'stock_ai']).optional(),
    humanPresence: z
      .enum(['on_camera_or_cameo', 'brand_character', 'none'])
      .optional(),
    scriptProcess: z
      .enum([
        'human_or_deep_edit',
        'ai_with_community_opinions',
        'one_shot_ai',
      ])
      .optional(),
    visualVariety: z
      .enum([
        'mixed_original_styles',
        'semi_varied_stock',
        'single_template_ai',
      ])
      .optional(),
    footageOriginality: z
      .enum(['original', 'transformative_licensed', 'reused_clips'])
      .optional(),
  })
  .optional();

const getQuerySchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Channel @handle, URL, or UC... ID is required'),
  includeThumbnails: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  includeTranscripts: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const postBodySchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Channel @handle, URL, or UC... ID is required'),
  quiz: quizSchema,
  includeThumbnails: z.boolean().optional().default(true),
  includeTranscripts: z.boolean().optional().default(true),
  includeAiReview: z.boolean().optional().default(false),
  forceRefresh: z.boolean().optional().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = getQuerySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid channel input' },
        { status: 400 },
      );
    }

    const audit = await hybridYouTube.auditChannelDemonetization(
      parsed.data.input,
      {
        includeThumbnails: parsed.data.includeThumbnails,
        includeTranscripts: parsed.data.includeTranscripts,
        forceRefresh: parsed.data.refresh,
      },
    );

    return NextResponse.json(audit);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to run demonetization risk audit',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = postBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid audit payload' },
        { status: 400 },
      );
    }

    const audit = await hybridYouTube.auditChannelDemonetization(
      parsed.data.input,
      {
        quiz: parsed.data.quiz,
        includeThumbnails: parsed.data.includeThumbnails,
        includeTranscripts: parsed.data.includeTranscripts,
        includeAiReview: parsed.data.includeAiReview,
        forceRefresh: parsed.data.forceRefresh,
      },
    );

    return NextResponse.json(audit);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to run demonetization risk audit';
    const status = message.includes('not configured') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
