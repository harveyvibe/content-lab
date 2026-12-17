import { NextResponse } from 'next/server';
import { clearCache, getCacheStats } from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function DELETE() {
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
