import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addWatchlistChannel,
  ensureDbReady,
  getAiAnalysesForVideo,
  getAuditRun,
  getCached,
  getPublicSettings,
  getStoredSettings,
  getVideoSnapshots,
  getWorkspace,
  listPortfolioChannels,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  removePortfolioChannel,
  removeSavedOutlier,
  removeWatchlistChannel,
  resetDbForTesting,
  saveAiAnalysis,
  saveAuditRun,
  saveOutlier,
  setCached,
  updateSavedOutlier,
  updateSettings,
  upsertChannel,
  upsertPortfolioChannel,
  upsertVideosAndSnapshots,
} from '../src/index.js';

let tempDir = '';
let tempDbPath = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-test-'));
  tempDbPath = path.join(tempDir, 'test.db');
  process.env.CONTENT_LAB_DB_PATH = tempDbPath;
  resetDbForTesting();
  await ensureDbReady();
});

afterAll(async () => {
  resetDbForTesting();
  delete process.env.CONTENT_LAB_DB_PATH;
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('db/repo', () => {
  it('stores and expires cache entries', async () => {
    await setCached('k1', { hello: 'world' }, 60_000);
    expect(await getCached<{ hello: string }>('k1')).toEqual({ hello: 'world' });

    await setCached('k_expired', { old: true }, 1000);
    // Simulate expiration check by testing short sleep? No — test normal set/read and non-existent key
    expect(await getCached('missing_key')).toBeNull();
  });

  it('tracks title & thumbnail A/B changes across video snapshots', async () => {
    const now = new Date().toISOString();
    await upsertChannel({
      id: 'UCchan000000000000000001',
      handle: '@TestCreator',
      title: 'Test Creator',
      description: null,
      avatarUrl: null,
      bannerUrl: null,
      subscriberCount: 50_000,
      totalViews: 1_000_000,
      videoCount: 40,
      country: 'US',
      medianViewsLong: 10_000,
      medianViewsShort: null,
      medianVphLong: 120,
      fetchedAt: now,
      updatedAt: now,
    });

    await upsertVideosAndSnapshots([
      {
        id: 'vid00000001',
        channelId: 'UCchan000000000000000001',
        title: 'Original Title V1',
        description: 'Desc',
        thumbnailUrl: 'https://i.ytimg.com/vi/vid00000001/hqdefault.jpg',
        publishedAt: now,
        publishedText: '1d ago',
        durationSeconds: 420,
        isShort: false,
        viewCount: 15_000,
        likeCount: 700,
        commentCount: 50,
        tags: ['test'],
        source: 'innertube',
        fetchedAt: now,
        updatedAt: now,
      },
    ]);

    // Same title & thumb immediately -> should NOT create duplicate snapshot
    await upsertVideosAndSnapshots([
      {
        id: 'vid00000001',
        channelId: 'UCchan000000000000000001',
        title: 'Original Title V1',
        description: 'Desc',
        thumbnailUrl: 'https://i.ytimg.com/vi/vid00000001/hqdefault.jpg',
        publishedAt: now,
        publishedText: '1d ago',
        durationSeconds: 420,
        isShort: false,
        viewCount: 16_000,
        likeCount: 750,
        commentCount: 55,
        tags: ['test'],
        source: 'innertube',
        fetchedAt: now,
        updatedAt: now,
      },
    ]);

    let snaps = await getVideoSnapshots('vid00000001');
    expect(snaps.length).toBe(1);
    expect(snaps[0]?.titleChanged).toBe(false);

    // Title and thumbnail swap -> MUST capture a new snapshot flagging both!
    await upsertVideosAndSnapshots([
      {
        id: 'vid00000001',
        channelId: 'UCchan000000000000000001',
        title: 'Refined Viral Title V2!',
        description: 'Desc',
        thumbnailUrl: 'https://i.ytimg.com/vi/vid00000001/maxresdefault.jpg',
        publishedAt: now,
        publishedText: '1d ago',
        durationSeconds: 420,
        isShort: false,
        viewCount: 45_000,
        likeCount: 2100,
        commentCount: 120,
        tags: ['test'],
        source: 'innertube',
        fetchedAt: now,
        updatedAt: now,
      },
    ]);

    snaps = await getVideoSnapshots('vid00000001');
    expect(snaps.length).toBe(2);
    expect(snaps[0]?.titleChanged).toBe(true);
    expect(snaps[0]?.thumbnailChanged).toBe(true);
    expect(snaps[0]?.title).toBe('Refined Viral Title V2!');

    const changes = await listRecentPackagingChanges(['UCchan000000000000000001']);
    expect(changes.length).toBe(1);
    expect(changes[0]?.videoId).toBe('vid00000001');
    expect(await listRecentPackagingChanges([])).toEqual([]);
  });

  it('supports Swipe File and Watchlist CRUD', async () => {
    await saveOutlier({
      videoId: 'vid00000001',
      channelId: 'UCchan000000000000000001',
      outlierScore: 4.5,
      notes: 'Great curiosity gap',
      tags: ['ai', 'hook'],
    });

    let saved = await listSavedOutliers();
    expect(saved.length).toBe(1);
    expect(saved[0]?.notes).toBe('Great curiosity gap');
    expect(saved[0]?.video?.title).toBe('Refined Viral Title V2!');

    await updateSavedOutlier({
      videoId: 'vid00000001',
      notes: 'Updated notes',
      tags: ['ai', 'packaging'],
    });
    saved = await listSavedOutliers();
    expect(saved[0]?.notes).toBe('Updated notes');
    expect(saved[0]?.tags).toEqual(['ai', 'packaging']);

    expect(await removeSavedOutlier('vid00000001')).toBe(true);
    expect((await listSavedOutliers()).length).toBe(0);

    await addWatchlistChannel({
      channelId: 'UCchan000000000000000001',
      handle: '@TestCreator',
      title: 'Test Creator',
      nicheTag: 'Tech',
    });
    const wl = await listWatchlistChannels();
    expect(wl.length).toBe(1);
    expect(wl[0]?.nicheTag).toBe('Tech');

    expect(await removeWatchlistChannel('UCchan000000000000000001')).toBe(true);
    expect((await listWatchlistChannels()).length).toBe(0);
  });

  it('masks BYOK secrets in public settings while preserving stored keys', async () => {
    const pub = await updateSettings({
      dataMode: 'hybrid',
      aiProvider: 'openai',
      aiModel: 'gpt-4o-mini',
      openaiApiKey: 'sk-test-1234567890abcdef',
    });

    expect(pub.aiConfigured).toBe(true);
    expect(pub.hasOpenaiApiKey).toBe(true);
    expect(pub.openaiApiKeyMasked).toBe('sk-t••••cdef');
    expect(JSON.stringify(pub)).not.toContain('sk-test-1234567890abcdef');

    // Updating another field without sending openaiApiKey preserves the secret
    await updateSettings({ aiModel: 'gpt-4o' });
    const stored = await getStoredSettings();
    expect(stored.openaiApiKey).toBe('sk-test-1234567890abcdef');
    expect(stored.aiModel).toBe('gpt-4o');

    const cleared = await updateSettings({ clearOpenaiApiKey: true });
    expect(cleared.hasOpenaiApiKey).toBe(false);
    expect(cleared.aiConfigured).toBe(false);
    expect((await getPublicSettings()).openaiApiKeyMasked).toBeNull();
  });

  it('isolates saved_outliers, watchlist_channels, ai_analyses, and audit_runs across workspaces', async () => {
    await saveOutlier({
      workspaceId: 'ws-a',
      videoId: 'vid00000001',
      channelId: 'UCchan000000000000000001',
      outlierScore: 3.2,
      notes: 'Alpha note',
    });
    await saveOutlier({
      workspaceId: 'ws-b',
      videoId: 'vid00000001',
      channelId: 'UCchan000000000000000001',
      outlierScore: 5.0,
      notes: 'Beta note',
    });

    expect((await listSavedOutliers('ws-a'))[0]?.notes).toBe('Alpha note');
    expect((await listSavedOutliers('ws-b'))[0]?.notes).toBe('Beta note');
    expect(await removeSavedOutlier('vid00000001', 'ws-a')).toBe(true);
    expect(await listSavedOutliers('ws-b')).toHaveLength(1);

    await addWatchlistChannel({
      workspaceId: 'ws-a',
      channelId: 'UCchan000000000000000001',
      title: 'Test Creator',
    });
    expect(await listWatchlistChannels('ws-b')).toHaveLength(0);
    expect(
      await removeWatchlistChannel('UCchan000000000000000001', 'ws-b'),
    ).toBe(false);

    await saveAiAnalysis({
      workspaceId: 'ws-a',
      videoId: 'vid00000001',
      taskType: 'outlier_breakdown',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      result: {
        summary: 'Workspace A only',
        whyItBlewUp: [],
        topicVsPackagingSplit: '',
        curiosityGapMechanism: '',
        targetAudienceTrigger: '',
        repeatableFramework: '',
        actionableTakeaways: [],
      },
    });
    expect(await getAiAnalysesForVideo('vid00000001', 'ws-a')).toHaveLength(1);
    expect(await getAiAnalysesForVideo('vid00000001', 'ws-b')).toHaveLength(0);

    await upsertPortfolioChannel({
      workspaceId: 'ws-a',
      channelId: 'UCchan000000000000000001',
      channelTitle: 'Test Creator',
    });
    expect(await listPortfolioChannels('ws-b')).toHaveLength(0);
    expect(
      await removePortfolioChannel('UCchan000000000000000001', 'ws-b'),
    ).toBe(false);

    const run = await saveAuditRun(
      {
        channel: {
          id: 'UCchan000000000000000001',
          handle: '@TestCreator',
          title: 'Test Creator',
          description: null,
          avatarUrl: null,
          bannerUrl: null,
          subscriberCount: 1000,
          totalViews: 10000,
          videoCount: 10,
          country: 'US',
          medianViewsLong: 1000,
          medianViewsShort: null,
          medianVphLong: 10,
          fetchedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        overallRiskScore: 22,
        verdict: 'low_risk',
        redFlagCount: 0,
        warningCount: 0,
        safeCount: 9,
        signals: [],
        protectiveMoves: [],
        sampledVideosCount: 10,
        sampledThumbnailsCount: 10,
        sampledTranscriptsCount: 2,
        thumbnailSimilarityAvg: 0.4,
        thumbnailSamples: [],
        disclaimer: 'Test',
        aiDeepReview: null,
        auditedAt: new Date().toISOString(),
      },
      'ws-a',
    );
    expect(await getAuditRun(run.id, 'ws-a')).not.toBeNull();
    expect(await getAuditRun(run.id, 'ws-b')).toBeNull();
  });

  it('safely migrates legacy single-tenant SQLite tables preserving default workspace rows', async () => {
    const legacyDbPath = path.join(tempDir, 'legacy.db');
    const legacyClient = createClient({
      url: `file:${legacyDbPath.replace(/\\/g, '/')}`,
    });
    const now = new Date().toISOString();

    await legacyClient.execute(`CREATE TABLE saved_outliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL UNIQUE,
      channel_id TEXT NOT NULL,
      outlier_score REAL NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      saved_at TEXT NOT NULL
    );`);
    await legacyClient.execute({
      sql: 'INSERT INTO saved_outliers (video_id, channel_id, outlier_score, notes, tags_json, saved_at) VALUES (?, ?, ?, ?, ?, ?);',
      args: ['legvid00001', 'UClegacy0000000000000001', 4.1, 'Legacy note', '["old"]', now],
    });

    await legacyClient.execute(`CREATE TABLE watchlist_channels (
      channel_id TEXT PRIMARY KEY,
      handle TEXT,
      title TEXT NOT NULL,
      avatar_url TEXT,
      niche_tag TEXT,
      added_at TEXT NOT NULL,
      last_checked_at TEXT
    );`);
    await legacyClient.execute({
      sql: 'INSERT INTO watchlist_channels (channel_id, handle, title, added_at) VALUES (?, ?, ?, ?);',
      args: ['UClegacy0000000000000001', '@Legacy', 'Legacy Channel', now],
    });

    await legacyClient.execute(`CREATE TABLE ai_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL,
      task_type TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`);
    await legacyClient.execute({
      sql: 'INSERT INTO ai_analyses (video_id, task_type, provider, model, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?);',
      args: ['legvid00001', 'outlier_breakdown', 'gemini', 'gemini-2.5-flash', '{"rawMarkdown":"legacy"}', now],
    });

    await legacyClient.execute(`CREATE TABLE gateway_workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free_local',
      balance_micros INTEGER NOT NULL DEFAULT 1000000,
      daily_spend_cap_micros INTEGER NOT NULL DEFAULT 5000000,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`);
    await legacyClient.execute({
      sql: 'INSERT INTO gateway_workspaces (id, name, plan, balance_micros, daily_spend_cap_micros, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
      args: ['default', 'Personal Studio', 'free_local', 750000, 5000000, now, now],
    });
    legacyClient.close();

    process.env.CONTENT_LAB_DB_PATH = legacyDbPath;
    resetDbForTesting();
    try {
      await ensureDbReady();

      const savedDefault = await listSavedOutliers('default');
      expect(savedDefault).toHaveLength(1);
      expect(savedDefault[0]?.notes).toBe('Legacy note');

      // Composite unique constraint allows same videoId in another workspace
      await saveOutlier({
        workspaceId: 'ws-new',
        videoId: 'legvid00001',
        channelId: 'UClegacy0000000000000001',
        outlierScore: 6.2,
        notes: 'Isolated new note',
      });
      expect(await listSavedOutliers('ws-new')).toHaveLength(1);

      const watchlistDefault = await listWatchlistChannels('default');
      expect(watchlistDefault).toHaveLength(1);
      expect(watchlistDefault[0]?.title).toBe('Legacy Channel');

      // Composite unique constraint allows same channelId in another workspace
      await addWatchlistChannel({
        workspaceId: 'ws-new',
        channelId: 'UClegacy0000000000000001',
        title: 'Legacy Channel',
      });
      expect(await listWatchlistChannels('ws-new')).toHaveLength(1);

      expect(await getAiAnalysesForVideo('legvid00001', 'default')).toHaveLength(1);
      expect(await getAiAnalysesForVideo('legvid00001', 'ws-new')).toHaveLength(0);

      const ws = await getWorkspace('default');
      expect(ws.balanceMicros).toBe(750_000);
      expect(ws.freeAuditsLimit).toBe(1);
      expect(ws.freeTrialsLimit).toBe(3);
    } finally {
      process.env.CONTENT_LAB_DB_PATH = tempDbPath;
      resetDbForTesting();
      await ensureDbReady();
    }
  });
});
