import { notFound } from 'next/navigation';
import {
  ensureDbReady,
  getAllToolsTelemetry,
  getCatalogTool,
  toPublicCatalogEntry,
} from '@content-lab/core';
import { ToolDetailClient } from '@/components/ToolDetailClient';

export const dynamic = 'force-dynamic';

export default async function CatalogToolPage({
  params,
}: {
  params: Promise<{ toolId: string }>;
}) {
  await ensureDbReady();
  const { toolId } = await params;
  const entry = getCatalogTool(decodeURIComponent(toolId));
  if (!entry) {
    notFound();
  }
  const telemetryMap = await getAllToolsTelemetry();
  const publicTool = toPublicCatalogEntry(entry, telemetryMap.get(entry.id));

  return <ToolDetailClient tool={publicTool} />;
}
