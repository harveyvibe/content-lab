import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hybridYouTube, saveAuditRun } from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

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
  includeThumbnails: z.boolean().optional().default(true),
  includeTranscripts: z.boolean().optional().default(true),
  includeAiReview: z.boolean().optional().default(false),
  forceRefresh: z.boolean().optional().default(false),
});

async function runLocalAudit(params: {
  channelInput: string;
  includeThumbnails: boolean;
  includeTranscripts: boolean;
  includeAiReview: boolean;
  forceRefresh: boolean;
}): Promise<NextResponse> {
  const audit = await hybridYouTube.auditChannelDemonetization(
    params.channelInput,
    {
      includeThumbnails: params.includeThumbnails,
      includeTranscripts: params.includeTranscripts,
      includeAiReview: params.includeAiReview,
      forceRefresh: params.forceRefresh,
      allowLocalOllama: true,
      strictSsrf: false,
    },
  );
  const run = await saveAuditRun(audit);
  return NextResponse.json({ ...audit, auditRunId: run.id });
}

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

    return await runLocalAudit({
      channelInput: parsed.data.input,
      includeThumbnails: parsed.data.includeThumbnails,
      includeTranscripts: parsed.data.includeTranscripts,
      includeAiReview: false,
      forceRefresh: parsed.data.refresh,
    });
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

    return await runLocalAudit({
      channelInput: parsed.data.input,
      includeThumbnails: parsed.data.includeThumbnails,
      includeTranscripts: parsed.data.includeTranscripts,
      includeAiReview: parsed.data.includeAiReview,
      forceRefresh: parsed.data.forceRefresh,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to run demonetization risk audit';
    const status = message.includes('not configured') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
