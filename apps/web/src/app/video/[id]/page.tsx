import { headers } from 'next/headers';
import {
  DEFAULT_MODELS_BY_PROVIDER,
  ensureDbReady,
  getPublicSettings,
  isCloudMode,
  listByokVaultSecrets,
  type AiProviderId,
  type AppSettings,
  type ByokVaultEntryRecord,
} from '@content-lab/core';
import { getServerSessionFromHeaders } from '@/lib/auth';
import { VideoStudioClient } from '@/components/VideoStudioClient';

export const dynamic = 'force-dynamic';

function buildCloudSettingsFromVault(
  vaultSecrets: ByokVaultEntryRecord[],
): AppSettings {
  const byProvider = new Map(vaultSecrets.map((s) => [s.provider, s]));
  const openai = byProvider.get('openai');
  const anthropic = byProvider.get('anthropic');
  const gemini = byProvider.get('gemini');
  const openrouter = byProvider.get('openrouter');
  const custom = byProvider.get('custom');
  const youtube = byProvider.get('youtube');

  const activeAi =
    gemini ?? openai ?? anthropic ?? openrouter ?? custom ?? null;
  const aiProvider: AiProviderId =
    (activeAi?.provider as AiProviderId | undefined) ?? 'gemini';

  return {
    dataMode: youtube ? 'hybrid' : 'innertube',
    hasYoutubeApiKey: Boolean(youtube),
    youtubeApiKeyMasked: youtube?.maskedPreview ?? null,
    aiProvider,
    aiModel: DEFAULT_MODELS_BY_PROVIDER[aiProvider] ?? 'gemini-2.5-flash',
    aiConfigured: Boolean(activeAi),
    hasOpenaiApiKey: Boolean(openai),
    openaiApiKeyMasked: openai?.maskedPreview ?? null,
    hasAnthropicApiKey: Boolean(anthropic),
    anthropicApiKeyMasked: anthropic?.maskedPreview ?? null,
    hasGeminiApiKey: Boolean(gemini),
    geminiApiKeyMasked: gemini?.maskedPreview ?? null,
    hasOpenrouterApiKey: Boolean(openrouter),
    openrouterApiKeyMasked: openrouter?.maskedPreview ?? null,
    ollamaBaseUrl: '',
    customBaseUrl: '',
    hasCustomApiKey: Boolean(custom),
    customApiKeyMasked: custom?.maskedPreview ?? null,
    defaultHl: 'en',
    defaultGl: 'US',
  };
}

export default async function VideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cloudMode = isCloudMode();

  let settings: AppSettings;
  if (cloudMode) {
    await ensureDbReady();
    const reqHeaders = await headers();
    const session = await getServerSessionFromHeaders(reqHeaders);
    const vaultSecrets = session
      ? await listByokVaultSecrets(session.workspace.id)
      : [];
    settings = buildCloudSettingsFromVault(vaultSecrets);
  } else {
    settings = await getPublicSettings();
  }

  return (
    <VideoStudioClient
      videoId={id}
      initialSettings={settings}
      cloudMode={cloudMode}
    />
  );
}
