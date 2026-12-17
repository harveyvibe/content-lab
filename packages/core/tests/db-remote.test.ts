import { afterEach, describe, expect, it } from 'vitest';
import {
  isCloudMode,
  requireVaultSecretForCloud,
  resetDbForTesting,
  resolveDatabaseConfig,
  resolveVaultMasterKey,
} from '../src/index.js';

const SAVED_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...SAVED_ENV };
  resetDbForTesting();
});

describe('config/runtime & remote database resolution', () => {
  it('resolves remote Turso URL with authToken without local file path', () => {
    const cfg = resolveDatabaseConfig({
      TURSO_DATABASE_URL: 'libsql://content-lab-prod.turso.io',
      TURSO_AUTH_TOKEN: 'turso-token-abc',
      CONTENT_LAB_CLOUD_MODE: 'true',
      VERCEL: '1',
    });
    expect(cfg.isRemote).toBe(true);
    expect(cfg.isMemory).toBe(false);
    expect(cfg.url).toBe('libsql://content-lab-prod.turso.io');
    expect(cfg.authToken).toBe('turso-token-abc');
    expect(cfg.displayPath).toBe('remote:libsql');
  });

  it('fails fast on Vercel or Cloud mode when remote DB URL is missing', () => {
    expect(() =>
      resolveDatabaseConfig({ VERCEL: '1', NODE_ENV: 'production' }),
    ).toThrow(/TURSO_DATABASE_URL/);

    expect(() =>
      resolveDatabaseConfig({
        CONTENT_LAB_CLOUD_MODE: 'true',
        NODE_ENV: 'production',
      }),
    ).toThrow(/TURSO_DATABASE_URL/);
  });

  it('requires >= 32 char CONTENT_LAB_VAULT_SECRET in Cloud Mode and blocks DB seed fallback', async () => {
    process.env.CONTENT_LAB_CLOUD_MODE = 'true';
    expect(isCloudMode()).toBe(true);
    process.env.CONTENT_LAB_VAULT_SECRET = 'too-short';
    expect(() => requireVaultSecretForCloud()).toThrow(/32 characters/);
    await expect(resolveVaultMasterKey()).rejects.toThrow(
      /CONTENT_LAB_VAULT_SECRET/,
    );
  });
});
