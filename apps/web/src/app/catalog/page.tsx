import {
  defaultProxyPool,
  ensureDbReady,
  getAllToolsTelemetry,
  listCatalogTools,
} from '@content-lab/core';
import { CatalogClient } from '@/components/CatalogClient';

export const dynamic = 'force-dynamic';

export default async function CatalogPage() {
  await ensureDbReady();
  const telemetryMap = await getAllToolsTelemetry();
  const initialTools = listCatalogTools({ telemetryMap });

  return (
    <CatalogClient
      initialTools={initialTools}
      cloudMode={process.env.CONTENT_LAB_CLOUD_MODE === 'true'}
      proxyPool={defaultProxyPool.getStats()}
    />
  );
}
