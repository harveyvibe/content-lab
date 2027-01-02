import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGatewayApiKey,
  ensureCloudDbReady,
  ensureUserWorkspace,
  executeGatewayTool,
  getDecryptedByokSecret,
  getWorkspace,
  listByokVaultSecrets,
  listGatewayApiKeys,
  resetCloudDbForTesting,
  revokeGatewayApiKey,
  setWorkspaceProStatus,
  upsertByokVaultSecret,
} from '../src/index.js';
import {
  deleteUserAccountAndWorkspace,
  getProFairUseStatus,
  getUsageAnalyticsSummary,
} from '../src/gateway/billing.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-trial-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'trial.db');
  process.env.CONTENT_LAB_VAULT_SECRET = '0123456789abcdef0123456789abcdef';
  resetCloudDbForTesting();
  await ensureCloudDbReady();
});

beforeEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  vi.useRealTimers();
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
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

  it('enforces Creator Pro monthly & daily AI fair-use limits (429 PRO_FAIR_USE_LIMIT) and aggregates usage analytics', async () => {
    const ws = await ensureUserWorkspace('u_pro_fair', 'Pro Fair Use User', 'ip_fair');
    await setWorkspaceProStatus(
      ws.id,
      new Date(Date.now() + 30 * 86_400_000).toISOString(),
    );

    const prevMonthly = process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS;
    const prevDailyAi = process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS;
    process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS = '45'; // 45 credits/mo
    process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS = '25'; // 25 AI credits/day

    try {
      // 1st AI call: ai.analyze_outlier costs 20 credits (<= 25 daily AI, <= 45 monthly)
      const ai1 = await executeGatewayTool({
        toolId: 'ai.analyze_outlier',
        input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
        transport: 'web',
        workspaceId: ws.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { summary: 'ok' } }),
      });
      expect(ai1.ok).toBe(true);
      expect(ai1.meta?.billingMode).toBe('pro_included');

      // 2nd AI call: 20 + 20 = 40 > 25 daily AI budget -> blocked with 429 PRO_FAIR_USE_LIMIT
      const ai2 = await executeGatewayTool({
        toolId: 'ai.analyze_outlier',
        input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
        transport: 'web',
        workspaceId: ws.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { summary: 'blocked' } }),
      });
      expect(ai2.ok).toBe(false);
      expect(ai2.status).toBe(429);
      expect(ai2.code).toBe('PRO_FAIR_USE_LIMIT');

      // Non-AI tool still allowed while monthly budget remains: ypp.audit_channel = 15 credits (20 + 15 = 35 <= 45)
      const nonAi1 = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship' },
        transport: 'web',
        workspaceId: ws.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 12 } }),
      });
      expect(nonAi1.ok).toBe(true);
      expect(nonAi1.meta?.billingMode).toBe('pro_included');

      // Next non-AI call pushes monthly over 45: 35 + 15 = 50 > 45 -> blocked with 429 PRO_FAIR_USE_LIMIT
      const nonAi2 = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship' },
        transport: 'web',
        workspaceId: ws.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 12 } }),
      });
      expect(nonAi2.ok).toBe(false);
      expect(nonAi2.status).toBe(429);
      expect(nonAi2.code).toBe('PRO_FAIR_USE_LIMIT');

      const fairUse = await getProFairUseStatus(ws.id);
      expect(fairUse.isPro).toBe(true);
      expect(fairUse.monthlyBudgetCredits).toBe(45);
      expect(fairUse.monthlyUsedCredits).toBe(35);
      expect(fairUse.monthlyRemainingCredits).toBe(10);
      expect(fairUse.dailyAiBudgetCredits).toBe(25);
      expect(fairUse.dailyAiUsedCredits).toBe(20);

      const analytics = await getUsageAnalyticsSummary(ws.id, 30);
      expect(analytics.windowDays).toBe(30);
      expect(analytics.totalCalls).toBe(4);
      expect(analytics.successRatePct).toBe(50);
      expect(analytics.totalCreditsUsed).toBe(35);
      expect(analytics.daily).toHaveLength(1);
      expect(analytics.daily[0]?.calls).toBe(4);
      expect(analytics.daily[0]?.creditsUsed).toBe(35);
      expect(analytics.daily[0]?.errors).toBe(2);
      expect(analytics.byTool).toHaveLength(2);
      const aiToolRow = analytics.byTool.find(
        (r) => r.toolId === 'ai.analyze_outlier',
      );
      const yppToolRow = analytics.byTool.find(
        (r) => r.toolId === 'ypp.audit_channel',
      );
      expect(aiToolRow?.calls).toBe(2);
      expect(aiToolRow?.successCalls).toBe(1);
      expect(aiToolRow?.errorCalls).toBe(1);
      expect(aiToolRow?.creditsUsed).toBe(20);
      expect(yppToolRow?.calls).toBe(2);
      expect(yppToolRow?.creditsUsed).toBe(15);
      expect(analytics.proFairUse.monthlyUsedCredits).toBe(35);

      // YPP audit with includeAiReview=true must count toward the daily AI cap (20 + 12 = 32 > 25)
      const aiAudit = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship', includeAiReview: true },
        transport: 'web',
        workspaceId: ws.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 12 } }),
      });
      expect(aiAudit.ok).toBe(false);
      expect(aiAudit.status).toBe(429);
      expect(aiAudit.code).toBe('PRO_FAIR_USE_LIMIT');

      // Account & workspace deletion removes workspace, auth, and Creator Desk rows cleanly
      await createGatewayApiKey(ws.id, 'Temp Key');
      await upsertByokVaultSecret(ws.id, 'openai', 'sk-temp-delete');
      const { getRawLibsqlClient } = await import('@content-lab/core');
      const raw = getRawLibsqlClient();
      const nowIso = new Date().toISOString();
      await raw.execute({
        sql: `INSERT OR IGNORE INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, 'Fair User', 'fair@example.com', 0, ?, ?);`,
        args: ['u_pro_fair', Date.now(), Date.now()],
      });
      await raw.execute({
        sql: `INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?);`,
        args: ['sess_fair', Date.now() + 60_000, 'tok_fair', Date.now(), Date.now(), 'u_pro_fair'],
      });
      await raw.execute({
        sql: `INSERT INTO saved_outliers (workspace_id, video_id, channel_id, outlier_score, notes, tags_json, saved_at) VALUES (?, 'vid_fair', 'UCfair', 3.0, 'n', '[]', ?);`,
        args: [ws.id, nowIso],
      });
      await raw.execute({
        sql: `INSERT INTO creator_records (workspace_id, id, revision, updated, body) VALUES (?, 'rec_fair', 1, ?, '{}');`,
        args: [ws.id, Date.now()],
      });

      const delRes = await deleteUserAccountAndWorkspace(ws.id, 'u_pro_fair');
      expect(delRes.deleted).toBe(true);
      expect(await listGatewayApiKeys(ws.id)).toHaveLength(0);
      expect(await listByokVaultSecrets(ws.id)).toHaveLength(0);
      expect((await raw.execute({ sql: 'SELECT id FROM user WHERE id = ?;', args: ['u_pro_fair'] })).rows).toHaveLength(0);
      expect((await raw.execute({ sql: 'SELECT id FROM session WHERE user_id = ?;', args: ['u_pro_fair'] })).rows).toHaveLength(0);
      expect((await raw.execute({ sql: 'SELECT id FROM saved_outliers WHERE workspace_id = ?;', args: [ws.id] })).rows).toHaveLength(0);
      expect((await raw.execute({ sql: 'SELECT id FROM creator_records WHERE workspace_id = ?;', args: [ws.id] })).rows).toHaveLength(0);

      // Concurrent Pro calls cannot overshoot the daily AI fair-use cap
      const wsConc = await ensureUserWorkspace('u_pro_conc', 'Pro Conc', 'ip_conc');
      await setWorkspaceProStatus(
        wsConc.id,
        new Date(Date.now() + 30 * 86_400_000).toISOString(),
      );
      process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS = '200';
      process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS = '25';
      const parallel = await Promise.all(
        Array.from({ length: 6 }, () =>
          executeGatewayTool({
            toolId: 'ai.analyze_outlier',
            input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
            transport: 'web',
            workspaceId: wsConc.id,
            enforceBilling: true,
            handlerOverride: async () => {
              await new Promise((r) => setTimeout(r, 25));
              return { data: { summary: 'ok' } };
            },
          }),
        ),
      );
      const passed = parallel.filter((r) => r.ok);
      const denied = parallel.filter((r) => !r.ok && r.code === 'PRO_FAIR_USE_LIMIT');
      expect(passed).toHaveLength(1);
      expect(denied).toHaveLength(5);

      // Failed & miss Pro runs are logged (never dropped) and do not consume fair-use
      const wsLogs = await ensureUserWorkspace('u_pro_logs', 'Pro Logs', 'ip_logs');
      await setWorkspaceProStatus(
        wsLogs.id,
        new Date(Date.now() + 30 * 86_400_000).toISOString(),
      );
      process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS = '100';
      process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS = '25';
      const failedPro = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship' },
        transport: 'web',
        workspaceId: wsLogs.id,
        enforceBilling: true,
        handlerOverride: async () => {
          throw new Error('Upstream timeout');
        },
      });
      expect(failedPro.ok).toBe(false);
      const missPro = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Missing' },
        transport: 'web',
        workspaceId: wsLogs.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: {}, isMiss: true }),
      });
      expect(missPro.ok).toBe(true);
      expect(missPro.meta?.billingMode).toBe('miss_free');
      const { listToolCallLogs, creditWorkspace } = await import('../src/gateway/billing.js');
      const logsAfterErrMiss = await listToolCallLogs(wsLogs.id, 10);
      expect(logsAfterErrMiss.some((l) => l.status === 'error' && l.errorMessage?.includes('Upstream timeout'))).toBe(true);
      expect(logsAfterErrMiss.some((l) => l.status === 'miss' && l.billingMode === 'miss_free')).toBe(true);
      expect((await getProFairUseStatus(wsLogs.id)).monthlyUsedCredits).toBe(0);

      // Stale reserved row (>5m) is expired and ignored by fair-use enforcement
      const staleIso = new Date(Date.now() - 10 * 60_000).toISOString();
      await raw.execute({
        sql: `INSERT INTO gateway_call_logs (workspace_id, api_key_id, tool_id, transport, status, billing_mode, cost_micros, latency_ms, cache_hit, error_message, created_at) VALUES (?, NULL, 'ai.analyze_outlier', 'web', 'reserved', 'pro_included', 0, 0, 0, NULL, ?);`,
        args: [wsLogs.id, staleIso],
      });
      expect((await getProFairUseStatus(wsLogs.id)).dailyAiUsedCredits).toBe(0);

      // Paired ypp.audit_channel includeAiReview counts 27 credits monthly (15 + 12) and 12 daily AI, logging ypp.audit_channel
      const pairedRes = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship', includeAiReview: true },
        transport: 'web',
        workspaceId: wsLogs.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 5 } }),
      });
      expect(pairedRes.ok).toBe(true);
      expect(pairedRes.meta?.billingMode).toBe('pro_included');
      const fuAfterPaired = await getProFairUseStatus(wsLogs.id);
      expect(fuAfterPaired.monthlyUsedCredits).toBe(27);
      expect(fuAfterPaired.dailyAiUsedCredits).toBe(12);
      const analyticsPaired = await getUsageAnalyticsSummary(wsLogs.id, 30);
      // ypp.audit_channel has 2 successCalls (missPro + pairedRes) and 1 error (failedPro); creditsUsed = 15 + 12 (ypp.ai_review)
      expect(analyticsPaired.byTool.some((r) => r.toolId === 'ypp.audit_channel' && r.successCalls === 2 && r.creditsUsed === 15)).toBe(true);
      expect(analyticsPaired.byTool.some((r) => r.toolId === 'ypp.ai_review' && r.successCalls === 1 && r.creditsUsed === 12)).toBe(true);

      // Managed AI review fails when pushing daily AI past 25 (12 + 20 = 32 > 25),
      // while personal AI BYOK key exempts ypp.audit_channel includeAiReview from daily AI cap!
      const wsByokPro = await ensureUserWorkspace('u_pro_byok', 'Pro BYOK', 'ip_byok');
      await setWorkspaceProStatus(
        wsByokPro.id,
        new Date(Date.now() + 30 * 86_400_000).toISOString(),
      );
      process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS = '100';
      process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS = '25';
      await executeGatewayTool({
        toolId: 'ai.analyze_outlier',
        input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
        transport: 'web',
        workspaceId: wsByokPro.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { summary: 'ok' } }),
      });
      const managedBlocked = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship', includeAiReview: true },
        transport: 'web',
        workspaceId: wsByokPro.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 5 } }),
      });
      expect(managedBlocked.ok).toBe(false);
      expect(managedBlocked.code).toBe('PRO_FAIR_USE_LIMIT');

      await upsertByokVaultSecret(wsByokPro.id, 'gemini', 'AIza-personal-key');
      const byokAllowed = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship', includeAiReview: true },
        transport: 'web',
        workspaceId: wsByokPro.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 5 } }),
      });
      expect(byokAllowed.ok).toBe(true);
      expect(byokAllowed.meta?.billingMode).toBe('pro_included');
      const fuByok = await getProFairUseStatus(wsByokPro.id);
      expect(fuByok.dailyAiUsedCredits).toBe(20);
      expect(fuByok.monthlyUsedCredits).toBe(35);

      // Capped Pro user with prepaid credits falls back to credit_charged
      const wsOverage = await ensureUserWorkspace('u_pro_over', 'Pro Overage', 'ip_over');
      await setWorkspaceProStatus(
        wsOverage.id,
        new Date(Date.now() + 30 * 86_400_000).toISOString(),
      );
      await creditWorkspace({
        workspaceId: wsOverage.id,
        amountMicros: 100_000,
        entryType: 'topup',
        description: 'Prepaid overage credits',
      });
      process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS = '10';
      const overageRes = await executeGatewayTool({
        toolId: 'ypp.audit_channel',
        input: { channel: '@Fireship' },
        transport: 'web',
        workspaceId: wsOverage.id,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { overallRiskScore: 5 } }),
      });
      expect(overageRes.ok).toBe(true);
      expect(overageRes.meta?.billingMode).toBe('credit_charged');
      expect(overageRes.meta?.costMicros).toBe(15_000);
      expect(overageRes.meta?.balanceMicros).toBe(85_000);
    } finally {
      if (prevMonthly === undefined) {
        delete process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS;
      } else {
        process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS = prevMonthly;
      }
      if (prevDailyAi === undefined) {
        delete process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS;
      } else {
        process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS = prevDailyAi;
      }
    }
  });
});
