import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { ensureDbReady } from '../db/client.js';
import { maskSecret } from '../db/repo.js';
import {
  gatewayApiKeys,
  gatewayByokVault,
  gatewayCallLogs,
  gatewayCreditLedger,
  gatewayWorkspaces,
} from '../db/schema.js';
import type {
  ByokVaultEntryRecord,
  ByokVaultProvider,
  CreditLedgerRecord,
  GatewayApiKeyRecord,
  GatewayBillingMode,
  GatewayCallLogRecord,
  GatewayTransport,
  GatewayWorkspaceRecord,
  ToolTelemetrySummary,
} from '../types.js';
import {
  decryptVaultSecret,
  encryptVaultSecret,
  generateGatewayApiKey,
  hashApiKey,
  resolveVaultMasterKey,
} from './crypto.js';

export const DEFAULT_WORKSPACE_ID = 'default';
export const DEFAULT_STARTER_BALANCE_MICROS = 1_000_000; // $1.00
export const DEFAULT_DAILY_SPEND_CAP_MICROS = 5_000_000; // $5.00

function mapWorkspaceRow(
  row: typeof gatewayWorkspaces.$inferSelect,
): GatewayWorkspaceRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId ?? null,
    name: row.name,
    plan: row.plan,
    balanceMicros: row.balanceMicros,
    dailySpendCapMicros: row.dailySpendCapMicros,
    freeAuditsLimit: row.freeAuditsLimit,
    freeAuditsUsed: row.freeAuditsUsed,
    freeTrialsLimit: row.freeTrialsLimit,
    freeTrialsUsed: row.freeTrialsUsed,
    proExpiresAt: row.proExpiresAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapApiKeyRow(
  row: typeof gatewayApiKeys.$inferSelect,
): GatewayApiKeyRecord {
  let scopes: string[] = ['*'];
  try {
    const parsed = JSON.parse(row.scopesJson);
    if (Array.isArray(parsed)) {
      scopes = parsed.filter((s): s is string => typeof s === 'string');
    }
  } catch {
    scopes = ['*'];
  }
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export async function ensureDefaultWorkspace(): Promise<GatewayWorkspaceRecord> {
  return ensureWorkspace(DEFAULT_WORKSPACE_ID, 'Personal Studio');
}

export async function ensureWorkspace(
  workspaceId = DEFAULT_WORKSPACE_ID,
  name = 'Personal Studio',
): Promise<GatewayWorkspaceRecord> {
  const db = await ensureDbReady();
  const existing = await db
    .select()
    .from(gatewayWorkspaces)
    .where(eq(gatewayWorkspaces.id, workspaceId))
    .limit(1);

  if (existing[0]) {
    return mapWorkspaceRow(existing[0]);
  }

  const now = new Date().toISOString();
  await db
    .insert(gatewayWorkspaces)
    .values({
      id: workspaceId,
      name,
      plan: 'free_local',
      balanceMicros: DEFAULT_STARTER_BALANCE_MICROS,
      dailySpendCapMicros: DEFAULT_DAILY_SPEND_CAP_MICROS,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const refId = `starter:${workspaceId}`;
  const existingGrant = await db
    .select({ id: gatewayCreditLedger.id })
    .from(gatewayCreditLedger)
    .where(eq(gatewayCreditLedger.referenceId, refId))
    .limit(1);

  if (existingGrant.length === 0) {
    await db
      .insert(gatewayCreditLedger)
      .values({
        workspaceId,
        entryType: 'starter_grant',
        amountMicros: DEFAULT_STARTER_BALANCE_MICROS,
        balanceAfterMicros: DEFAULT_STARTER_BALANCE_MICROS,
        toolId: null,
        referenceId: refId,
        description: 'Initial $1.00 starter credit grant',
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  const rows = await db
    .select()
    .from(gatewayWorkspaces)
    .where(eq(gatewayWorkspaces.id, workspaceId))
    .limit(1);
  return mapWorkspaceRow(rows[0]!);
}

export async function getWorkspace(
  workspaceId = DEFAULT_WORKSPACE_ID,
): Promise<GatewayWorkspaceRecord> {
  return ensureWorkspace(workspaceId);
}

export async function updateWorkspaceSpendCap(
  workspaceId: string,
  dailySpendCapMicros: number,
): Promise<GatewayWorkspaceRecord> {
  await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();
  const cap = Math.max(0, Math.round(dailySpendCapMicros));
  const now = new Date().toISOString();

  await db
    .update(gatewayWorkspaces)
    .set({ dailySpendCapMicros: cap, updatedAt: now })
    .where(eq(gatewayWorkspaces.id, workspaceId));

  return getWorkspace(workspaceId);
}

export async function createGatewayApiKey(
  workspaceId: string,
  name: string,
  scopes: string[] = ['*'],
): Promise<{ record: GatewayApiKeyRecord; rawKey: string }> {
  await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();
  const generated = generateGatewayApiKey();
  const now = new Date().toISOString();

  await db.insert(gatewayApiKeys).values({
    id: generated.id,
    workspaceId,
    name: name.trim() || 'Default Key',
    keyPrefix: generated.keyPrefix,
    keyHash: generated.keyHash,
    scopesJson: JSON.stringify(scopes),
    lastUsedAt: null,
    revokedAt: null,
    createdAt: now,
  });

  const rows = await db
    .select()
    .from(gatewayApiKeys)
    .where(eq(gatewayApiKeys.id, generated.id))
    .limit(1);

  return {
    record: mapApiKeyRow(rows[0]!),
    rawKey: generated.rawKey,
  };
}

export async function listGatewayApiKeys(
  workspaceId = DEFAULT_WORKSPACE_ID,
): Promise<GatewayApiKeyRecord[]> {
  await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(gatewayApiKeys)
    .where(eq(gatewayApiKeys.workspaceId, workspaceId))
    .orderBy(desc(gatewayApiKeys.createdAt));
  return rows.map(mapApiKeyRow);
}

export async function revokeGatewayApiKey(
  workspaceId: string,
  keyId: string,
): Promise<boolean> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(gatewayApiKeys)
    .where(
      and(
        eq(gatewayApiKeys.workspaceId, workspaceId),
        eq(gatewayApiKeys.id, keyId),
        isNull(gatewayApiKeys.revokedAt),
      ),
    )
    .limit(1);
  if (rows.length === 0) return false;

  await db
    .update(gatewayApiKeys)
    .set({ revokedAt: new Date().toISOString() })
    .where(eq(gatewayApiKeys.id, keyId));
  return true;
}

export async function authenticateGatewayApiKey(rawToken: string): Promise<{
  workspace: GatewayWorkspaceRecord;
  apiKey: GatewayApiKeyRecord;
} | null> {
  const trimmed = rawToken.trim();
  if (!trimmed) return null;

  const db = await ensureDbReady();
  const keyHash = hashApiKey(trimmed);
  const rows = await db
    .select()
    .from(gatewayApiKeys)
    .where(eq(gatewayApiKeys.keyHash, keyHash))
    .limit(1);

  const keyRow = rows[0];
  if (!keyRow || keyRow.revokedAt !== null) return null;

  const now = new Date().toISOString();
  await db
    .update(gatewayApiKeys)
    .set({ lastUsedAt: now })
    .where(eq(gatewayApiKeys.id, keyRow.id));

  const workspace = await ensureWorkspace(keyRow.workspaceId);
  return {
    workspace,
    apiKey: mapApiKeyRow({ ...keyRow, lastUsedAt: now }),
  };
}

export async function upsertByokVaultSecret(
  workspaceId: string,
  provider: ByokVaultProvider,
  rawSecret: string,
): Promise<ByokVaultEntryRecord> {
  await ensureWorkspace(workspaceId);
  const trimmed = rawSecret.trim();
  if (!trimmed) {
    throw new Error('BYOK secret cannot be empty.');
  }

  const db = await ensureDbReady();
  const masterKey = await resolveVaultMasterKey();
  const encrypted = encryptVaultSecret(trimmed, masterKey);
  const maskedPreview = maskSecret(trimmed) || '••••••••';
  const now = new Date().toISOString();

  await db
    .insert(gatewayByokVault)
    .values({
      workspaceId,
      provider,
      encryptedSecret: encrypted.encryptedSecret,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      maskedPreview,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [gatewayByokVault.workspaceId, gatewayByokVault.provider],
      set: {
        encryptedSecret: encrypted.encryptedSecret,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        maskedPreview,
        updatedAt: now,
      },
    });

  const rows = await db
    .select()
    .from(gatewayByokVault)
    .where(
      and(
        eq(gatewayByokVault.workspaceId, workspaceId),
        eq(gatewayByokVault.provider, provider),
      ),
    )
    .limit(1);
  const row = rows[0]!;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider as ByokVaultProvider,
    maskedPreview: row.maskedPreview,
    updatedAt: row.updatedAt,
  };
}

export async function listByokVaultSecrets(
  workspaceId = DEFAULT_WORKSPACE_ID,
): Promise<ByokVaultEntryRecord[]> {
  await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(gatewayByokVault)
    .where(eq(gatewayByokVault.workspaceId, workspaceId))
    .orderBy(gatewayByokVault.provider);

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider as ByokVaultProvider,
    maskedPreview: row.maskedPreview,
    updatedAt: row.updatedAt,
  }));
}

export async function getDecryptedByokSecret(
  workspaceId: string,
  provider: ByokVaultProvider,
): Promise<string | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(gatewayByokVault)
    .where(
      and(
        eq(gatewayByokVault.workspaceId, workspaceId),
        eq(gatewayByokVault.provider, provider),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  const masterKey = await resolveVaultMasterKey();
  return decryptVaultSecret(
    {
      encryptedSecret: row.encryptedSecret,
      iv: row.iv,
      authTag: row.authTag,
    },
    masterKey,
  );
}

export async function findMatchingVaultByok(
  workspaceId: string,
  providers: ByokVaultProvider[],
): Promise<{ provider: ByokVaultProvider; secret: string } | null> {
  if (providers.length === 0) return null;
  for (const p of providers) {
    const secret = await getDecryptedByokSecret(workspaceId, p);
    if (secret) return { provider: p, secret };
  }
  return null;
}

export async function deleteByokVaultSecret(
  workspaceId: string,
  provider: ByokVaultProvider,
): Promise<boolean> {
  const db = await ensureDbReady();
  const rows = await db
    .select({ id: gatewayByokVault.id })
    .from(gatewayByokVault)
    .where(
      and(
        eq(gatewayByokVault.workspaceId, workspaceId),
        eq(gatewayByokVault.provider, provider),
      ),
    )
    .limit(1);
  if (rows.length === 0) return false;
  await db
    .delete(gatewayByokVault)
    .where(eq(gatewayByokVault.id, rows[0]!.id));
  return true;
}

export async function creditWorkspace(input: {
  workspaceId?: string;
  amountMicros: number;
  entryType: 'topup' | 'refund' | 'adjustment';
  referenceId?: string | null;
  description: string;
}): Promise<{
  workspace: GatewayWorkspaceRecord;
  duplicate: boolean;
  creditedMicros: number;
}> {
  const workspaceId = input.workspaceId ?? DEFAULT_WORKSPACE_ID;
  const amount = Math.round(input.amountMicros);
  if (amount <= 0) {
    throw new Error('Credit amount must be positive.');
  }

  let workspace = await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();

  if (input.referenceId) {
    const existingRef = await db
      .select({ id: gatewayCreditLedger.id })
      .from(gatewayCreditLedger)
      .where(eq(gatewayCreditLedger.referenceId, input.referenceId))
      .limit(1);
    if (existingRef.length > 0) {
      return { workspace, duplicate: true, creditedMicros: 0 };
    }
  }

  const now = new Date().toISOString();
  const nextBalance = workspace.balanceMicros + amount;

  try {
    await db.insert(gatewayCreditLedger).values({
      workspaceId,
      entryType: input.entryType,
      amountMicros: amount,
      balanceAfterMicros: nextBalance,
      toolId: null,
      referenceId: input.referenceId ?? null,
      description: input.description,
      createdAt: now,
    });
  } catch (err) {
    // Handle unique index race if identical referenceId arrives concurrently
    if (
      input.referenceId &&
      err instanceof Error &&
      /unique/i.test(err.message)
    ) {
      workspace = await getWorkspace(workspaceId);
      return { workspace, duplicate: true, creditedMicros: 0 };
    }
    throw err;
  }

  await db
    .update(gatewayWorkspaces)
    .set({ balanceMicros: nextBalance, updatedAt: now })
    .where(eq(gatewayWorkspaces.id, workspaceId));

  return {
    workspace: await getWorkspace(workspaceId),
    duplicate: false,
    creditedMicros: amount,
  };
}

export async function getTodaySpendMicros(
  workspaceId = DEFAULT_WORKSPACE_ID,
  now = new Date(),
): Promise<number> {
  const db = await ensureDbReady();
  const dayStartIso = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
  const rows = await db
    .select({
      total: sql<number>`COALESCE(SUM(${gatewayCallLogs.costMicros}), 0)`,
    })
    .from(gatewayCallLogs)
    .where(
      and(
        eq(gatewayCallLogs.workspaceId, workspaceId),
        eq(gatewayCallLogs.status, 'ok'),
        eq(gatewayCallLogs.billingMode, 'credit_charged'),
        gte(gatewayCallLogs.createdAt, dayStartIso),
      ),
    );
  return Number(rows[0]?.total ?? 0);
}

export async function chargeWorkspaceToolCall(input: {
  workspaceId: string;
  costMicros: number;
  toolId: string;
  description: string;
}): Promise<GatewayWorkspaceRecord> {
  const db = await ensureDbReady();
  const workspace = await ensureWorkspace(input.workspaceId);
  const cost = Math.max(0, Math.round(input.costMicros));
  if (cost === 0) return workspace;

  if (workspace.balanceMicros < cost) {
    throw new Error('Insufficient workspace credits.');
  }

  const nextBalance = workspace.balanceMicros - cost;
  const now = new Date().toISOString();

  await db
    .update(gatewayWorkspaces)
    .set({ balanceMicros: nextBalance, updatedAt: now })
    .where(eq(gatewayWorkspaces.id, input.workspaceId));

  await db.insert(gatewayCreditLedger).values({
    workspaceId: input.workspaceId,
    entryType: 'tool_charge',
    amountMicros: -cost,
    balanceAfterMicros: nextBalance,
    toolId: input.toolId,
    referenceId: null,
    description: input.description,
    createdAt: now,
  });

  return getWorkspace(input.workspaceId);
}

export async function recordToolCallLog(input: {
  workspaceId: string;
  apiKeyId: string | null;
  toolId: string;
  transport: GatewayTransport;
  status: 'ok' | 'miss' | 'error' | 'denied';
  billingMode: GatewayBillingMode;
  costMicros: number;
  latencyMs: number;
  cacheHit: boolean;
  errorMessage?: string | null;
}): Promise<void> {
  const db = await ensureDbReady();
  await db.insert(gatewayCallLogs).values({
    workspaceId: input.workspaceId,
    apiKeyId: input.apiKeyId,
    toolId: input.toolId,
    transport: input.transport,
    status: input.status,
    billingMode: input.billingMode,
    costMicros: Math.max(0, Math.round(input.costMicros)),
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    cacheHit: input.cacheHit ? 1 : 0,
    errorMessage: input.errorMessage ?? null,
    createdAt: new Date().toISOString(),
  });
}

export async function listCreditLedger(
  workspaceId = DEFAULT_WORKSPACE_ID,
  limit = 40,
): Promise<CreditLedgerRecord[]> {
  await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(gatewayCreditLedger)
    .where(eq(gatewayCreditLedger.workspaceId, workspaceId))
    .orderBy(desc(gatewayCreditLedger.id))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    entryType: r.entryType as CreditLedgerRecord['entryType'],
    amountMicros: r.amountMicros,
    balanceAfterMicros: r.balanceAfterMicros,
    toolId: r.toolId,
    referenceId: r.referenceId,
    description: r.description,
    createdAt: r.createdAt,
  }));
}

export async function listToolCallLogs(
  workspaceId = DEFAULT_WORKSPACE_ID,
  limit = 50,
): Promise<GatewayCallLogRecord[]> {
  await ensureWorkspace(workspaceId);
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(gatewayCallLogs)
    .where(eq(gatewayCallLogs.workspaceId, workspaceId))
    .orderBy(desc(gatewayCallLogs.id))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    apiKeyId: r.apiKeyId,
    toolId: r.toolId,
    transport: r.transport as GatewayTransport,
    status: r.status as GatewayCallLogRecord['status'],
    billingMode: r.billingMode as GatewayBillingMode,
    costMicros: r.costMicros,
    latencyMs: r.latencyMs,
    cacheHit: r.cacheHit === 1,
    errorMessage: r.errorMessage,
    createdAt: r.createdAt,
  }));
}

export async function getAllToolsTelemetry(): Promise<
  Map<string, ToolTelemetrySummary>
> {
  const db = await ensureDbReady();
  const rows = await db
    .select({
      toolId: gatewayCallLogs.toolId,
      totalCalls: sql<number>`COUNT(*)`,
      successCalls: sql<number>`SUM(CASE WHEN ${gatewayCallLogs.status} = 'ok' THEN 1 ELSE 0 END)`,
      missCalls: sql<number>`SUM(CASE WHEN ${gatewayCallLogs.status} = 'miss' THEN 1 ELSE 0 END)`,
      errorCalls: sql<number>`SUM(CASE WHEN ${gatewayCallLogs.status} = 'error' THEN 1 ELSE 0 END)`,
      avgLatencyMs: sql<number>`COALESCE(AVG(${gatewayCallLogs.latencyMs}), 0)`,
    })
    .from(gatewayCallLogs)
    .groupBy(gatewayCallLogs.toolId);

  const map = new Map<string, ToolTelemetrySummary>();
  for (const r of rows) {
    const total = Number(r.totalCalls ?? 0);
    const ok = Number(r.successCalls ?? 0);
    const miss = Number(r.missCalls ?? 0);
    const err = Number(r.errorCalls ?? 0);
    const executed = ok + miss + err;
    map.set(r.toolId, {
      totalCalls: total,
      successCalls: ok,
      missCalls: miss,
      errorCalls: err,
      successRatePct:
        executed > 0 ? Math.round(((ok + miss) / executed) * 100) : 100,
      avgLatencyMs: Math.round(Number(r.avgLatencyMs ?? 0)),
    });
  }
  return map;
}
