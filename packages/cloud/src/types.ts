import type {
  AiProviderId,
  ToolCategory,
  ToolParameterDoc,
  ToolProviderKey,
} from '@content-lab/core/client';

export type GatewayBillingMode =
  | 'free'
  | 'local_free'
  | 'byok_free'
  | 'free_audit'
  | 'free_trial'
  | 'pro_included'
  | 'credit_charged'
  | 'miss_free'
  | 'denied';

export type CheckoutPackId = 'pack_5' | 'pack_20' | 'pack_50' | 'pro_monthly';

export type GatewayTransport = 'rest' | 'mcp_http' | 'mcp_stdio' | 'cli' | 'web';

export type ByokVaultProvider = ToolProviderKey;

export interface ToolTelemetrySummary {
  totalCalls: number;
  successCalls: number;
  missCalls: number;
  errorCalls: number;
  successRatePct: number;
  avgLatencyMs: number;
}

export interface CloudToolCatalogPublicEntry {
  id: string;
  mcpName: string;
  name: string;
  category: ToolCategory;
  description: string;
  priceUsdMicros: number;
  priceDisplay: string;
  credits: number;
  byokFree: boolean;
  byokProviders: ByokVaultProvider[];
  cacheable: boolean;
  cacheTtlSec: number;
  parameters: ToolParameterDoc[];
  sampleInput: Record<string, unknown>;
  sampleOutput: Record<string, unknown>;
  telemetry: ToolTelemetrySummary;
}

export interface GatewayWorkspaceRecord {
  id: string;
  ownerUserId: string | null;
  name: string;
  plan: string;
  balanceMicros: number;
  dailySpendCapMicros: number;
  freeAuditsLimit: number;
  freeAuditsUsed: number;
  freeTrialsLimit: number;
  freeTrialsUsed: number;
  proExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayApiKeyRecord {
  id: string;
  workspaceId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ByokVaultEntryRecord {
  id: number;
  workspaceId: string;
  provider: ByokVaultProvider;
  maskedPreview: string;
  updatedAt: string;
}

export interface CreditLedgerRecord {
  id: number;
  workspaceId: string;
  entryType: 'starter_grant' | 'topup' | 'tool_charge' | 'refund' | 'adjustment';
  amountMicros: number;
  balanceAfterMicros: number;
  toolId: string | null;
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface GatewayCallLogRecord {
  id: number;
  workspaceId: string;
  apiKeyId: string | null;
  toolId: string;
  transport: GatewayTransport;
  status: 'ok' | 'miss' | 'error' | 'denied';
  billingMode: GatewayBillingMode;
  costMicros: number;
  latencyMs: number;
  cacheHit: boolean;
  errorMessage: string | null;
  createdAt: string;
}

export interface GatewayExecutionMeta {
  toolId: string;
  mcpName: string;
  workspaceId: string;
  billingMode: GatewayBillingMode;
  costMicros: number;
  costCredits: number;
  costUsdDisplay: string;
  balanceMicros: number;
  balanceCredits: number;
  balanceUsdDisplay: string;
  todaySpendMicros: number;
  dailySpendCapMicros: number;
  freeAuditsRemaining: number;
  freeTrialsRemaining: number;
  latencyMs: number;
  cacheHit: boolean;
}

export interface GatewayExecutionResult<T = unknown> {
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  data?: T;
  meta?: GatewayExecutionMeta;
}

export interface ProxyPoolStats {
  enabled: boolean;
  totalProxies: number;
  healthyProxies: number;
  proxies: Array<{
    maskedUrl: string;
    healthy: boolean;
    successCount: number;
    failCount: number;
    cooldownUntil: string | null;
  }>;
}

export interface ManagedAiConfig {
  provider: Exclude<AiProviderId, 'ollama'>;
  model: string;
  apiKey: string;
  baseUrl: string;
}

export interface CreditPackMeta {
  id: CheckoutPackId;
  name: string;
  priceUsd: number;
  credits: number | null;
  micros: number | null;
  interval: 'one_time' | 'monthly';
  tagline: string;
  highlight?: boolean;
}

export interface YouTubeConnectionRecord {
  id: number;
  workspaceId: string;
  channelId: string;
  channelTitle: string;
  channelHandle: string | null;
  channelAvatarUrl: string | null;
  subscriberCount: number | null;
  scopes: string[];
  status: 'connected' | 'reconnect_required';
  lastSyncedAt: string | null;
  connectedAt: string;
  updatedAt: string;
}

export interface ProFairUseStatus {
  isPro: boolean;
  monthlyBudgetCredits: number;
  monthlyUsedCredits: number;
  monthlyRemainingCredits: number;
  dailyAiBudgetCredits: number;
  dailyAiUsedCredits: number;
  periodStartIso: string;
}

export interface UsageDailyPoint {
  date: string;
  calls: number;
  creditsUsed: number;
  errors: number;
}

export interface UsageToolBreakdownRow {
  toolId: string;
  calls: number;
  successCalls: number;
  errorCalls: number;
  creditsUsed: number;
  avgLatencyMs: number;
}

export interface UsageAnalyticsSummary {
  windowDays: number;
  totalCalls: number;
  successRatePct: number;
  totalCreditsUsed: number;
  avgLatencyMs: number;
  daily: UsageDailyPoint[];
  byTool: UsageToolBreakdownRow[];
  proFairUse: ProFairUseStatus;
}
