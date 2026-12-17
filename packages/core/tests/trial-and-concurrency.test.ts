import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGatewayApiKey,
  ensureDbReady,
  ensureUserWorkspace,
  executeGatewayTool,
  getDecryptedByokSecret,
  getWorkspace,
  listByokVaultSecrets,
  listGatewayApiKeys,
  resetDbForTesting,
  revokeGatewayApiKey,
  setWorkspaceProStatus,
  upsertByokVaultSecret,
} from '../src/index.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-trial-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'trial.db');
  process.env.CONTENT_LAB_CLOUD_MODE = 'true';
  process.env.CONTENT_LAB_VAULT_SECRET = '0123456789abcdef0123456789abcdef';
  resetDbForTesting();
  await ensureDbReady();
});

beforeEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  vi.useRealTimers();
  delete process.env.CONTENT_LAB_CLOUD_MODE;
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
  resetDbForTesting();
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

describe('lifetime trial quotas & atomic concurrency guard', () => {
  it('grants 1 lifetime YPP audit + 3 lifetime trials with $0 balance and NEVER resets across +48h', async () => {
    const ws = await ensureUserWorkspace('u_trial_1', 'User One', 'iphash_1');
    expect(ws.balanceMicros).toBe(0);
    expect(ws.freeAuditsLimit).toBe(1);
    expect(ws.freeTrialsLimit).toBe(3);

    // 1st YPP audit succeeds under free_audit
    const a1 = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { overallRiskScore: 15 } }),
    });
    expect(a1.ok).toBe(true);
    expect(a1.meta?.billingMode).toBe('free_audit');
    expect(a1.meta?.freeAuditsRemaining).toBe(0);

    // 2nd YPP audit immediately rejected (402 FREE_AUDIT_EXHAUSTED)
    const a2 = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(a2.ok).toBe(false);
    expect(a2.status).toBe(402);
    expect(a2.code).toBe('FREE_AUDIT_EXHAUSTED');

    // Advance system clock +48 hours -> MUST NOT reset free audits or free trials!
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() + 48 * 3_600_000));

    const a3After48h = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(a3After48h.status).toBe(402);
    expect(a3After48h.code).toBe('FREE_AUDIT_EXHAUSTED');

    // Non-trial AI tool without BYOK rejected immediately
    const aiNoKey = await executeGatewayTool({
      toolId: 'ai.analyze_outlier',
      input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(aiNoKey.status).toBe(402);
    expect(aiNoKey.code).toBe('INSUFFICIENT_CREDITS');
  });

  it('prevents concurrent double-spend across 20 parallel calls on 3 free trials and refunds on miss', async () => {
    const ws = await ensureUserWorkspace(
      'u_conc_1',
      'Concurrent User',
      'iphash_conc',
    );

    // 1 miss should NOT consume a trial slot
    const miss = await executeGatewayTool({
      toolId: 'youtube.search_niche_outliers',
      input: { query: 'empty niche' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { count: 0 }, isMiss: true }),
    });
    expect(miss.ok).toBe(true);
    expect(miss.meta?.billingMode).toBe('miss_free');
    expect((await getWorkspace(ws.id)).freeTrialsUsed).toBe(0);

    // 1 thrown handler error should NOT consume a trial slot
    const thrown = await executeGatewayTool({
      toolId: 'youtube.search_niche_outliers',
      input: { query: 'boom' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => {
        throw new Error('upstream failure');
      },
    });
    expect(thrown.ok).toBe(false);
    expect(thrown.status).toBe(500);
    expect((await getWorkspace(ws.id)).freeTrialsUsed).toBe(0);

    // Fire 20 parallel trial requests -> strictly 3 succeed, 17 get 402 TRIAL_EXHAUSTED
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        executeGatewayTool({
          toolId: 'youtube.search_niche_outliers',
          input: { query: 'ai' },
          transport: 'web',
          workspaceId: ws.id,
          enforceBilling: true,
          handlerOverride: async () => ({ data: { count: 5 } }),
        }),
      ),
    );
    const okCount = results.filter((r) => r.ok).length;
    const deniedCount = results.filter(
      (r) => r.status === 402 && r.code === 'TRIAL_EXHAUSTED',
    ).length;
    expect(okCount).toBe(3);
    expect(deniedCount).toBe(17);
    expect((await getWorkspace(ws.id)).freeTrialsUsed).toBe(3);
  });

  it('isolates BYOK vault secrets and API keys strictly per workspace', async () => {
    const wA = await ensureUserWorkspace('u_iso_a', 'User A', 'ip_iso_a');
    const wB = await ensureUserWorkspace('u_iso_b', 'User B', 'ip_iso_b');
    await upsertByokVaultSecret(wA.id, 'openai', 'sk-secret-workspace-a');
    const { record: keyA } = await createGatewayApiKey(wA.id, 'Key A');

    expect(await listByokVaultSecrets(wB.id)).toHaveLength(0);
    expect(await getDecryptedByokSecret(wB.id, 'openai')).toBeNull();
    expect(await listGatewayApiKeys(wB.id)).toHaveLength(0);
    expect(await revokeGatewayApiKey(wB.id, keyA.id)).toBe(false);
  });

  it('caps free-trial grants to 2 accounts per IP hash', async () => {
    const w1 = await ensureUserWorkspace('u_ip_1', 'U1', 'same_ip_hash');
    const w2 = await ensureUserWorkspace('u_ip_2', 'U2', 'same_ip_hash');
    const w3 = await ensureUserWorkspace('u_ip_3', 'U3', 'same_ip_hash');
    expect(w1.freeAuditsLimit).toBe(1);
    expect(w2.freeTrialsLimit).toBe(3);
    expect(w3.freeAuditsLimit).toBe(0);
    expect(w3.freeTrialsLimit).toBe(0);
  });

  it('allows free watchlist list/add/remove and Pro included execution without balance', async () => {
    const ws = await ensureUserWorkspace('u_pro_1', 'Pro User', 'ip_pro');
    const wlList = await executeGatewayTool({
      toolId: 'workspace.manage_watchlist',
      input: { action: 'list' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { channels: [] } }),
    });
    expect(wlList.ok).toBe(true);
    expect(wlList.meta?.billingMode).toBe('free');

    await setWorkspaceProStatus(
      ws.id,
      new Date(Date.now() + 7 * 86_400_000).toISOString(),
    );
    const proRun = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { overallRiskScore: 10 } }),
    });
    expect(proRun.ok).toBe(true);
    expect(proRun.meta?.billingMode).toBe('pro_included');
    expect(proRun.meta?.costMicros).toBe(0);
  });
});
