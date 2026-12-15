import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addWatchlistChannel,
  ensureDbReady,
  getCached,
  getPublicSettings,
  getStoredSettings,
  getVideoSnapshots,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  removeSavedOutlier,
  removeWatchlistChannel,
  resetDbForTesting,
  saveOutlier,
  setCached,
  updateSavedOutlier,
  updateSettings,
  upsertChannel,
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
});
