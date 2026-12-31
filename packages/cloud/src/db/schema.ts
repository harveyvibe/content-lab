import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export { account, session, user, verification } from './auth-schema.js';

export const gatewayWorkspaces = sqliteTable(
  'gateway_workspaces',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id'),
    name: text('name').notNull(),
    plan: text('plan').notNull().default('free_trial'),
    balanceMicros: integer('balance_micros').notNull().default(0),
    dailySpendCapMicros: integer('daily_spend_cap_micros')
      .notNull()
      .default(5_000_000),
    freeAuditsLimit: integer('free_audits_limit').notNull().default(1),
    freeAuditsUsed: integer('free_audits_used').notNull().default(0),
    freeTrialsLimit: integer('free_trials_limit').notNull().default(3),
    freeTrialsUsed: integer('free_trials_used').notNull().default(0),
    proExpiresAt: text('pro_expires_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_gateway_workspaces_owner_user')
      .on(table.ownerUserId)
      .where(sql`${table.ownerUserId} IS NOT NULL`),
  ],
);

export const gatewayApiKeys = sqliteTable(
  'gateway_api_keys',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    scopesJson: text('scopes_json').notNull().default('["*"]'),
    lastUsedAt: text('last_used_at'),
    revokedAt: text('revoked_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_gateway_api_keys_workspace').on(table.workspaceId)],
);

export const gatewayByokVault = sqliteTable(
  'gateway_byok_vault',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull(),
    provider: text('provider').notNull(),
    encryptedSecret: text('encrypted_secret').notNull(),
    iv: text('iv').notNull(),
    authTag: text('auth_tag').notNull(),
    maskedPreview: text('masked_preview').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_gateway_byok_workspace_provider').on(
      table.workspaceId,
      table.provider,
    ),
  ],
);

export const gatewayCreditLedger = sqliteTable(
  'gateway_credit_ledger',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull(),
    entryType: text('entry_type').notNull(),
    amountMicros: integer('amount_micros').notNull(),
    balanceAfterMicros: integer('balance_after_micros').notNull(),
    toolId: text('tool_id'),
    referenceId: text('reference_id'),
    description: text('description').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_gateway_ledger_workspace_created').on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const gatewayCallLogs = sqliteTable(
  'gateway_call_logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull(),
    apiKeyId: text('api_key_id'),
    toolId: text('tool_id').notNull(),
    transport: text('transport').notNull(),
    status: text('status').notNull(),
    billingMode: text('billing_mode').notNull(),
    costMicros: integer('cost_micros').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    cacheHit: integer('cache_hit').notNull().default(0),
    errorMessage: text('error_message'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_gateway_logs_workspace_created').on(
      table.workspaceId,
      table.createdAt,
    ),
    index('idx_gateway_logs_tool').on(table.toolId),
  ],
);

export const trialIpClaims = sqliteTable('trial_ip_claims', {
  ipHash: text('ip_hash').primaryKey(),
  accountsGranted: integer('accounts_granted').notNull().default(0),
  firstSeenAt: text('first_seen_at').notNull(),
  lastSeenAt: text('last_seen_at').notNull(),
});

export const rateLimitBuckets = sqliteTable('rate_limit_buckets', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetAtMs: integer('reset_at_ms').notNull(),
});

export const youtubeConnections = sqliteTable(
  'youtube_connections',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull(),
    channelId: text('channel_id').notNull(),
    channelTitle: text('channel_title').notNull(),
    channelHandle: text('channel_handle'),
    channelAvatarUrl: text('channel_avatar_url'),
    subscriberCount: integer('subscriber_count'),
    encryptedAccessToken: text('encrypted_access_token').notNull(),
    accessIv: text('access_iv').notNull(),
    accessAuthTag: text('access_auth_tag').notNull(),
    encryptedRefreshToken: text('encrypted_refresh_token'),
    refreshIv: text('refresh_iv'),
    refreshAuthTag: text('refresh_auth_tag'),
    tokenExpiresAt: text('token_expires_at'),
    scopesJson: text('scopes_json').notNull().default('[]'),
    status: text('status').notNull().default('connected'),
    lastSyncedAt: text('last_synced_at'),
    connectedAt: text('connected_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_youtube_connections_workspace').on(table.workspaceId),
  ],
);
