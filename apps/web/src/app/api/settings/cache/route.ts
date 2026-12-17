import { NextResponse } from 'next/server';
import { clearCache, getCacheStats, isCloudMode } from '@content-lab/core';

export const dynamic = 'force-dynamic';

const CLOUD_DISABLED_ERROR =
  'Local settings are disabled in Cloud Mode. Manage BYOK keys in /console.';

export async function DELETE() {
  if (isCloudMode()) {
    return NextResponse.json({ error: CLOUD_DISABLED_ERROR }, { status: 403 });
  }
  try {
    await clearCache();
    const stats = await getCacheStats();
    return NextResponse.json({ cleared: true, stats });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to clear cache' },
      { status: 500 },
    );
  }
}
