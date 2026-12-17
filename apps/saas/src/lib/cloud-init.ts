import { ensureCloudDbReady, initCloudRuntime } from '@content-lab/cloud';

let initialized = false;

/**
 * Idempotently bootstraps the hosted SaaS runtime:
 * registers the Turso/LibSQL DB adapter, cloud DDL/migrations,
 * and ProxyPool YouTube transport seam on @content-lab/core.
 */
export function ensureSaasRuntime(): void {
  if (initialized) return;
  initCloudRuntime();
  initialized = true;
}

export async function ensureSaasReady(): Promise<void> {
  ensureSaasRuntime();
  await ensureCloudDbReady();
}
