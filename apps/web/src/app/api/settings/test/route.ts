import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getStoredSettings,
  isCloudMode,
  resolveAiConfig,
  testAiProvider,
  testYouTubeApiKey,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

const CLOUD_DISABLED_ERROR =
  'Local settings are disabled in Cloud Mode. Manage BYOK keys in /console.';

const testSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('youtube'),
    youtubeApiKey: z.string().optional(),
  }),
  z.object({
    target: z.literal('ai'),
    provider: z
      .enum(['openai', 'anthropic', 'gemini', 'openrouter', 'ollama', 'custom'])
      .optional(),
    model: z.string().optional(),
    apiKey: z.string().optional(),
    baseUrl: z.string().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  if (isCloudMode()) {
    return NextResponse.json({ error: CLOUD_DISABLED_ERROR }, { status: 403 });
  }
  try {
    const parsed = testSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid test request' },
        { status: 400 },
      );
    }

    const stored = await getStoredSettings();

    if (parsed.data.target === 'youtube') {
      const key = parsed.data.youtubeApiKey?.trim() || stored.youtubeApiKey;
      if (!key) {
        return NextResponse.json(
          { error: 'No YouTube Data API v3 key provided or saved.' },
          { status: 400 },
        );
      }
      const res = await testYouTubeApiKey(key);
      return NextResponse.json(res);
    }

    const resolved = resolveAiConfig(stored, {
      provider: parsed.data.provider,
      model: parsed.data.model,
      apiKey: parsed.data.apiKey,
      baseUrl: parsed.data.baseUrl,
    });
    const res = await testAiProvider(resolved);
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Connection test failed' },
      { status: 400 },
    );
  }
}
