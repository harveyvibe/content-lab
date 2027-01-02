import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import {
  resolveLocalDatabaseConfig,
  toLibsqlFileUrl,
  type ResolvedDatabaseConfig,
} from './path.js';
import * as schema from './schema.js';

export type ContentLabDb = LibSQLDatabase<typeof schema>;

export interface DatabaseAdapterConfig {
  resolveConfig?: () => ResolvedDatabaseConfig;
  createClient?: (cfg: ResolvedDatabaseConfig) => Client;
  extraInitStatements?: string[];
  extraPostMigrationStatements?: string[];
  extraMigrations?: Array<(client: Client) => Promise<void>>;
}

let activeAdapter: DatabaseAdapterConfig | null = null;
let activeClient: Client | null = null;
let activeDb: ContentLabDb | null = null;
let activeClientKey: string | null = null;
let readyPromise: Promise<void> | null = null;

function resolveActiveDatabaseConfig(): ResolvedDatabaseConfig {
  return activeAdapter?.resolveConfig
    ? activeAdapter.resolveConfig()
    : resolveLocalDatabaseConfig();
}

export function configureDatabase(adapter: DatabaseAdapterConfig | null): void {
  activeAdapter = adapter;
  resetDbForTesting();
}

export function resolveDbPath(): string {
  return resolveActiveDatabaseConfig().displayPath;
}

export { toLibsqlFileUrl };

export function getRawLibsqlClient(): Client {
  const cfg = resolveActiveDatabaseConfig();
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

  activeClient = activeAdapter?.createClient
    ? activeAdapter.createClient(cfg)
    : createClient({
        url: cfg.url,
        authToken: cfg.authToken,
      });
  activeDb = drizzle(activeClient, { schema });
  activeClientKey = cacheKey;
  readyPromise = null;
  return activeClient;
}

export function getDb(): ContentLabDb {
  const cfg = resolveActiveDatabaseConfig();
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

const CORE_INIT_STATEMENTS: string[] = [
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
    metadata_json TEXT,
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
    metadata_json TEXT,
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
  `CREATE TABLE IF NOT EXISTS audit_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
];

const CORE_POST_MIGRATION_STATEMENTS: string[] = [
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_outliers_workspace_video ON saved_outliers(workspace_id, video_id);',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_watchlist_workspace_channel ON watchlist_channels(workspace_id, channel_id);',
  'CREATE INDEX IF NOT EXISTS idx_ai_analyses_video_id ON ai_analyses(video_id);',
  'CREATE INDEX IF NOT EXISTS idx_ai_analyses_workspace_video ON ai_analyses(workspace_id, video_id);',
  'CREATE INDEX IF NOT EXISTS idx_audit_runs_workspace_created ON audit_runs(workspace_id, created_at);',
];

export async function getTableColumns(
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

async function runCoreSchemaMigrations(client: Client): Promise<void> {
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

  const channelCols = await getTableColumns(client, 'channels');
  if (channelCols.size > 0 && !channelCols.has('metadata_json')) {
    await client.execute('ALTER TABLE channels ADD COLUMN metadata_json TEXT;');
  }

  const videoCols = await getTableColumns(client, 'videos');
  if (videoCols.size > 0 && !videoCols.has('metadata_json')) {
    await client.execute('ALTER TABLE videos ADD COLUMN metadata_json TEXT;');
  }
}

export async function ensureDbReady(): Promise<ContentLabDb> {
  const cfg = resolveActiveDatabaseConfig();
  const client = getRawLibsqlClient();
  if (!readyPromise) {
    readyPromise = (async () => {
      if (!cfg.isRemote) {
        for (const pragma of LOCAL_PRAGMAS) {
          await client.execute(pragma);
        }
      }
      for (const stmt of CORE_INIT_STATEMENTS) {
        await client.execute(stmt);
      }
      if (activeAdapter?.extraInitStatements) {
        for (const stmt of activeAdapter.extraInitStatements) {
          await client.execute(stmt);
        }
      }
      await runCoreSchemaMigrations(client);
      if (activeAdapter?.extraMigrations) {
        for (const migrate of activeAdapter.extraMigrations) {
          await migrate(client);
        }
      }
      for (const stmt of CORE_POST_MIGRATION_STATEMENTS) {
        await client.execute(stmt);
      }
      if (activeAdapter?.extraPostMigrationStatements) {
        for (const stmt of activeAdapter.extraPostMigrationStatements) {
          await client.execute(stmt);
        }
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
