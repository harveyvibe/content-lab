import { creatorStatements } from '../creator/schema.js';
import { type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import {
  configureDatabase,
  coreSchema,
  ensureDbReady,
  getRawLibsqlClient,
  getTableColumns,
  resetDbForTesting,
  setYouTubeFetch,
} from '@content-lab/core';
import { resolveCloudDatabaseConfig } from '../config/runtime.js';
import { proxiedFetch } from '../youtube/proxy.js';
import * as cloudSchema from './schema.js';

export const fullCloudSchema = {
  ...coreSchema,
  ...cloudSchema,
};

export type CloudDb = LibSQLDatabase<typeof fullCloudSchema>;

export const CLOUD_INIT_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS gateway_workspaces (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT,
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free_trial',
    balance_micros INTEGER NOT NULL DEFAULT 0,
    daily_spend_cap_micros INTEGER NOT NULL DEFAULT 5000000,
    free_audits_limit INTEGER NOT NULL DEFAULT 1,
    free_audits_used INTEGER NOT NULL DEFAULT 0,
    free_trials_limit INTEGER NOT NULL DEFAULT 3,
    free_trials_used INTEGER NOT NULL DEFAULT 0,
    pro_expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS gateway_api_keys (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes_json TEXT NOT NULL DEFAULT '["*"]',
    last_used_at TEXT,
    revoked_at TEXT,
    created_at TEXT NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_gateway_api_keys_workspace ON gateway_api_keys(workspace_id);',
  `CREATE TABLE IF NOT EXISTS gateway_byok_vault (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    encrypted_secret TEXT NOT NULL,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    masked_preview TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_gateway_byok_workspace_provider ON gateway_byok_vault(workspace_id, provider);',
  `CREATE TABLE IF NOT EXISTS gateway_credit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL,
    entry_type TEXT NOT NULL,
    amount_micros INTEGER NOT NULL,
    balance_after_micros INTEGER NOT NULL,
    tool_id TEXT,
    reference_id TEXT,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_gateway_ledger_workspace_created ON gateway_credit_ledger(workspace_id, created_at);',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_gateway_ledger_reference ON gateway_credit_ledger(reference_id) WHERE reference_id IS NOT NULL;',
  `CREATE TABLE IF NOT EXISTS gateway_call_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL,
    api_key_id TEXT,
    tool_id TEXT NOT NULL,
    transport TEXT NOT NULL,
    status TEXT NOT NULL,
    billing_mode TEXT NOT NULL,
    cost_micros INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    cache_hit INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TEXT NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_gateway_logs_workspace_created ON gateway_call_logs(workspace_id, created_at);',
  'CREATE INDEX IF NOT EXISTS idx_gateway_logs_tool ON gateway_call_logs(tool_id);',
  `CREATE TABLE IF NOT EXISTS trial_ip_claims (
    ip_hash TEXT PRIMARY KEY,
    accounts_granted INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS rate_limit_buckets (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at_ms INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS user (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    email_verified INTEGER NOT NULL DEFAULT 0,
    image TEXT,
    created_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer))
  );`,
  `CREATE TABLE IF NOT EXISTS session (
    id TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)),
    ip_address TEXT,
    user_agent TEXT,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
  );`,
  `CREATE TABLE IF NOT EXISTS account (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    access_token TEXT,
    refresh_token TEXT,
    id_token TEXT,
    access_token_expires_at INTEGER,
    refresh_token_expires_at INTEGER,
    scope TEXT,
    password TEXT,
    created_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer))
  );`,
  `CREATE TABLE IF NOT EXISTS youtube_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_title TEXT NOT NULL,
    channel_handle TEXT,
    channel_avatar_url TEXT,
    subscriber_count INTEGER,
    encrypted_access_token TEXT NOT NULL,
    access_iv TEXT NOT NULL,
    access_auth_tag TEXT NOT NULL,
    encrypted_refresh_token TEXT,
    refresh_iv TEXT,
    refresh_auth_tag TEXT,
    token_expires_at TEXT,
    scopes_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'connected',
    last_synced_at TEXT,
    connected_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_connections_workspace ON youtube_connections(workspace_id);',
  ...creatorStatements,
  `CREATE TABLE IF NOT EXISTS verification (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer))
  );`,
];

export const CLOUD_POST_MIGRATION_STATEMENTS: string[] = [
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_gateway_workspaces_owner_user ON gateway_workspaces(owner_user_id) WHERE owner_user_id IS NOT NULL;',
  'CREATE INDEX IF NOT EXISTS session_userId_idx ON session(user_id);',
  'CREATE INDEX IF NOT EXISTS account_userId_idx ON account(user_id);',
  'CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification(identifier);',
];

export async function runCloudSchemaMigrations(client: Client): Promise<void> {
  const wsCols = await getTableColumns(client, 'gateway_workspaces');
  if (wsCols.size > 0) {
    const missingWsCols: Array<[string, string]> = [
      ['owner_user_id', 'TEXT'],
      ['free_audits_limit', 'INTEGER NOT NULL DEFAULT 1'],
      ['free_audits_used', 'INTEGER NOT NULL DEFAULT 0'],
      ['free_trials_limit', 'INTEGER NOT NULL DEFAULT 3'],
      ['free_trials_used', 'INTEGER NOT NULL DEFAULT 0'],
      ['pro_expires_at', 'TEXT'],
    ];
    for (const [colName, colDef] of missingWsCols) {
      if (!wsCols.has(colName)) {
        await client.execute(
          `ALTER TABLE gateway_workspaces ADD COLUMN ${colName} ${colDef};`,
        );
      }
    }
  }
}

let cloudRuntimeInitialized = false;
let cachedCloudClient: Client | null = null;
let cachedCloudDb: CloudDb | null = null;

export function initCloudRuntime(options?: {
  force?: boolean;
  createClient?: (cfg: ReturnType<typeof resolveCloudDatabaseConfig>) => Client;
}): void {
  if (cloudRuntimeInitialized && !options?.force) {
    return;
  }
  configureDatabase({
    resolveConfig: () => resolveCloudDatabaseConfig(),
    ...(options?.createClient ? { createClient: options.createClient } : {}),
    extraInitStatements: CLOUD_INIT_STATEMENTS,
    extraPostMigrationStatements: CLOUD_POST_MIGRATION_STATEMENTS,
    extraMigrations: [runCloudSchemaMigrations],
  });
  setYouTubeFetch(proxiedFetch);
  cloudRuntimeInitialized = true;
  cachedCloudClient = null;
  cachedCloudDb = null;
}

export function getCloudDb(): CloudDb {
  initCloudRuntime();
  const rawClient = getRawLibsqlClient();
  if (!cachedCloudDb || cachedCloudClient !== rawClient) {
    cachedCloudClient = rawClient;
    cachedCloudDb = drizzle(rawClient, { schema: fullCloudSchema });
  }
  return cachedCloudDb;
}

export async function ensureCloudDbReady(): Promise<CloudDb> {
  initCloudRuntime();
  await ensureDbReady();
  return getCloudDb();
}

export function resetCloudDbForTesting(): void {
  cachedCloudClient = null;
  cachedCloudDb = null;
  resetDbForTesting();
}
