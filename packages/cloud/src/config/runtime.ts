import {
  DEFAULT_MODELS_BY_PROVIDER,
  resolveLocalDatabaseConfig,
  type ResolvedDatabaseConfig,
} from '@content-lab/core';
import type { ManagedAiConfig } from '../types.js';

export function isVercelRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  const vercel = env.VERCEL?.trim();
  return vercel === '1' || vercel === 'true';
}

export function isStrictCloudEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isVercelRuntime(env)) return true;
  if (env.NODE_ENV === 'production' && env.CONTENT_LAB_DB_PATH?.trim() !== ':memory:') {
    return true;
  }
  return false;
}

export function resolveCloudDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
  options?: { requireRemote?: boolean },
): ResolvedDatabaseConfig {
  const remoteUrl =
    env.TURSO_DATABASE_URL?.trim() || env.LIBSQL_URL?.trim() || '';
  const authToken =
    env.TURSO_AUTH_TOKEN?.trim() || env.LIBSQL_AUTH_TOKEN?.trim() || undefined;

  if (remoteUrl && /^(libsql|https?|wss?):\/\//i.test(remoteUrl)) {
    return {
      url: remoteUrl,
      authToken,
      isRemote: true,
      isMemory: false,
      displayPath: 'remote:libsql',
    };
  }

  const overridePath = env.CONTENT_LAB_DB_PATH?.trim();
  const mustBeRemote =
    Boolean(options?.requireRemote) ||
    (isVercelRuntime(env) && env.NODE_ENV !== 'test' && overridePath !== ':memory:');

  if (mustBeRemote) {
    throw new Error(
      'TURSO_DATABASE_URL (or LIBSQL_URL) is required in Vercel/Cloud deployments.',
    );
  }

  return resolveLocalDatabaseConfig(env);
}

export function requireVaultSecretForCloud(
  env: NodeJS.ProcessEnv = process.env,
  options?: { strict?: boolean },
): string {
  const secret = env.CONTENT_LAB_VAULT_SECRET?.trim() ?? '';
  const strict = options?.strict ?? isStrictCloudEnv(env);
  if (strict && secret.length < 32) {
    throw new Error(
      'CONTENT_LAB_VAULT_SECRET must be at least 32 characters in Cloud production deployments.',
    );
  }
  return secret;
}

type ManagedProviderId = ManagedAiConfig['provider'];

const MANAGED_PROVIDER_ENV_ORDER: Array<{
  provider: ManagedProviderId;
  keyEnv: string;
  defaultBaseUrl: string;
}> = [
  { provider: 'gemini', keyEnv: 'GEMINI_API_KEY', defaultBaseUrl: '' },
  {
    provider: 'openai',
    keyEnv: 'OPENAI_API_KEY',
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  { provider: 'anthropic', keyEnv: 'ANTHROPIC_API_KEY', defaultBaseUrl: '' },
  {
    provider: 'openrouter',
    keyEnv: 'OPENROUTER_API_KEY',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
  },
];

/**
 * Resolves a platform-managed AI provider from server environment variables so
 * hosted SaaS creators can run AI Packaging Studio & YPP AI Reviews out of the box
 * without needing to supply their own BYOK key.
 */
export function resolveManagedAiConfig(
  env: NodeJS.ProcessEnv = process.env,
): ManagedAiConfig | null {
  const preferred = env.MANAGED_AI_PROVIDER?.trim().toLowerCase() as
    | ManagedProviderId
    | undefined;
  const modelOverride = env.MANAGED_AI_MODEL?.trim() || '';
  const managedKeyOverride = env.MANAGED_AI_API_KEY?.trim() || '';
  const managedBaseUrl = env.MANAGED_AI_BASE_URL?.trim() || '';

  if (preferred === 'custom' && managedKeyOverride && managedBaseUrl) {
    return {
      provider: 'custom',
      model: modelOverride || DEFAULT_MODELS_BY_PROVIDER.custom,
      apiKey: managedKeyOverride,
      baseUrl: managedBaseUrl,
    };
  }

  const ordered = preferred
    ? [
        ...MANAGED_PROVIDER_ENV_ORDER.filter((p) => p.provider === preferred),
        ...MANAGED_PROVIDER_ENV_ORDER.filter((p) => p.provider !== preferred),
      ]
    : MANAGED_PROVIDER_ENV_ORDER;

  for (const candidate of ordered) {
    const key =
      (preferred === candidate.provider && managedKeyOverride) ||
      env[candidate.keyEnv]?.trim() ||
      '';
    if (!key) continue;

    return {
      provider: candidate.provider,
      model:
        (preferred === candidate.provider && modelOverride) ||
        (!preferred && modelOverride) ||
        DEFAULT_MODELS_BY_PROVIDER[candidate.provider],
      apiKey: key,
      baseUrl: candidate.defaultBaseUrl,
    };
  }

  return null;
}

export function isManagedAiConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return resolveManagedAiConfig(env) !== null;
}
