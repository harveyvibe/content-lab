import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  hybridYouTube,
  listPortfolioChannels,
  removePortfolioChannel,
  upsertPortfolioChannel,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('add'),
    channel: z.string().trim().min(1),
    name: z.string().trim().optional(),
  }),
  z.object({
    action: z.literal('audit_all'),
    channels: z.array(z.string().trim().min(1)).min(1).max(25).optional(),
    includeThumbnails: z.boolean().optional().default(true),
    includeTranscripts: z.boolean().optional().default(false),
  }),
]);

export async function GET() {
  try {
    const channels = await listPortfolioChannels();
    return NextResponse.json({ channels });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load portfolio monitors',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid portfolio request',
        },
        { status: 400 },
      );
    }

    if (parsed.data.action === 'add') {
      const summary = await hybridYouTube.resolveChannelSummary(
        parsed.data.channel,
      );
      const record = await upsertPortfolioChannel({
        name: parsed.data.name || 'Local Portfolio',
        channelId: summary.id,
        channelHandle: summary.handle,
        channelTitle: summary.title,
        avatarUrl: summary.avatarUrl,
      });
      return NextResponse.json({
        record,
        channels: await listPortfolioChannels(),
      });
    }

    let targets = parsed.data.channels;
    if (!targets || targets.length === 0) {
      const existing = await listPortfolioChannels();
      targets = existing.map((c) => c.channelId);
    }
    if (targets.length === 0) {
      return NextResponse.json(
        { error: 'Add at least one channel to the portfolio before auditing.' },
        { status: 400 },
      );
    }

    const batch = await hybridYouTube.auditChannelPortfolio(targets, {
      includeThumbnails: parsed.data.includeThumbnails,
      includeTranscripts: parsed.data.includeTranscripts,
      persistToPortfolio: true,
    });

    return NextResponse.json({
      batch,
      channels: await listPortfolioChannels(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Portfolio operation failed',
      },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const channelId = req.nextUrl.searchParams.get('channelId')?.trim();
    if (!channelId) {
      return NextResponse.json(
        { error: 'channelId query parameter is required' },
        { status: 400 },
      );
    }
    const removed = await removePortfolioChannel(channelId);
    return NextResponse.json({
      removed,
      channels: await listPortfolioChannels(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to remove channel from portfolio',
      },
      { status: 500 },
    );
  }
}
