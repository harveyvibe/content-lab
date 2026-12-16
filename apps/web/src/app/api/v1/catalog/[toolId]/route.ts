import { NextRequest, NextResponse } from 'next/server';
import {
  ensureDbReady,
  getAllToolsTelemetry,
  getCatalogTool,
  toPublicCatalogEntry,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ toolId: string }> },
) {
  try {
    await ensureDbReady();
    const { toolId } = await context.params;
    const entry = getCatalogTool(decodeURIComponent(toolId));
    if (!entry) {
      return NextResponse.json(
        { error: `Tool "${toolId}" not found` },
        { status: 404 },
      );
    }
    const telemetryMap = await getAllToolsTelemetry();
    return NextResponse.json({
      tool: toPublicCatalogEntry(entry, telemetryMap.get(entry.id)),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load catalog tool',
      },
      { status: 500 },
    );
  }
}
