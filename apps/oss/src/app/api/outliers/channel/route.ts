import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hybridYouTube } from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const querySchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Channel @handle, URL, or UC... ID is required'),
  limit: z.coerce.number().int().min(5).max(60).default(30),
  includeShorts: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export async function GET(req: NextRequest) {
  try {
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid channel input' },
        { status: 400 },
      );
    }

    const result = await hybridYouTube.getChannelBreakdown(parsed.data.input, {
      limit: parsed.data.limit,
      includeShorts: parsed.data.includeShorts,
      forceRefresh: parsed.data.refresh,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to analyze YouTube channel',
      },
      { status: 500 },
    );
  }
}
