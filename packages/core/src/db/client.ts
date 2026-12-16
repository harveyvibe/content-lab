import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from './schema.js';

export type ContentLabDb = LibSQLDatabase<typeof schema>;

let activeClient: Client | null = null;
let activeDb: ContentLabDb | null = null;
let activeDbPath: string | null = null;
let readyPromise: Promise<void> | null = null;

function findRepoRoot(startDir: string): string | null {
  let current = path.resolve(startDir);
  for (let i = 0; i < 8; i += 1) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
          name?: string;
        };
        if (parsed.name === 'content-lab') {
          return current;
        }
      } catch {
        // Continue walking up
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

export function resolveDbPath(): string {
  const override = process.env.CONTENT_LAB_DB_PATH?.trim();
  if (override) {
    if (override === ':memory:') return ':memory:';
    return path.resolve(override);
  }

  const repoRoot = findRepoRoot(process.cwd());
  if (repoRoot) {
    return path.join(repoRoot, 'data', 'content-lab.db');
  }

  return path.join(os.homedir(), '.content-lab', 'content-lab.db');
}

export function toLibsqlFileUrl(dbPath: string): string {
  if (dbPath === ':memory:') return ':memory:';
  return `file:${dbPath.replace(/\\/g, '/')}`;
}

export function getRawLibsqlClient(): Client {
  const resolved = resolveDbPath();
  if (activeClient && activeDbPath === resolved) {
    return activeClient;
  }

  if (activeClient) {
    activeClient.close();
  }

  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  activeClient = createClient({
    url: toLibsqlFileUrl(resolved),
  });
  activeDb = drizzle(activeClient, { schema });
  activeDbPath = resolved;
  readyPromise = null;
  return activeClient;
}

export function getDb(): ContentLabDb {
  const resolved = resolveDbPath();
  if (!activeDb || activeDbPath !== resolved) {
    getRawLibsqlClient();
  }
  return activeDb!;
}

const INIT_STATEMENTS: string[] = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA busy_timeout = 5000;',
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
    video_id TEXT NOT NULL UNIQUE,
    channel_id TEXT NOT NULL,
    outlier_score REAL NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    saved_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS watchlist_channels (
    channel_id TEXT PRIMARY KEY,
    handle TEXT,
    title TEXT NOT NULL,
    avatar_url TEXT,
    niche_tag TEXT,
    added_at TEXT NOT NULL,
    last_checked_at TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS ai_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_ai_analyses_video_id ON ai_analyses(video_id);',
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
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free_local',
    balance_micros INTEGER NOT NULL DEFAULT 1000000,
    daily_spend_cap_micros INTEGER NOT NULL DEFAULT 5000000,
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
];

export async function ensureDbReady(): Promise<ContentLabDb> {
  const client = getRawLibsqlClient();
  if (!readyPromise) {
    readyPromise = (async () => {
      for (const stmt of INIT_STATEMENTS) {
        await client.execute(stmt);
      }
    })();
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
  activeDbPath = null;
  readyPromise = null;
}
