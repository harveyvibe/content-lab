import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  authenticateGatewayApiKey,
  createGatewayApiKey,
  creditWorkspace,
  decryptVaultSecret,
  deleteByokVaultSecret,
  encryptVaultSecret,
  ensureCloudDbReady,
  ensureDefaultWorkspace,
  executeGatewayTool,
  getCatalogTool,
  getDecryptedByokSecret,
  getWorkspace,
  listByokVaultSecrets,
  listCatalogTools,
  listCreditLedger,
  listToolCallLogs,
  processBillingWebhook,
  renderLlmsTxt,
  renderSkillMd,
  resetCloudDbForTesting,
  resolveVaultMasterKey,
  revokeGatewayApiKey,
  TOOL_CATALOG,
  updateWorkspaceSpendCap,
  upsertByokVaultSecret,
} from '../src/index.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-gw-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'gateway.db');
  process.env.CONTENT_LAB_VAULT_SECRET = 'unit-test-vault-secret-2026';
  resetCloudDbForTesting();
  await ensureCloudDbReady();
});

afterAll(async () => {
  resetCloudDbForTesting();
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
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

describe('gateway/catalog, auth, BYOK vault, billing & webhooks', () => {
  it('exposes 13 unique tools searchable by canonical ID and MCP name', () => {
    expect(TOOL_CATALOG).toHaveLength(13);
    const ids = new Set(TOOL_CATALOG.map((t) => t.id));
    const mcpNames = new Set(TOOL_CATALOG.map((t) => t.mcpName));
    expect(ids.size).toBe(13);
    expect(mcpNames.size).toBe(13);

    expect(getCatalogTool('ypp.audit_channel')?.mcpName).toBe(
      'audit_channel_demonetization',
    );
    expect(getCatalogTool('audit_channel_demonetization')?.id).toBe(
      'ypp.audit_channel',
    );
    expect(listCatalogTools({ category: 'ypp_shield' })).toHaveLength(3);

    const llms = renderLlmsTxt('https://contentlab.example.com');
    const skill = renderSkillMd('https://contentlab.example.com');
    for (const t of TOOL_CATALOG) {
      expect(llms).toContain(t.id);
    }
    expect(llms).toContain('https://contentlab.example.com/mcp');
    expect(skill).toContain('/api/v1/call/');
  });

  it('generates, verifies & revokes API keys and encrypts/decrypts BYOK vault secrets', async () => {
    const ws = await ensureDefaultWorkspace();
    expect(ws.balanceMicros).toBe(1_000_000); // $1.00 starter credit

    const { record, rawKey } = await createGatewayApiKey(ws.id, 'CI Agent');
    expect(rawKey.startsWith('clab_live_')).toBe(true);

    const authOk = await authenticateGatewayApiKey(rawKey);
    expect(authOk?.apiKey.id).toBe(record.id);

    await revokeGatewayApiKey(ws.id, record.id);
    expect(await authenticateGatewayApiKey(rawKey)).toBeNull();

    const masterKey = await resolveVaultMasterKey();
    const enc = encryptVaultSecret('sk-test-vault-9999', masterKey);
    expect(enc.encryptedSecret).not.toContain('sk-test-vault-9999');
    expect(decryptVaultSecret(enc, masterKey)).toBe('sk-test-vault-9999');

    await upsertByokVaultSecret(ws.id, 'openai', 'sk-openai-secret-1234');
    const listed = await listByokVaultSecrets(ws.id);
    expect(listed.some((v) => v.provider === 'openai')).toBe(true);
    expect(JSON.stringify(listed)).not.toContain('sk-openai-secret-1234');
    expect(await getDecryptedByokSecret(ws.id, 'openai')).toBe(
      'sk-openai-secret-1234',
    );
    expect(await deleteByokVaultSecret(ws.id, 'openai')).toBe(true);
  });

  it('enforces metered credit deduction, BYOK $0 override, Miss = $0, Spend Cap 429 & 402', async () => {
    const ws = await ensureDefaultWorkspace();
    const { rawKey } = await createGatewayApiKey(ws.id, 'Billing Test Key');

    // 1. Metered call deducts exact micro-USD ($0.015 for ypp.audit_channel)
    const startBal = (await getWorkspace(ws.id)).balanceMicros;
    const paidRes = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'rest',
      authToken: rawKey,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { overallRiskScore: 18 } }),
    });
    expect(paidRes.ok).toBe(true);
    expect(paidRes.meta?.billingMode).toBe('credit_charged');
    expect(paidRes.meta?.costMicros).toBe(15_000);
    expect(paidRes.meta?.balanceMicros).toBe(startBal - 15_000);

    // 2. Miss = $0 (no balance deduction when handler reports isMiss or throws)
    const missRes = await executeGatewayTool({
      toolId: 'youtube.retention_heatmap',
      input: { video: 'dQw4w9WgXcQ' },
      transport: 'mcp_http',
      authToken: rawKey,
      enforceBilling: true,
      handlerOverride: async () => ({
        data: { available: false },
        isMiss: true,
      }),
    });
    expect(missRes.ok).toBe(true);
    expect(missRes.meta?.billingMode).toBe('miss_free');
    expect(missRes.meta?.costMicros).toBe(0);
    expect((await getWorkspace(ws.id)).balanceMicros).toBe(startBal - 15_000);

    const errRes = await executeGatewayTool({
      toolId: 'youtube.mine_comments',
      input: { video: 'dQw4w9WgXcQ' },
      transport: 'rest',
      authToken: rawKey,
      enforceBilling: true,
      handlerOverride: async () => {
        throw new Error('Upstream timeout');
      },
    });
    expect(errRes.ok).toBe(false);
    expect(errRes.status).toBe(500);
    expect(errRes.meta?.costMicros).toBe(0);
    expect((await getWorkspace(ws.id)).balanceMicros).toBe(startBal - 15_000);

    // 3. BYOK Free precedence: ai.analyze_outlier runs at $0 when BYOK secret is in Vault
    await upsertByokVaultSecret(ws.id, 'gemini', 'AIza-test-byok-key-1234');
    const byokRes = await executeGatewayTool({
      toolId: 'ai.analyze_outlier',
      input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
      transport: 'rest',
      authToken: rawKey,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { summary: 'BYOK worked' } }),
    });
    expect(byokRes.ok).toBe(true);
    expect(byokRes.meta?.billingMode).toBe('byok_free');
    expect(byokRes.meta?.costMicros).toBe(0);
    expect((await getWorkspace(ws.id)).balanceMicros).toBe(startBal - 15_000);
    await deleteByokVaultSecret(ws.id, 'gemini');

    // 4. Daily Spend Cap (429)
    await updateWorkspaceSpendCap(ws.id, 15_000); // Already spent 15_000 today!
    const capRes = await executeGatewayTool({
      toolId: 'youtube.analyze_channel_outliers',
      input: { channel: '@Fireship' },
      transport: 'rest',
      authToken: rawKey,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(capRes.ok).toBe(false);
    expect(capRes.status).toBe(429);
    expect(capRes.code).toBe('DAILY_SPEND_CAP_EXCEEDED');

    // 5. Insufficient Credits (402) when spend cap is high enough but balance < price
    await updateWorkspaceSpendCap(ws.id, 50_000_000);
    // Drain remaining balance to < 15_000 via high-value single test or direct check:
    // Use an isolated workspace with $0.005 balance (< $0.015 ypp.audit_channel price)
    await creditWorkspace({
      workspaceId: 'low-bal-ws',
      amountMicros: 5_000,
      entryType: 'topup',
      description: 'Seed tiny balance',
    });
    // Wait: ensureWorkspace starts with 1_000_000, so verify 402 via 101x price? No, deduct cleanly or test custom price:
    // Deduct until balance < 15_000 on low-bal-ws using repeated metered calls:
    const { rawKey: lowKey } = await createGatewayApiKey('low-bal-ws', 'Low Key');
    // Balance is 1_005_000; 50 calls of ai.analyze_outlier ($0.02 = 20_000) leaves 5_000!
    for (let i = 0; i < 50; i += 1) {
      await executeGatewayTool({
        toolId: 'ai.analyze_outlier',
        input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
        transport: 'rest',
        authToken: lowKey,
        enforceBilling: true,
        handlerOverride: async () => ({ data: { ok: true } }),
      });
    }
    const lowWs = await getWorkspace('low-bal-ws');
    expect(lowWs.balanceMicros).toBe(5_000);

    const insufRes = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'rest',
      authToken: lowKey,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(insufRes.ok).toBe(false);
    expect(insufRes.status).toBe(402);
    expect(insufRes.code).toBe('INSUFFICIENT_CREDITS');

    const logs = await listToolCallLogs(ws.id);
    expect(logs.length).toBeGreaterThanOrEqual(4);
    const ledger = await listCreditLedger(ws.id);
    expect(ledger.some((e) => e.entryType === 'tool_charge')).toBe(true);
  });

  it('processes HMAC-signed billing webhooks idempotently and rejects invalid signatures', async () => {
    const secret = 'polar-webhook-secret-xyz';
    const body = JSON.stringify({
      id: 'evt_polar_001',
      type: 'order.paid',
      data: {
        id: 'ord_001',
        amount: 500, // 500 cents = $5.00 = 5_000_000 micros
        metadata: { workspaceId: 'default' },
      },
    });
    const sig = crypto
      .createHmac('sha256', secret)
      .update(body, 'utf8')
      .digest('hex');

    const bad = await processBillingWebhook({
      rawBody: body,
      signatureHeader: 'sha256=' + '0'.repeat(64),
      webhookSecret: secret,
    });
    expect(bad.ok).toBe(false);
    expect(bad.status).toBe(401);

    const beforeBal = (await getWorkspace('default')).balanceMicros;
    const first = await processBillingWebhook({
      rawBody: body,
      signatureHeader: `sha256=${sig}`,
      webhookSecret: secret,
    });
    expect(first.ok).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.creditedMicros).toBe(5_000_000);
    expect(first.balanceMicros).toBe(beforeBal + 5_000_000);

    // Replay same event ID -> idempotent, zero additional credit
    const replay = await processBillingWebhook({
      rawBody: body,
      signatureHeader: sig,
      webhookSecret: secret,
    });
    expect(replay.ok).toBe(true);
    expect(replay.duplicate).toBe(true);
    expect(replay.creditedMicros).toBe(0);
    expect(replay.balanceMicros).toBe(beforeBal + 5_000_000);
  });
});
