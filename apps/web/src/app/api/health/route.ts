import { NextResponse } from 'next/server';
import {
  ensureDbReady,
  getCacheStats,
  getPublicSettings,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureDbReady();
    const [settings, stats] = await Promise.all([
      getPublicSettings(),
      getCacheStats(),
    ]);
    return NextResponse.json({
      ok: true,
      dataMode: settings.dataMode,
      hasYoutubeApiKey: settings.hasYoutubeApiKey,
      aiProvider: settings.aiProvider,
      aiModel: settings.aiModel,
      aiConfigured: settings.aiConfigured,
      stats,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Health check failed',
      },
      { status: 500 },
    );
  }
}
