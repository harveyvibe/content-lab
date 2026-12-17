import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  vi.restoreAllMocks();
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

  it('skips fs.mkdirSync and WAL/busy_timeout pragmas during ensureDbReady() on remote libsql:// URL', async () => {
    vi.resetModules();
    process.env.TURSO_DATABASE_URL = 'libsql://content-lab-prod.turso.io';
    process.env.TURSO_AUTH_TOKEN = 'turso-token-abc';
    process.env.CONTENT_LAB_CLOUD_MODE = 'true';

    const executedSql: string[] = [];
    const createdConfigs: Array<{ url: string; authToken?: string }> = [];
    const mkdirSpy = vi.spyOn(fs, 'mkdirSync');

    vi.doMock('@libsql/client', () => ({
      createClient: vi.fn((cfg: { url: string; authToken?: string }) => {
        createdConfigs.push(cfg);
        return {
          execute: vi.fn(async (stmt: string | { sql: string }) => {
            const sql = typeof stmt === 'string' ? stmt : stmt.sql;
            executedSql.push(sql);
            return { rows: [], columns: [], columnTypes: [], rowsAffected: 0 };
          }),
          batch: vi.fn(async () => []),
          close: vi.fn(),
          transaction: vi.fn(),
        };
      }),
    }));

    let resetRemoteDb: (() => void) | null = null;
    try {
      const clientMod = await import('../src/db/client.js');
      resetRemoteDb = clientMod.resetDbForTesting;
      await clientMod.ensureDbReady();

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
    } finally {
      resetRemoteDb?.();
      vi.doUnmock('@libsql/client');
      vi.resetModules();
    }
  });
});
