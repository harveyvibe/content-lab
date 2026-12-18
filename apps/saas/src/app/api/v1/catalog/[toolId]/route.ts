import { NextRequest, NextResponse } from 'next/server';
import {
  getAllToolsTelemetry,
  getCloudCatalogTool,
  toPublicCloudCatalogEntry,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ toolId: string }> },
) {
  try {
    await ensureSaasReady();
    const { toolId } = await context.params;
    const entry = getCloudCatalogTool(decodeURIComponent(toolId));
    if (!entry) {
      return NextResponse.json(
        { error: `Tool "${toolId}" not found.` },
        { status: 404 },
      );
    }
    const telemetryMap = await getAllToolsTelemetry();
    return NextResponse.json({
      tool: toPublicCloudCatalogEntry(entry, telemetryMap.get(entry.id)),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load catalog tool.',
      },
      { status: 500 },
    );
  }
}
