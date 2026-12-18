import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CREDIT_PACKS,
  creditsToMicros,
  ensureCloudDbReady,
  formatCredits,
  getToolCreditCost,
  getWorkspace,
  microsToCredits,
  resetCloudDbForTesting,
} from '../src/index.js';

let tempDir = '';

beforeAll(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-clouddb-'));
});

afterAll(async () => {
  delete process.env.CONTENT_LAB_DB_PATH;
  resetCloudDbForTesting();
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('cloud db migrations & Creator Credits formatting', () => {
  it('migrates legacy gateway_workspaces table adding trial and pro columns', async () => {
    const legacyDbPath = path.join(tempDir, 'legacy-cloud.db');
    const legacyClient = createClient({
      url: `file:${legacyDbPath.replace(/\\/g, '/')}`,
    });
    const now = new Date().toISOString();

    await legacyClient.execute(`CREATE TABLE gateway_workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free_local',
      balance_micros INTEGER NOT NULL DEFAULT 1000000,
      daily_spend_cap_micros INTEGER NOT NULL DEFAULT 5000000,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`);
    await legacyClient.execute({
      sql: 'INSERT INTO gateway_workspaces (id, name, plan, balance_micros, daily_spend_cap_micros, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
      args: ['default', 'Personal Studio', 'free_local', 750000, 5000000, now, now],
    });
    legacyClient.close();

    process.env.CONTENT_LAB_DB_PATH = legacyDbPath;
    resetCloudDbForTesting();
    await ensureCloudDbReady();

    const ws = await getWorkspace('default');
    expect(ws.balanceMicros).toBe(750_000);
    expect(ws.freeAuditsLimit).toBe(1);
    expect(ws.freeTrialsLimit).toBe(3);
  });

  it('converts integer micro-USD accurately to Creator Credits (1 Credit = 1,000 micros)', () => {
    expect(microsToCredits(5_000_000)).toBe(5_000);
    expect(creditsToMicros(20)).toBe(20_000);
    expect(formatCredits(15_000)).toBe('15 credits');
    expect(formatCredits(1_000)).toBe('1 credit');
    expect(formatCredits(5_000_000)).toBe('5,000 credits');

    expect(getToolCreditCost('workspace.manage_watchlist')).toBe(2);
    expect(getToolCreditCost('youtube.get_video_breakdown')).toBe(3);
    expect(getToolCreditCost('youtube.retention_heatmap')).toBe(4);
    expect(getToolCreditCost('youtube.analyze_channel_outliers')).toBe(5);
    expect(getToolCreditCost('youtube.research_keywords')).toBe(6);
    expect(getToolCreditCost('youtube.search_niche_outliers')).toBe(8);
    expect(getToolCreditCost('ypp.audit_portfolio')).toBe(10);
    expect(getToolCreditCost('ypp.pre_publish_check')).toBe(12);
    expect(getToolCreditCost('ypp.audit_channel')).toBe(15);
    expect(getToolCreditCost('ai.analyze_outlier')).toBe(20);
    expect(CREDIT_PACKS.pack_5.credits).toBe(5_000);
    expect(CREDIT_PACKS.pro_monthly.priceUsd).toBe(15);
  });
});
