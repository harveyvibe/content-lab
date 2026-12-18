import { headers } from 'next/headers';
import {
  DEFAULT_MODELS_BY_PROVIDER,
  type AiProviderId,
  type AppSettings,
} from '@content-lab/core';
import {
  getServerSessionFromHeaders,
  listByokVaultSecrets,
  resolveManagedAiConfig,
} from '@content-lab/cloud';
import { SaasVideoStudio } from '@/components/SaasVideoStudio';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export default async function VideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await ensureSaasReady();

  const managed = resolveManagedAiConfig();
  let hasCustomVaultAi = false;
  let activeProvider: AiProviderId = managed?.provider ?? 'gemini';
  let activeModel =
    managed?.model ?? DEFAULT_MODELS_BY_PROVIDER[activeProvider] ?? 'gemini-2.5-flash';

  try {
    const reqHeaders = await headers();
    const session = await getServerSessionFromHeaders(reqHeaders);
    if (session) {
      const vaultSecrets = await listByokVaultSecrets(session.workspace.id);
      const vaultAi = vaultSecrets.find((s) => s.provider !== 'youtube');
      if (vaultAi) {
        hasCustomVaultAi = true;
        activeProvider = vaultAi.provider as AiProviderId;
        activeModel =
          DEFAULT_MODELS_BY_PROVIDER[activeProvider] ?? activeModel;
      }
    }
  } catch {
    // Non-fatal; managed AI still works out of the box
  }

  const initialSettings: AppSettings = {
    dataMode: 'hybrid',
    hasYoutubeApiKey: false,
    youtubeApiKeyMasked: null,
    aiProvider: activeProvider,
    aiModel: activeModel,
    aiConfigured: Boolean(managed || hasCustomVaultAi),
    hasOpenaiApiKey: false,
    openaiApiKeyMasked: null,
    hasAnthropicApiKey: false,
    anthropicApiKeyMasked: null,
    hasGeminiApiKey: false,
    geminiApiKeyMasked: null,
    hasOpenrouterApiKey: false,
    openrouterApiKeyMasked: null,
    ollamaBaseUrl: '',
    customBaseUrl: '',
    hasCustomApiKey: false,
    customApiKeyMasked: null,
    defaultHl: 'en',
    defaultGl: 'US',
  };

  return (
    <SaasVideoStudio
      videoId={id}
      initialSettings={initialSettings}
      statusBadgeText={
        hasCustomVaultAi ? 'AI Studio Ready' : 'Managed AI Ready'
      }
    />
  );
}
