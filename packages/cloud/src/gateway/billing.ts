import { and, desc, eq, gte, isNull, or, sql } from 'drizzle-orm';
import { getRawLibsqlClient, maskSecret } from '@content-lab/core';
import { ensureCloudDbReady } from '../db/init.js';
import {
  gatewayApiKeys,
  gatewayByokVault,
  gatewayCallLogs,
  gatewayCreditLedger,
  gatewayWorkspaces,
} from '../db/schema.js';
import {
  creditsToMicros,
  formatMicroUsd,
  microsToCredits,
  TOOL_PRICING_BY_ID,
} from '../format.js';
import type {
  ByokVaultEntryRecord,
  ByokVaultProvider,
  CreditLedgerRecord,
  GatewayApiKeyRecord,
  GatewayBillingMode,
  GatewayCallLogRecord,
  GatewayTransport,
  GatewayWorkspaceRecord,
  ProFairUseStatus,
  ToolTelemetrySummary,
  UsageAnalyticsSummary,
  UsageDailyPoint,
  UsageToolBreakdownRow,
} from '../types.js';
import {
  decryptVaultSecret,
  encryptVaultSecret,
  generateGatewayApiKey,
  hashApiKey,
  resolveVaultMasterKey,
} from './crypto.js';

export const DEFAULT_WORKSPACE_ID = 'default';
export const DEFAULT_STARTER_BALANCE_MICROS = 1_000_000; // $1.00 = 1,000 credits
export const DEFAULT_DAILY_SPEND_CAP_MICROS = 5_000_000; // $5.00 = 5,000 credits
export const DEFAULT_PRO_MONTHLY_BUDGET_MICROS = 50_000_000; // $50.00 = 50,000 credits/mo
export const DEFAULT_PRO_DAILY_AI_BUDGET_MICROS = 5_000_000; // $5.00 = 5,000 AI credits/day
export const PRO_RESERVATION_STALE_MS = 5 * 60_000; // 5 minutes
export const MAX_FREE_TRIAL_ACCOUNTS_PER_IP = 2;

function resolveProMonthlyBudgetMicros(): number {
  const raw = process.env.CONTENT_LAB_PRO_MONTHLY_CREDITS;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return creditsToMicros(parsed);
    }
  }
  return DEFAULT_PRO_MONTHLY_BUDGET_MICROS;
}

function resolveProDailyAiBudgetMicros(): number {
  const raw = process.env.CONTENT_LAB_PRO_DAILY_AI_CREDITS;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return creditsToMicros(parsed);
    }
  }
  return DEFAULT_PRO_DAILY_AI_BUDGET_MICROS;
}

function isProAiTool(toolId: string): boolean {
  return toolId.startsWith('ai.') || toolId.startsWith('ypp.ai_review');
}

export const FREE_AUDIT_TOOL_IDS: ReadonlySet<string> = new Set([
  'ypp.audit_channel',
]);

export const FREE_TRIAL_TOOL_IDS: ReadonlySet<string> = new Set([
  'youtube.search_niche_outliers',
  'youtube.analyze_channel_outliers',
  'youtube.get_video_breakdown',
  'youtube.research_keywords',
  'youtube.retention_heatmap',
  'youtube.mine_comments',
  'youtube.sponsor_intel',
  'ypp.pre_publish_check',
]);

export interface ReservedExecutionHandle {
  billingMode: GatewayBillingMode;
  costMicros: number;
  workspace: GatewayWorkspaceRecord;
  toolId?: string;
  ledgerCommitted?: boolean;
  proReservationLogId?: number;
  proExtraReservationLogId?: number;
}

function mapRawWorkspaceRow(
  row: Record<string, unknown>,
): GatewayWorkspaceRecord {
  return {
    id: String(row.id),
    ownerUserId: row.owner_user_id != null ? String(row.owner_user_id) : null,
    name: String(row.name),
    plan: String(row.plan),
    balanceMicros: Number(row.balance_micros ?? 0),
    dailySpendCapMicros: Number(
      row.daily_spend_cap_micros ?? DEFAULT_DAILY_SPEND_CAP_MICROS,
    ),
    freeAuditsLimit: Number(row.free_audits_limit ?? 0),
    freeAuditsUsed: Number(row.free_audits_used ?? 0),
    freeTrialsLimit: Number(row.free_trials_limit ?? 0),
    freeTrialsUsed: Number(row.free_trials_used ?? 0),
    proExpiresAt:
      row.pro_expires_at != null ? String(row.pro_expires_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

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

export async function ensureDefaultWorkspace(options?: {
  starterBalanceMicros?: number;
  plan?: string;
}): Promise<GatewayWorkspaceRecord> {
  return ensureWorkspace(DEFAULT_WORKSPACE_ID, 'Personal Studio', options);
}

export async function ensureWorkspace(
  workspaceId = DEFAULT_WORKSPACE_ID,
  name = 'Personal Studio',
  options?: {
    starterBalanceMicros?: number;
    plan?: string;
  },
): Promise<GatewayWorkspaceRecord> {
  const db = await ensureCloudDbReady();
  const existing = await db
    .select()
    .from(gatewayWorkspaces)
    .where(eq(gatewayWorkspaces.id, workspaceId))
    .limit(1);

  if (existing[0]) {
    return mapWorkspaceRow(existing[0]);
  }

  const now = new Date().toISOString();
  const starterBalance =
    options?.starterBalanceMicros ?? DEFAULT_STARTER_BALANCE_MICROS;
  const plan = options?.plan ?? (starterBalance > 0 ? 'starter' : 'free_trial');

  await db
    .insert(gatewayWorkspaces)
    .values({
      id: workspaceId,
      ownerUserId: null,
      name,
      plan,
      balanceMicros: starterBalance,
      dailySpendCapMicros: DEFAULT_DAILY_SPEND_CAP_MICROS,
      freeAuditsLimit: 0,
      freeAuditsUsed: 0,
      freeTrialsLimit: 0,
      freeTrialsUsed: 0,
      proExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  if (starterBalance > 0) {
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
          amountMicros: starterBalance,
          balanceAfterMicros: starterBalance,
          toolId: null,
          referenceId: refId,
          description: 'Initial starter credit grant',
          createdAt: now,
        })
        .onConflictDoNothing();
    }
  }

  const rows = await db
    .select()
    .from(gatewayWorkspaces)
    .where(eq(gatewayWorkspaces.id, workspaceId))
    .limit(1);
  return mapWorkspaceRow(rows[0]!);
}

export async function ensureUserWorkspace(
  userId: string,
  name: string,
  clientIpHash?: string | null,
): Promise<GatewayWorkspaceRecord> {
  const db = await ensureCloudDbReady();
  const workspaceId = `ws_user_${userId}`;

  const existing = await db
    .select()
    .from(gatewayWorkspaces)
    .where(
      or(
        eq(gatewayWorkspaces.id, workspaceId),
        eq(gatewayWorkspaces.ownerUserId, userId),
      ),
    )
    .limit(1);

  if (existing[0]) {
    return mapWorkspaceRow(existing[0]);
  }

  const now = new Date().toISOString();
  const normalizedIpHash = clientIpHash?.trim() || null;
  let grantFreeTrial = true;

  if (normalizedIpHash) {
    const raw = getRawLibsqlClient();
    await raw.execute({
      sql: `
        INSERT INTO trial_ip_claims (ip_hash, accounts_granted, first_seen_at, last_seen_at)
        VALUES (?, 0, ?, ?)
        ON CONFLICT(ip_hash) DO NOTHING;
      `,
      args: [normalizedIpHash, now, now],
    });
    const claimRes = await raw.execute({
      sql: `
        UPDATE trial_ip_claims
        SET accounts_granted = accounts_granted + 1,
            last_seen_at = ?
        WHERE ip_hash = ? AND accounts_granted < ?
        RETURNING accounts_granted;
      `,
      args: [now, normalizedIpHash, MAX_FREE_TRIAL_ACCOUNTS_PER_IP],
    });
    grantFreeTrial = claimRes.rows.length > 0;
  }

  await db
    .insert(gatewayWorkspaces)
    .values({
      id: workspaceId,
      ownerUserId: userId,
      name: name.trim() || 'Creator Workspace',
      plan: 'free_trial',
      balanceMicros: 0,
      dailySpendCapMicros: DEFAULT_DAILY_SPEND_CAP_MICROS,
      freeAuditsLimit: grantFreeTrial ? 1 : 0,
      freeAuditsUsed: 0,
      freeTrialsLimit: grantFreeTrial ? 3 : 0,
      freeTrialsUsed: 0,
      proExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const rows = await db
    .select()
    .from(gatewayWorkspaces)
    .where(
      or(
        eq(gatewayWorkspaces.id, workspaceId),
        eq(gatewayWorkspaces.ownerUserId, userId),
      ),
    )
    .limit(1);
  return mapWorkspaceRow(rows[0]!);
}

export async function setWorkspaceProStatus(
  workspaceId: string,
  proExpiresAt: string | null,
): Promise<GatewayWorkspaceRecord> {
  const ws = await ensureWorkspace(workspaceId);
  const db = await ensureCloudDbReady();
  const now = new Date().toISOString();

  await db
    .update(gatewayWorkspaces)
    .set({
      plan: proExpiresAt ? 'pro' : 'free_trial',
      proExpiresAt,
      updatedAt: now,
    })
    .where(eq(gatewayWorkspaces.id, ws.id));

  return getWorkspace(ws.id);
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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

  const db = await ensureCloudDbReady();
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

  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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

  const workspace = await ensureWorkspace(workspaceId);
  await ensureCloudDbReady();
  const raw = getRawLibsqlClient();
  const now = new Date().toISOString();

  const tx = await raw.transaction('write');
  try {
    if (input.referenceId) {
      const existingRef = await tx.execute({
        sql: 'SELECT id FROM gateway_credit_ledger WHERE reference_id = ? LIMIT 1;',
        args: [input.referenceId],
      });
      if (existingRef.rows.length > 0) {
        await tx.rollback();
        return {
          workspace: await getWorkspace(workspaceId),
          duplicate: true,
          creditedMicros: 0,
        };
      }
    }

    const updatedRes = await tx.execute({
      sql: `
        UPDATE gateway_workspaces
        SET balance_micros = balance_micros + ?,
            updated_at = ?
        WHERE id = ?
        RETURNING *;
      `,
      args: [amount, now, workspaceId],
    });

    const updatedWs = updatedRes.rows[0]
      ? mapRawWorkspaceRow(updatedRes.rows[0] as Record<string, unknown>)
      : { ...workspace, balanceMicros: workspace.balanceMicros + amount };

    await tx.execute({
      sql: `
        INSERT INTO gateway_credit_ledger (
          workspace_id,
          entry_type,
          amount_micros,
          balance_after_micros,
          tool_id,
          reference_id,
          description,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
      `,
      args: [
        workspaceId,
        input.entryType,
        amount,
        updatedWs.balanceMicros,
        null,
        input.referenceId ?? null,
        input.description,
        now,
      ],
    });

    await tx.commit();
    return {
      workspace: updatedWs,
      duplicate: false,
      creditedMicros: amount,
    };
  } catch (err) {
    await tx.rollback().catch(() => {});
    if (
      input.referenceId &&
      err instanceof Error &&
      /unique/i.test(err.message)
    ) {
      return {
        workspace: await getWorkspace(workspaceId),
        duplicate: true,
        creditedMicros: 0,
      };
    }
    throw err;
  }
}

export async function reserveWorkspaceExecution(input: {
  workspaceId: string;
  toolId: string;
  priceUsdMicros: number;
  byokFreeEligible: boolean;
  hasVaultOrLocalByok: boolean;
  allowFreeQuota: boolean;
  isFreeAction?: boolean;
  isAiTool?: boolean;
  extraAiToolId?: string;
}): Promise<
  | { ok: true; reservation: ReservedExecutionHandle }
  | { ok: false; status: 402 | 429; code: string; error: string }
> {
  await ensureCloudDbReady();
  let ws = await ensureWorkspace(input.workspaceId);

  if (input.priceUsdMicros === 0 || input.isFreeAction) {
    return {
      ok: true,
      reservation: {
        billingMode: 'free',
        costMicros: 0,
        workspace: ws,
        toolId: input.toolId,
      },
    };
  }

  if (input.byokFreeEligible && input.hasVaultOrLocalByok) {
    return {
      ok: true,
      reservation: {
        billingMode: 'byok_free',
        costMicros: 0,
        workspace: ws,
        toolId: input.toolId,
      },
    };
  }

  const isProActive =
    ws.plan === 'pro' &&
    Boolean(ws.proExpiresAt) &&
    !Number.isNaN(Date.parse(ws.proExpiresAt!)) &&
    Date.parse(ws.proExpiresAt!) > Date.now();

  if (isProActive) {
    const raw = getRawLibsqlClient();
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const reservationCutoffIso = new Date(
      nowDate.getTime() - PRO_RESERVATION_STALE_MS,
    ).toISOString();
    const periodStartIso = new Date(
      Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), 1, 0, 0, 0, 0),
    ).toISOString();
    const todayStartIso = `${nowIso.slice(0, 10)}T00:00:00.000Z`;
    const extraAiToolId = input.extraAiToolId?.trim() || null;
    const basePrice = Math.max(0, Math.round(input.priceUsdMicros));
    const extraAiPrice = extraAiToolId
      ? Math.max(
          0,
          Math.round(TOOL_PRICING_BY_ID[extraAiToolId]?.priceUsdMicros ?? 0),
        )
      : 0;
    const totalMonthlyIncrement = basePrice + extraAiPrice;
    const effectiveAiTool = Boolean(input.isAiTool) || isProAiTool(input.toolId);
    const dailyAiIncrement = extraAiToolId
      ? extraAiPrice
      : effectiveAiTool
        ? basePrice
        : 0;
    const monthlyBudgetMicros = resolveProMonthlyBudgetMicros();
    const dailyAiBudgetMicros = resolveProDailyAiBudgetMicros();

    const isBusyError = (err: unknown): boolean => {
      const code = (err as { code?: unknown } | null)?.code;
      const msg = err instanceof Error ? err.message : String(err);
      return (
        code === 'SQLITE_BUSY' || /SQLITE_BUSY|database is locked/i.test(msg)
      );
    };

    let capError: { code: 'PRO_FAIR_USE_LIMIT'; error: string } | null = null;
    let txExhausted = false;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      let tx: Awaited<ReturnType<typeof raw.transaction>>;
      try {
        tx = await raw.transaction('write');
      } catch (err) {
        if (isBusyError(err) && attempt < 11) {
          await new Promise((r) =>
            setTimeout(r, 10 + attempt * 10 + Math.floor(Math.random() * 15)),
          );
          continue;
        }
        throw err;
      }

      try {
        // Expire abandoned reservations so timed-out requests never lock quota permanently
        await tx.execute({
          sql: `
            UPDATE gateway_call_logs
            SET status = 'error',
                billing_mode = 'miss_free',
                error_message = 'Stale reservation expired'
            WHERE workspace_id = ?
              AND billing_mode = 'pro_included'
              AND status = 'reserved'
              AND created_at < ?;
          `,
          args: [ws.id, reservationCutoffIso],
        });

        const existing = await tx.execute({
          sql: `
            SELECT tool_id, created_at
            FROM gateway_call_logs
            WHERE workspace_id = ?
              AND billing_mode = 'pro_included'
              AND (status = 'ok' OR (status = 'reserved' AND created_at >= ?))
              AND created_at >= ?;
          `,
          args: [ws.id, reservationCutoffIso, periodStartIso],
        });

        let monthlyUsedMicros = 0;
        let dailyAiUsedMicros = 0;
        for (const r of existing.rows) {
          const loggedToolId = String(r.tool_id ?? '');
          const loggedAt = String(r.created_at ?? '');
          const imputed = TOOL_PRICING_BY_ID[loggedToolId]?.priceUsdMicros ?? 0;
          monthlyUsedMicros += imputed;
          if (loggedAt >= todayStartIso && isProAiTool(loggedToolId)) {
            dailyAiUsedMicros += imputed;
          }
        }

        if (monthlyUsedMicros + totalMonthlyIncrement > monthlyBudgetMicros) {
          await tx.rollback();
          capError = {
            code: 'PRO_FAIR_USE_LIMIT',
            error: `Creator Pro monthly fair-use budget reached (${microsToCredits(monthlyUsedMicros).toLocaleString('en-US')} / ${microsToCredits(monthlyBudgetMicros).toLocaleString('en-US')} credits this month; resets on the 1st at 00:00 UTC). Add a personal BYOK key in Account -> Developer API for AI tools, or top up prepaid Creator Credits for overage.`,
          };
          break;
        }

        if (
          dailyAiIncrement > 0 &&
          dailyAiUsedMicros + dailyAiIncrement > dailyAiBudgetMicros
        ) {
          await tx.rollback();
          capError = {
            code: 'PRO_FAIR_USE_LIMIT',
            error: `Creator Pro daily AI fair-use limit reached (${microsToCredits(dailyAiUsedMicros).toLocaleString('en-US')} / ${microsToCredits(dailyAiBudgetMicros).toLocaleString('en-US')} AI credits today; resets at 00:00 UTC). Add a personal BYOK key in Account -> Developer API, or top up prepaid Creator Credits for overage.`,
          };
          break;
        }

        const ins = await tx.execute({
          sql: `
            INSERT INTO gateway_call_logs
              (workspace_id, api_key_id, tool_id, transport, status, billing_mode, cost_micros, latency_ms, cache_hit, error_message, created_at)
            VALUES (?, NULL, ?, 'web', 'reserved', 'pro_included', 0, 0, 0, NULL, ?);
          `,
          args: [ws.id, input.toolId, nowIso],
        });

        let extraLogId: number | undefined;
        if (extraAiToolId) {
          const extraIns = await tx.execute({
            sql: `
              INSERT INTO gateway_call_logs
                (workspace_id, api_key_id, tool_id, transport, status, billing_mode, cost_micros, latency_ms, cache_hit, error_message, created_at)
              VALUES (?, NULL, ?, 'web', 'reserved', 'pro_included', 0, 0, 0, NULL, ?);
            `,
            args: [ws.id, extraAiToolId, nowIso],
          });
          extraLogId = Number(extraIns.lastInsertRowid);
        }

        await tx.commit();

        return {
          ok: true,
          reservation: {
            billingMode: 'pro_included',
            costMicros: 0,
            workspace: ws,
            toolId: input.toolId,
            proReservationLogId: Number(ins.lastInsertRowid),
            ...(extraLogId !== undefined
              ? { proExtraReservationLogId: extraLogId }
              : {}),
          },
        };
      } catch (err) {
        await tx.rollback().catch(() => {});
        if (isBusyError(err) && attempt < 11) {
          await new Promise((r) =>
            setTimeout(r, 10 + attempt * 10 + Math.floor(Math.random() * 15)),
          );
          continue;
        }
        throw err;
      }
    }

    if (capError) {
      // Allow capped Pro users to spend prepaid Creator Credits without touching starter trial slots
      if (totalMonthlyIncrement > 0) {
        const freshWs = await getWorkspace(ws.id);
        if (freshWs.balanceMicros >= totalMonthlyIncrement) {
          const todaySpendMicros = await getTodaySpendMicros(ws.id);
          if (
            todaySpendMicros + totalMonthlyIncrement >
            freshWs.dailySpendCapMicros
          ) {
            return {
              ok: false,
              status: 429,
              code: 'DAILY_SPEND_CAP_EXCEEDED',
              error: `Creator Pro fair-use limit reached and prepaid credit fallback is blocked by your daily spend cap (${formatMicroUsd(todaySpendMicros)} / ${formatMicroUsd(freshWs.dailySpendCapMicros)}). Adjust your daily spend cap in Account settings.`,
            };
          }
          const debitRes = await raw.execute({
            sql: `
              UPDATE gateway_workspaces
              SET balance_micros = balance_micros - ?,
                  updated_at = ?
              WHERE id = ? AND balance_micros >= ?
              RETURNING *;
            `,
            args: [totalMonthlyIncrement, nowIso, ws.id, totalMonthlyIncrement],
          });
          if (debitRes.rows[0]) {
            return {
              ok: true,
              reservation: {
                billingMode: 'credit_charged',
                costMicros: totalMonthlyIncrement,
                workspace: mapRawWorkspaceRow(
                  debitRes.rows[0] as Record<string, unknown>,
                ),
                toolId: input.toolId,
                ledgerCommitted: false,
              },
            };
          }
        }
      }

      return {
        ok: false,
        status: 429,
        code: capError.code,
        error: capError.error,
      };
    }

    txExhausted = true;
    if (txExhausted) {
      return {
        ok: false,
        status: 429,
        code: 'PRO_FAIR_USE_LIMIT',
        error:
          'Too many simultaneous Creator Pro requests are being processed. Please retry in a moment.',
      };
    }
  }

  const raw = getRawLibsqlClient();
  const now = new Date().toISOString();

  if (input.allowFreeQuota && FREE_AUDIT_TOOL_IDS.has(input.toolId)) {
    const auditRes = await raw.execute({
      sql: `
        UPDATE gateway_workspaces
        SET free_audits_used = free_audits_used + 1,
            updated_at = ?
        WHERE id = ? AND free_audits_used < free_audits_limit
        RETURNING *;
      `,
      args: [now, ws.id],
    });
    if (auditRes.rows[0]) {
      return {
        ok: true,
        reservation: {
          billingMode: 'free_audit',
          costMicros: 0,
          workspace: mapRawWorkspaceRow(
            auditRes.rows[0] as Record<string, unknown>,
          ),
          toolId: input.toolId,
        },
      };
    }
  }

  if (input.allowFreeQuota && FREE_TRIAL_TOOL_IDS.has(input.toolId)) {
    const trialRes = await raw.execute({
      sql: `
        UPDATE gateway_workspaces
        SET free_trials_used = free_trials_used + 1,
            updated_at = ?
        WHERE id = ? AND free_trials_used < free_trials_limit
        RETURNING *;
      `,
      args: [now, ws.id],
    });
    if (trialRes.rows[0]) {
      return {
        ok: true,
        reservation: {
          billingMode: 'free_trial',
          costMicros: 0,
          workspace: mapRawWorkspaceRow(
            trialRes.rows[0] as Record<string, unknown>,
          ),
          toolId: input.toolId,
        },
      };
    }
  }

  const price = Math.max(0, Math.round(input.priceUsdMicros));
  const todaySpendMicros = await getTodaySpendMicros(ws.id);
  if (todaySpendMicros + price > ws.dailySpendCapMicros) {
    return {
      ok: false,
      status: 429,
      code: 'DAILY_SPEND_CAP_EXCEEDED',
      error: `Daily spend cap reached (${formatMicroUsd(todaySpendMicros)} / ${formatMicroUsd(ws.dailySpendCapMicros)}). Adjust your cap in Account settings.`,
    };
  }

  const debitRes = await raw.execute({
    sql: `
      UPDATE gateway_workspaces
      SET balance_micros = balance_micros - ?,
          updated_at = ?
      WHERE id = ? AND balance_micros >= ?
      RETURNING *;
    `,
    args: [price, now, ws.id, price],
  });

  if (debitRes.rows[0]) {
    return {
      ok: true,
      reservation: {
        billingMode: 'credit_charged',
        costMicros: price,
        workspace: mapRawWorkspaceRow(
          debitRes.rows[0] as Record<string, unknown>,
        ),
        toolId: input.toolId,
        ledgerCommitted: false,
      },
    };
  }

  ws = await getWorkspace(ws.id);
  if (
    FREE_AUDIT_TOOL_IDS.has(input.toolId) &&
    (ws.freeAuditsLimit > 0 || ws.plan === 'free_trial')
  ) {
    return {
      ok: false,
      status: 402,
      code: 'FREE_AUDIT_EXHAUSTED',
      error:
        'Your 1 lifetime free YPP Safety Audit has been used. Add Creator Credits or upgrade to Creator Pro to continue.',
    };
  }

  if (
    FREE_TRIAL_TOOL_IDS.has(input.toolId) &&
    (ws.freeTrialsLimit > 0 || ws.plan === 'free_trial')
  ) {
    return {
      ok: false,
      status: 402,
      code: 'TRIAL_EXHAUSTED',
      error:
        'Your 3 lifetime free searches have been used. Add Creator Credits or upgrade to Creator Pro to continue.',
    };
  }

  return {
    ok: false,
    status: 402,
    code: 'INSUFFICIENT_CREDITS',
    error: `Insufficient credits: balance ${formatMicroUsd(ws.balanceMicros)} < tool cost ${formatMicroUsd(price)}. Add credits or upgrade to Creator Pro.`,
  };
}

export async function refundWorkspaceReservation(
  reservation: ReservedExecutionHandle,
): Promise<GatewayWorkspaceRecord> {
  await ensureCloudDbReady();
  const raw = getRawLibsqlClient();
  const now = new Date().toISOString();

  if (reservation.billingMode === 'free_audit') {
    const res = await raw.execute({
      sql: `
        UPDATE gateway_workspaces
        SET free_audits_used = MAX(0, free_audits_used - 1),
            updated_at = ?
        WHERE id = ?
        RETURNING *;
      `,
      args: [now, reservation.workspace.id],
    });
    return res.rows[0]
      ? mapRawWorkspaceRow(res.rows[0] as Record<string, unknown>)
      : getWorkspace(reservation.workspace.id);
  }

  if (reservation.billingMode === 'free_trial') {
    const res = await raw.execute({
      sql: `
        UPDATE gateway_workspaces
        SET free_trials_used = MAX(0, free_trials_used - 1),
            updated_at = ?
        WHERE id = ?
        RETURNING *;
      `,
      args: [now, reservation.workspace.id],
    });
    return res.rows[0]
      ? mapRawWorkspaceRow(res.rows[0] as Record<string, unknown>)
      : getWorkspace(reservation.workspace.id);
  }

  if (
    reservation.billingMode === 'credit_charged' &&
    reservation.costMicros > 0
  ) {
    const res = await raw.execute({
      sql: `
        UPDATE gateway_workspaces
        SET balance_micros = balance_micros + ?,
            updated_at = ?
        WHERE id = ?
        RETURNING *;
      `,
      args: [reservation.costMicros, now, reservation.workspace.id],
    });
    const updated = res.rows[0]
      ? mapRawWorkspaceRow(res.rows[0] as Record<string, unknown>)
      : await getWorkspace(reservation.workspace.id);

    if (reservation.ledgerCommitted) {
      const db = await ensureCloudDbReady();
      await db.insert(gatewayCreditLedger).values({
        workspaceId: reservation.workspace.id,
        entryType: 'refund',
        amountMicros: reservation.costMicros,
        balanceAfterMicros: updated.balanceMicros,
        toolId: reservation.toolId ?? null,
        referenceId: null,
        description: 'Refunded failed or miss execution',
        createdAt: now,
      });
    }
    return updated;
  }

  if (reservation.proExtraReservationLogId) {
    await raw.execute({
      sql: `DELETE FROM gateway_call_logs WHERE id = ? AND status = 'reserved';`,
      args: [reservation.proExtraReservationLogId],
    });
  }

  if (reservation.proReservationLogId) {
    // Release fair-use slot immediately without deleting the row so recordToolCallLog can finalize status/latency/error
    await raw.execute({
      sql: `
        UPDATE gateway_call_logs
        SET status = 'error',
            billing_mode = 'miss_free',
            error_message = COALESCE(error_message, 'Refunded reserved execution')
        WHERE id = ? AND status = 'reserved';
      `,
      args: [reservation.proReservationLogId],
    });
    return getWorkspace(reservation.workspace.id);
  }

  return getWorkspace(reservation.workspace.id);
}

export async function commitWorkspaceCreditLedger(
  reservation: ReservedExecutionHandle,
  description: string,
): Promise<void> {
  if (
    reservation.billingMode !== 'credit_charged' ||
    reservation.costMicros <= 0 ||
    reservation.ledgerCommitted
  ) {
    return;
  }

  const db = await ensureCloudDbReady();
  const now = new Date().toISOString();
  await db.insert(gatewayCreditLedger).values({
    workspaceId: reservation.workspace.id,
    entryType: 'tool_charge',
    amountMicros: -reservation.costMicros,
    balanceAfterMicros: reservation.workspace.balanceMicros,
    toolId: reservation.toolId ?? null,
    referenceId: null,
    description,
    createdAt: now,
  });
  reservation.ledgerCommitted = true;
}

export async function getTodaySpendMicros(
  workspaceId = DEFAULT_WORKSPACE_ID,
  now = new Date(),
): Promise<number> {
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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
  reservationLogId?: number;
  extraReservationLogId?: number;
}): Promise<void> {
  const db = await ensureCloudDbReady();
  const normalizedCost = Math.max(0, Math.round(input.costMicros));
  const normalizedLatency = Math.max(0, Math.round(input.latencyMs));

  if (input.extraReservationLogId) {
    if (input.status === 'ok') {
      await db
        .update(gatewayCallLogs)
        .set({
          apiKeyId: input.apiKeyId,
          transport: input.transport,
          status: 'ok',
          billingMode: input.billingMode,
          costMicros: 0,
          latencyMs: normalizedLatency,
          cacheHit: input.cacheHit ? 1 : 0,
          errorMessage: null,
        })
        .where(eq(gatewayCallLogs.id, input.extraReservationLogId));
    } else {
      const raw = getRawLibsqlClient();
      await raw.execute({
        sql: `DELETE FROM gateway_call_logs WHERE id = ? AND status = 'reserved';`,
        args: [input.extraReservationLogId],
      });
    }
  }

  if (input.reservationLogId) {
    const updated = await db
      .update(gatewayCallLogs)
      .set({
        apiKeyId: input.apiKeyId,
        toolId: input.toolId,
        transport: input.transport,
        status: input.status,
        billingMode: input.billingMode,
        costMicros: normalizedCost,
        latencyMs: normalizedLatency,
        cacheHit: input.cacheHit ? 1 : 0,
        errorMessage: input.errorMessage ?? null,
      })
      .where(eq(gatewayCallLogs.id, input.reservationLogId))
      .returning({ id: gatewayCallLogs.id });
    if (updated.length > 0) {
      return;
    }
  }

  await db.insert(gatewayCallLogs).values({
    workspaceId: input.workspaceId,
    apiKeyId: input.apiKeyId,
    toolId: input.toolId,
    transport: input.transport,
    status: input.status,
    billingMode: input.billingMode,
    costMicros: normalizedCost,
    latencyMs: normalizedLatency,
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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
  const db = await ensureCloudDbReady();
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

export async function getProFairUseStatus(
  workspaceId: string,
  now = new Date(),
): Promise<ProFairUseStatus> {
  const ws = await ensureWorkspace(workspaceId);
  const db = await ensureCloudDbReady();

  const isPro =
    ws.plan === 'pro' &&
    Boolean(ws.proExpiresAt) &&
    !Number.isNaN(Date.parse(ws.proExpiresAt!)) &&
    Date.parse(ws.proExpiresAt!) > now.getTime();

  const periodStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
  ).toISOString();
  const reservationCutoffIso = new Date(
    now.getTime() - PRO_RESERVATION_STALE_MS,
  ).toISOString();
  const todayStartIso = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;

  const rows = await db
    .select({
      toolId: gatewayCallLogs.toolId,
      createdAt: gatewayCallLogs.createdAt,
    })
    .from(gatewayCallLogs)
    .where(
      and(
        eq(gatewayCallLogs.workspaceId, ws.id),
        or(
          eq(gatewayCallLogs.status, 'ok'),
          and(
            eq(gatewayCallLogs.status, 'reserved'),
            gte(gatewayCallLogs.createdAt, reservationCutoffIso),
          ),
        ),
        eq(gatewayCallLogs.billingMode, 'pro_included'),
        gte(gatewayCallLogs.createdAt, periodStartIso),
      ),
    );

  let monthlyUsedMicros = 0;
  let dailyAiUsedMicros = 0;

  for (const row of rows) {
    const imputedMicros = TOOL_PRICING_BY_ID[row.toolId]?.priceUsdMicros ?? 0;
    monthlyUsedMicros += imputedMicros;
    if (row.createdAt >= todayStartIso && isProAiTool(row.toolId)) {
      dailyAiUsedMicros += imputedMicros;
    }
  }

  const monthlyBudgetCredits = microsToCredits(resolveProMonthlyBudgetMicros());
  const monthlyUsedCredits = microsToCredits(monthlyUsedMicros);
  const monthlyRemainingCredits = Math.max(
    0,
    monthlyBudgetCredits - monthlyUsedCredits,
  );
  const dailyAiBudgetCredits = microsToCredits(resolveProDailyAiBudgetMicros());
  const dailyAiUsedCredits = microsToCredits(dailyAiUsedMicros);

  return {
    isPro,
    monthlyBudgetCredits,
    monthlyUsedCredits,
    monthlyRemainingCredits,
    dailyAiBudgetCredits,
    dailyAiUsedCredits,
    periodStartIso,
  };
}

export async function getUsageAnalyticsSummary(
  workspaceId: string,
  windowDays = 30,
  now = new Date(),
): Promise<UsageAnalyticsSummary> {
  const ws = await ensureWorkspace(workspaceId);
  const db = await ensureCloudDbReady();

  const clampedDays = Math.max(1, Math.min(365, Math.round(windowDays || 30)));
  const windowStartIso = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - (clampedDays - 1),
      0,
      0,
      0,
      0,
    ),
  ).toISOString();

  const [rows, proFairUse] = await Promise.all([
    db
      .select({
        toolId: gatewayCallLogs.toolId,
        status: gatewayCallLogs.status,
        billingMode: gatewayCallLogs.billingMode,
        costMicros: gatewayCallLogs.costMicros,
        latencyMs: gatewayCallLogs.latencyMs,
        createdAt: gatewayCallLogs.createdAt,
      })
      .from(gatewayCallLogs)
      .where(
        and(
          eq(gatewayCallLogs.workspaceId, ws.id),
          gte(gatewayCallLogs.createdAt, windowStartIso),
        ),
      ),
    getProFairUseStatus(ws.id, now),
  ]);

  let totalCalls = 0;
  let totalSuccess = 0;
  let totalCreditsMicros = 0;
  let totalLatencyMs = 0;

  const dailyMap = new Map<
    string,
    { calls: number; creditsMicros: number; errors: number }
  >();
  const toolMap = new Map<
    string,
    {
      calls: number;
      successCalls: number;
      errorCalls: number;
      creditsMicros: number;
      totalLatencyMs: number;
    }
  >();

  for (const row of rows) {
    if (row.status === 'reserved') continue;
    totalCalls += 1;
    const isSuccess = row.status === 'ok' || row.status === 'miss';
    const isError = row.status === 'error' || row.status === 'denied';
    if (isSuccess) totalSuccess += 1;

    const imputedProMicros =
      row.status === 'ok' && row.billingMode === 'pro_included'
        ? (TOOL_PRICING_BY_ID[row.toolId]?.priceUsdMicros ?? 0)
        : 0;
    const effectiveMicros = Math.max(0, row.costMicros) + imputedProMicros;
    totalCreditsMicros += effectiveMicros;
    totalLatencyMs += Math.max(0, row.latencyMs);

    const dayKey = row.createdAt.slice(0, 10);
    const dayEntry = dailyMap.get(dayKey) ?? {
      calls: 0,
      creditsMicros: 0,
      errors: 0,
    };
    dayEntry.calls += 1;
    dayEntry.creditsMicros += effectiveMicros;
    if (isError) dayEntry.errors += 1;
    dailyMap.set(dayKey, dayEntry);

    const toolEntry = toolMap.get(row.toolId) ?? {
      calls: 0,
      successCalls: 0,
      errorCalls: 0,
      creditsMicros: 0,
      totalLatencyMs: 0,
    };
    toolEntry.calls += 1;
    if (isSuccess) toolEntry.successCalls += 1;
    if (isError) toolEntry.errorCalls += 1;
    toolEntry.creditsMicros += effectiveMicros;
    toolEntry.totalLatencyMs += Math.max(0, row.latencyMs);
    toolMap.set(row.toolId, toolEntry);
  }

  const daily: UsageDailyPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entry]) => ({
      date,
      calls: entry.calls,
      creditsUsed: microsToCredits(entry.creditsMicros),
      errors: entry.errors,
    }));

  const byTool: UsageToolBreakdownRow[] = Array.from(toolMap.entries())
    .map(([toolId, entry]) => ({
      toolId,
      calls: entry.calls,
      successCalls: entry.successCalls,
      errorCalls: entry.errorCalls,
      creditsUsed: microsToCredits(entry.creditsMicros),
      avgLatencyMs:
        entry.calls > 0 ? Math.round(entry.totalLatencyMs / entry.calls) : 0,
    }))
    .sort(
      (a, b) =>
        b.calls - a.calls ||
        b.creditsUsed - a.creditsUsed ||
        a.toolId.localeCompare(b.toolId),
    );

  return {
    windowDays: clampedDays,
    totalCalls,
    successRatePct:
      totalCalls > 0 ? Math.round((totalSuccess / totalCalls) * 100) : 100,
    totalCreditsUsed: microsToCredits(totalCreditsMicros),
    avgLatencyMs: totalCalls > 0 ? Math.round(totalLatencyMs / totalCalls) : 0,
    daily,
    byTool,
    proFairUse,
  };
}

export async function deleteUserAccountAndWorkspace(
  workspaceId: string,
  userId: string | null,
): Promise<{ deleted: boolean }> {
  await ensureCloudDbReady();
  const raw = getRawLibsqlClient();
  const tx = await raw.transaction('write');

  try {
    const workspaceTables = [
      'gateway_api_keys',
      'gateway_byok_vault',
      'gateway_credit_ledger',
      'gateway_call_logs',
      'youtube_connections',
      'creator_versions',
      'creator_records',
      'creator_reports',
      'creator_schedule',
      'saved_outliers',
      'watchlist_channels',
      'ai_analyses',
      'published_audit_reports',
      'portfolio_monitors',
      'audit_runs',
    ] as const;

    for (const tableName of workspaceTables) {
      await tx.execute({
        sql: `DELETE FROM ${tableName} WHERE workspace_id = ?;`,
        args: [workspaceId],
      });
    }

    const wsDelete = await tx.execute({
      sql: 'DELETE FROM gateway_workspaces WHERE id = ?;',
      args: [workspaceId],
    });

    let userRowsAffected = 0;
    const trimmedUserId = userId?.trim() || null;
    if (trimmedUserId) {
      await tx.execute({
        sql: 'DELETE FROM session WHERE user_id = ?;',
        args: [trimmedUserId],
      });
      await tx.execute({
        sql: 'DELETE FROM account WHERE user_id = ?;',
        args: [trimmedUserId],
      });
      const userDelete = await tx.execute({
        sql: 'DELETE FROM user WHERE id = ?;',
        args: [trimmedUserId],
      });
      userRowsAffected = Number(userDelete.rowsAffected ?? 0);
    }

    await tx.commit();
    return {
      deleted: Number(wsDelete.rowsAffected ?? 0) > 0 || userRowsAffected > 0,
    };
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  }
}
