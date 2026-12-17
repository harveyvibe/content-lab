import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hybridYouTube } from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const querySchema = z.object({
  q: z.string().trim().min(1, 'Keyword query "q" is required'),
  hl: z.string().trim().min(2).max(10).optional(),
  gl: z.string().trim().min(2).max(4).optional(),
  expand: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  score: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

export async function GET(req: NextRequest) {
  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid keyword query' },
        { status: 400 },
      );
    }

    const result = await hybridYouTube.researchKeywords(parsed.data.q, {
      hl: parsed.data.hl,
      gl: parsed.data.gl,
      expandQuestions: parsed.data.expand,
      analyzeCompetition: parsed.data.score,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to research keywords',
      },
      { status: 500 },
    );
  }
}
