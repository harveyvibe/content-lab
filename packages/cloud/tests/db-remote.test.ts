import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureCloudDbReady,
  initCloudRuntime,
  isManagedAiConfigured,
  requireVaultSecretForCloud,
  resetCloudDbForTesting,
  resolveCloudDatabaseConfig,
  resolveManagedAiConfig,
  resolveVaultMasterKey,
} from '../src/index.js';

const SAVED_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...SAVED_ENV };
  initCloudRuntime({ force: true });
  resetCloudDbForTesting();
  vi.restoreAllMocks();
});

describe('config/runtime, managed AI & remote database resolution', () => {
  it('resolves remote Turso URL with authToken without local file path', () => {
    const cfg = resolveCloudDatabaseConfig({
      TURSO_DATABASE_URL: 'libsql://content-lab-prod.turso.io',
      TURSO_AUTH_TOKEN: 'turso-token-abc',
      VERCEL: '1',
    });
    expect(cfg.isRemote).toBe(true);
    expect(cfg.isMemory).toBe(false);
    expect(cfg.url).toBe('libsql://content-lab-prod.turso.io');
    expect(cfg.authToken).toBe('turso-token-abc');
    expect(cfg.displayPath).toBe('remote:libsql');
  });

  it('fails fast on Vercel or requireRemote when remote DB URL is missing', () => {
    expect(() =>
      resolveCloudDatabaseConfig({ VERCEL: '1', NODE_ENV: 'production' }),
    ).toThrow(/TURSO_DATABASE_URL/);

    expect(() =>
      resolveCloudDatabaseConfig(
        { NODE_ENV: 'production' },
        { requireRemote: true },
      ),
    ).toThrow(/TURSO_DATABASE_URL/);
  });

  it('requires >= 32 char CONTENT_LAB_VAULT_SECRET in strict cloud mode and blocks DB seed fallback', async () => {
    process.env.VERCEL = '1';
    process.env.CONTENT_LAB_VAULT_SECRET = 'too-short';
    expect(() => requireVaultSecretForCloud()).toThrow(/32 characters/);
    await expect(resolveVaultMasterKey()).rejects.toThrow(
      /CONTENT_LAB_VAULT_SECRET/,
    );
  });

  it('resolves Managed AI provider from server env vars with optional preference override', () => {
    expect(isManagedAiConfigured({})).toBe(false);
    expect(resolveManagedAiConfig({})).toBeNull();

    const gemini = resolveManagedAiConfig({
      GEMINI_API_KEY: 'AIza-managed-key',
      OPENAI_API_KEY: 'sk-managed-openai',
    });
    expect(gemini?.provider).toBe('gemini');
    expect(gemini?.apiKey).toBe('AIza-managed-key');

    const preferred = resolveManagedAiConfig({
      MANAGED_AI_PROVIDER: 'openai',
      MANAGED_AI_MODEL: 'gpt-4o',
      GEMINI_API_KEY: 'AIza-managed-key',
      OPENAI_API_KEY: 'sk-managed-openai',
    });
    expect(preferred?.provider).toBe('openai');
    expect(preferred?.model).toBe('gpt-4o');
    expect(preferred?.apiKey).toBe('sk-managed-openai');
  });

  it('skips fs.mkdirSync and WAL/busy_timeout pragmas during ensureCloudDbReady() on remote libsql:// URL', async () => {
    process.env.TURSO_DATABASE_URL = 'libsql://content-lab-prod.turso.io';
    process.env.TURSO_AUTH_TOKEN = 'turso-token-abc';

    const executedSql: string[] = [];
    const createdConfigs: Array<{ url: string; authToken?: string }> = [];
    const mkdirSpy = vi.spyOn(fs, 'mkdirSync');

    initCloudRuntime({
      force: true,
      createClient: (cfg) => {
        createdConfigs.push({ url: cfg.url, authToken: cfg.authToken });
        return {
          execute: vi.fn(async (stmt: string | { sql: string }) => {
            const sql = typeof stmt === 'string' ? stmt : stmt.sql;
            executedSql.push(sql);
            return { rows: [], columns: [], columnTypes: [], rowsAffected: 0 };
          }),
          batch: vi.fn(async () => []),
          close: vi.fn(),
          transaction: vi.fn(),
        } as unknown as ReturnType<typeof import('@libsql/client').createClient>;
      },
    });

    await ensureCloudDbReady();

    expect(createdConfigs).toEqual([
      {
        url: 'libsql://content-lab-prod.turso.io',
        authToken: 'turso-token-abc',
      },
    ]);
    expect(mkdirSpy).not.toHaveBeenCalled();
    expect(
      executedSql.some((s) => /PRAGMA\s+journal_mode/i.test(s)),
    ).toBe(false);
    expect(
      executedSql.some((s) => /PRAGMA\s+busy_timeout/i.test(s)),
    ).toBe(false);
    expect(
      executedSql.some((s) => /CREATE TABLE IF NOT EXISTS user/i.test(s)),
    ).toBe(true);
    expect(
      executedSql.some((s) =>
        /CREATE TABLE IF NOT EXISTS gateway_workspaces/i.test(s),
      ),
    ).toBe(true);
  });
});
