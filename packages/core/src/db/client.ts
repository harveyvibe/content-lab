import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import {
  resolveDatabaseConfig,
  toLibsqlFileUrl,
} from '../config/runtime.js';
import * as schema from './schema.js';

export type ContentLabDb = LibSQLDatabase<typeof schema>;

let activeClient: Client | null = null;
let activeDb: ContentLabDb | null = null;
let activeClientKey: string | null = null;
let readyPromise: Promise<void> | null = null;

export function resolveDbPath(): string {
  return resolveDatabaseConfig().displayPath;
}

export { toLibsqlFileUrl };

export function getRawLibsqlClient(): Client {
  const cfg = resolveDatabaseConfig();
  const cacheKey = `${cfg.url}|${cfg.authToken ?? ''}`;
  if (activeClient && activeClientKey === cacheKey) {
    return activeClient;
  }

  if (activeClient) {
    activeClient.close();
  }

  if (!cfg.isRemote && !cfg.isMemory) {
    fs.mkdirSync(path.dirname(cfg.displayPath), { recursive: true });
  }

  activeClient = createClient({
    url: cfg.url,
    authToken: cfg.authToken,
  });
  activeDb = drizzle(activeClient, { schema });
  activeClientKey = cacheKey;
  readyPromise = null;
  return activeClient;
}

export function getDb(): ContentLabDb {
  const cfg = resolveDatabaseConfig();
  const cacheKey = `${cfg.url}|${cfg.authToken ?? ''}`;
  if (!activeDb || activeClientKey !== cacheKey) {
    getRawLibsqlClient();
  }
  return activeDb!;
}

const LOCAL_PRAGMAS: string[] = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA busy_timeout = 5000;',
];

const INIT_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    handle TEXT,
    title TEXT NOT NULL,
    description TEXT,
    avatar_url TEXT,
    banner_url TEXT,
    subscriber_count INTEGER,
    total_views INTEGER,
    video_count INTEGER,
    country TEXT,
    median_views_long INTEGER,
    median_views_short INTEGER,
    median_vph_long REAL,
    fetched_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    thumbnail_url TEXT NOT NULL,
    published_at TEXT,
    published_text TEXT,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    is_short INTEGER NOT NULL DEFAULT 0,
    view_count INTEGER NOT NULL DEFAULT 0,
    like_count INTEGER,
    comment_count INTEGER,
    tags_json TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'innertube',
    fetched_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_videos_channel_id ON videos(channel_id);',
  `CREATE TABLE IF NOT EXISTS video_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id TEXT NOT NULL,
    title TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL,
    view_count INTEGER NOT NULL DEFAULT 0,
    like_count INTEGER,
    comment_count INTEGER,
    captured_at TEXT NOT NULL,
    title_changed INTEGER NOT NULL DEFAULT 0,
    thumbnail_changed INTEGER NOT NULL DEFAULT 0
  );`,
  'CREATE INDEX IF NOT EXISTS idx_snapshots_video_id ON video_snapshots(video_id);',
  `CREATE TABLE IF NOT EXISTS saved_outliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    video_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    outlier_score REAL NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    saved_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS watchlist_channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    channel_id TEXT NOT NULL,
    handle TEXT,
    title TEXT NOT NULL,
    avatar_url TEXT,
    niche_tag TEXT,
    added_at TEXT NOT NULL,
    last_checked_at TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS ai_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    video_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS cache_entries (
    key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS published_audit_reports (
    slug TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    channel_id TEXT NOT NULL,
    channel_title TEXT NOT NULL,
    channel_handle TEXT,
    overall_risk_score INTEGER NOT NULL,
    verdict TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_published_reports_channel ON published_audit_reports(channel_id);',
  `CREATE TABLE IF NOT EXISTS portfolio_monitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    name TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_handle TEXT,
    channel_title TEXT NOT NULL,
    avatar_url TEXT,
    last_risk_score INTEGER,
    previous_risk_score INTEGER,
    last_verdict TEXT,
    last_audited_at TEXT,
    created_at TEXT NOT NULL
  );`,
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_portfolio_workspace_channel ON portfolio_monitors(workspace_id, channel_id);',
  `CREATE TABLE IF NOT EXISTS gateway_workspaces (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT,
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free_local',
    balance_micros INTEGER NOT NULL DEFAULT 1000000,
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
  `CREATE TABLE IF NOT EXISTS audit_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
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
  `CREATE TABLE IF NOT EXISTS verification (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(unixepoch('subsecond') * 1000 as integer))
  );`,
];

const POST_MIGRATION_STATEMENTS: string[] = [
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_outliers_workspace_video ON saved_outliers(workspace_id, video_id);',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_watchlist_workspace_channel ON watchlist_channels(workspace_id, channel_id);',
  'CREATE INDEX IF NOT EXISTS idx_ai_analyses_video_id ON ai_analyses(video_id);',
  'CREATE INDEX IF NOT EXISTS idx_ai_analyses_workspace_video ON ai_analyses(workspace_id, video_id);',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_gateway_workspaces_owner_user ON gateway_workspaces(owner_user_id) WHERE owner_user_id IS NOT NULL;',
  'CREATE INDEX IF NOT EXISTS idx_audit_runs_workspace_created ON audit_runs(workspace_id, created_at);',
  'CREATE INDEX IF NOT EXISTS session_userId_idx ON session(user_id);',
  'CREATE INDEX IF NOT EXISTS account_userId_idx ON account(user_id);',
  'CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification(identifier);',
];

async function getTableColumns(
  client: Client,
  tableName: string,
): Promise<Set<string>> {
  const res = await client.execute(`PRAGMA table_info(${tableName});`);
  const cols = new Set<string>();
  for (const row of res.rows) {
    const name = row.name;
    if (typeof name === 'string') {
      cols.add(name);
    }
  }
  return cols;
}

async function runSafeSchemaMigrations(client: Client): Promise<void> {
  const savedCols = await getTableColumns(client, 'saved_outliers');
  if (savedCols.size > 0 && !savedCols.has('workspace_id')) {
    await client.batch(
      [
        `CREATE TABLE saved_outliers_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workspace_id TEXT NOT NULL DEFAULT 'default',
          video_id TEXT NOT NULL,
          channel_id TEXT NOT NULL,
          outlier_score REAL NOT NULL DEFAULT 1,
          notes TEXT NOT NULL DEFAULT '',
          tags_json TEXT NOT NULL DEFAULT '[]',
          saved_at TEXT NOT NULL
        );`,
        `INSERT INTO saved_outliers_new (id, workspace_id, video_id, channel_id, outlier_score, notes, tags_json, saved_at)
          SELECT id, 'default', video_id, channel_id, outlier_score, notes, tags_json, saved_at FROM saved_outliers;`,
        'DROP TABLE saved_outliers;',
        'ALTER TABLE saved_outliers_new RENAME TO saved_outliers;',
      ],
      'write',
    );
  }

  const watchlistCols = await getTableColumns(client, 'watchlist_channels');
  if (
    watchlistCols.size > 0 &&
    (!watchlistCols.has('workspace_id') || !watchlistCols.has('id'))
  ) {
    await client.batch(
      [
        `CREATE TABLE watchlist_channels_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workspace_id TEXT NOT NULL DEFAULT 'default',
          channel_id TEXT NOT NULL,
          handle TEXT,
          title TEXT NOT NULL,
          avatar_url TEXT,
          niche_tag TEXT,
          added_at TEXT NOT NULL,
          last_checked_at TEXT
        );`,
        `INSERT INTO watchlist_channels_new (workspace_id, channel_id, handle, title, avatar_url, niche_tag, added_at, last_checked_at)
          SELECT 'default', channel_id, handle, title, avatar_url, niche_tag, added_at, last_checked_at FROM watchlist_channels;`,
        'DROP TABLE watchlist_channels;',
        'ALTER TABLE watchlist_channels_new RENAME TO watchlist_channels;',
      ],
      'write',
    );
  }

  const aiCols = await getTableColumns(client, 'ai_analyses');
  if (aiCols.size > 0 && !aiCols.has('workspace_id')) {
    await client.execute(
      "ALTER TABLE ai_analyses ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'default';",
    );
  }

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

export async function ensureDbReady(): Promise<ContentLabDb> {
  const cfg = resolveDatabaseConfig();
  const client = getRawLibsqlClient();
  if (!readyPromise) {
    readyPromise = (async () => {
      if (!cfg.isRemote) {
        for (const pragma of LOCAL_PRAGMAS) {
          await client.execute(pragma);
        }
      }
      for (const stmt of INIT_STATEMENTS) {
        await client.execute(stmt);
      }
      await runSafeSchemaMigrations(client);
      for (const stmt of POST_MIGRATION_STATEMENTS) {
        await client.execute(stmt);
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  await readyPromise;
  return getDb();
}

export function resetDbForTesting(): void {
  if (activeClient) {
    activeClient.close();
  }
  activeClient = null;
  activeDb = null;
  activeClientKey = null;
  readyPromise = null;
}
