import { NextRequest, NextResponse } from 'next/server';
import type { ToolCategory } from '@content-lab/core';
import {
  getAllToolsTelemetry,
  listCloudCatalogTools,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await ensureSaasReady();
    const category =
      (req.nextUrl.searchParams.get('category') as ToolCategory | 'all') ||
      'all';
    const query = req.nextUrl.searchParams.get('query') || undefined;
    const telemetryMap = await getAllToolsTelemetry();
    const tools = listCloudCatalogTools({ category, query, telemetryMap });

    return NextResponse.json({
      count: tools.length,
      tools,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load tool catalog.',
      },
      { status: 500 },
    );
  }
}
