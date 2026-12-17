import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getCacheStats,
  getPublicSettings,
  isCloudMode,
  updateSettings,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

const CLOUD_DISABLED_ERROR =
  'Local settings are disabled in Cloud Mode. Manage BYOK keys in /console.';

const updateSchema = z.object({
  dataMode: z.enum(['hybrid', 'innertube', 'data_api']).optional(),
  youtubeApiKey: z.string().optional(),
  clearYoutubeApiKey: z.boolean().optional(),
  aiProvider: z
    .enum(['openai', 'anthropic', 'gemini', 'openrouter', 'ollama', 'custom'])
    .optional(),
  aiModel: z.string().optional(),
  openaiApiKey: z.string().optional(),
  clearOpenaiApiKey: z.boolean().optional(),
  anthropicApiKey: z.string().optional(),
  clearAnthropicApiKey: z.boolean().optional(),
  geminiApiKey: z.string().optional(),
  clearGeminiApiKey: z.boolean().optional(),
  openrouterApiKey: z.string().optional(),
  clearOpenrouterApiKey: z.boolean().optional(),
  ollamaBaseUrl: z.string().optional(),
  customBaseUrl: z.string().optional(),
  customApiKey: z.string().optional(),
  clearCustomApiKey: z.boolean().optional(),
  defaultHl: z.string().min(2).max(10).optional(),
  defaultGl: z.string().min(2).max(4).optional(),
});

export async function GET() {
  if (isCloudMode()) {
    return NextResponse.json({ error: CLOUD_DISABLED_ERROR }, { status: 403 });
  }
  try {
    const [settings, stats] = await Promise.all([
      getPublicSettings(),
      getCacheStats(),
    ]);
    return NextResponse.json({ settings, stats });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load settings' },
      { status: 500 },
    );
  }
}

export async function PUT(req: NextRequest) {
  if (isCloudMode()) {
    return NextResponse.json({ error: CLOUD_DISABLED_ERROR }, { status: 403 });
  }
  try {
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid settings payload' },
        { status: 400 },
      );
    }

    const settings = await updateSettings(parsed.data);
    return NextResponse.json({ settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save settings' },
      { status: 500 },
    );
  }
}
