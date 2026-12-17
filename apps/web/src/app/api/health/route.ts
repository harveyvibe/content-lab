import { NextResponse } from 'next/server';
import {
  ensureDbReady,
  getCacheStats,
  getPublicSettings,
  isCloudMode,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cloudMode = isCloudMode();
  try {
    await ensureDbReady();
    if (cloudMode) {
      return NextResponse.json({
        ok: true,
        cloudMode: true,
      });
    }
    const [settings, stats] = await Promise.all([
      getPublicSettings(),
      getCacheStats(),
    ]);
    return NextResponse.json({
      ok: true,
      cloudMode: false,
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
        error: cloudMode
          ? 'Health check failed'
          : err instanceof Error
            ? err.message
            : 'Health check failed',
      },
      { status: 500 },
    );
  }
}
