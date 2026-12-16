import { NextRequest, NextResponse } from 'next/server';
import {
  defaultProxyPool,
  ensureDbReady,
  getAllToolsTelemetry,
  listCatalogTools,
  type ToolCategory,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await ensureDbReady();
    const category =
      (req.nextUrl.searchParams.get('category') as ToolCategory | 'all') ||
      'all';
    const query = req.nextUrl.searchParams.get('query') || undefined;
    const telemetryMap = await getAllToolsTelemetry();
    const tools = listCatalogTools({ category, query, telemetryMap });

    return NextResponse.json({
      count: tools.length,
      cloudMode: process.env.CONTENT_LAB_CLOUD_MODE === 'true',
      proxyPool: defaultProxyPool.getStats(),
      tools,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load tool catalog',
      },
      { status: 500 },
    );
  }
}
