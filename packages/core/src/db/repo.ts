import crypto from 'node:crypto';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type {
  AiAnalysisRecord,
  AiProviderId,
  AiTaskType,
  AppSettings,
  AuditRunRecord,
  ChannelSummary,
  DataMode,
  DataSourceType,
  DemonetizationAuditResult,
  DemonetizationVerdict,
  PortfolioChannelRecord,
  PublishedAuditReportRecord,
  SavedOutlierRecord,
  StoredSettings,
  UpdateSettingsInput,
  VideoRecord,
  VideoSnapshot,
  WatchlistChannelRecord,
} from '../types.js';
import { ensureDbReady, resolveDbPath } from './client.js';
import {
  aiAnalyses,
  auditRuns,
  cacheEntries,
  channels,
  portfolioMonitors,
  publishedAuditReports,
  savedOutliers,
  settings,
  videos,
  videoSnapshots,
  watchlistChannels,
} from './schema.js';

const SNAPSHOT_MIN_INTERVAL_MS = 6 * 3_600_000;

function safeParseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function safeParseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function serializeChannelMetadata(channel: ChannelSummary): string | null {
  const meta: Record<string, unknown> = {};
  if (typeof channel.madeForKids === 'boolean') meta.madeForKids = channel.madeForKids;
  if (Array.isArray(channel.topicCategories) && channel.topicCategories.length > 0) {
    meta.topicCategories = channel.topicCategories;
  }
  return Object.keys(meta).length > 0 ? JSON.stringify(meta) : null;
}

function serializeVideoMetadata(video: VideoRecord): string | null {
  const meta: Record<string, unknown> = {};
  if (video.categoryId) meta.categoryId = video.categoryId;
  if (video.defaultLanguage) meta.defaultLanguage = video.defaultLanguage;
  if (typeof video.madeForKids === 'boolean') meta.madeForKids = video.madeForKids;
  if (typeof video.licensedContent === 'boolean') meta.licensedContent = video.licensedContent;
  if (video.license) meta.license = video.license;
  if (typeof video.hasCaptions === 'boolean') meta.hasCaptions = video.hasCaptions;
  if (typeof video.ageRestricted === 'boolean') meta.ageRestricted = video.ageRestricted;
  if (Array.isArray(video.topicCategories) && video.topicCategories.length > 0) {
    meta.topicCategories = video.topicCategories;
  }
  return Object.keys(meta).length > 0 ? JSON.stringify(meta) : null;
}

function mapChannelRow(row: typeof channels.$inferSelect): ChannelSummary {
  const meta = safeParseJsonObject(row.metadataJson);
  return {
    id: row.id,
    handle: row.handle,
    title: row.title,
    description: row.description,
    avatarUrl: row.avatarUrl,
    bannerUrl: row.bannerUrl,
    subscriberCount: row.subscriberCount,
    totalViews: row.totalViews,
    videoCount: row.videoCount,
    country: row.country,
    medianViewsLong: row.medianViewsLong,
    medianViewsShort: row.medianViewsShort,
    medianVphLong: row.medianVphLong,
    ...(typeof meta.madeForKids === 'boolean' ? { madeForKids: meta.madeForKids } : {}),
    ...(Array.isArray(meta.topicCategories)
      ? { topicCategories: meta.topicCategories.filter((x): x is string => typeof x === 'string') }
      : {}),
    fetchedAt: row.fetchedAt,
    updatedAt: row.updatedAt,
  };
}

function mapVideoRow(
  row: typeof videos.$inferSelect,
  channel?: ChannelSummary | null,
): VideoRecord {
  const meta = safeParseJsonObject(row.metadataJson);
  return {
    id: row.id,
    channelId: row.channelId,
    channelTitle: channel?.title ?? null,
    channelHandle: channel?.handle ?? null,
    channelAvatarUrl: channel?.avatarUrl ?? null,
    title: row.title,
    description: row.description,
    thumbnailUrl: row.thumbnailUrl,
    publishedAt: row.publishedAt,
    publishedText: row.publishedText,
    durationSeconds: row.durationSeconds,
    isShort: row.isShort === 1,
    viewCount: row.viewCount,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    tags: safeParseJsonArray(row.tagsJson),
    ...(typeof meta.categoryId === 'string' ? { categoryId: meta.categoryId } : {}),
    ...(typeof meta.defaultLanguage === 'string' ? { defaultLanguage: meta.defaultLanguage } : {}),
    ...(typeof meta.madeForKids === 'boolean' ? { madeForKids: meta.madeForKids } : {}),
    ...(typeof meta.licensedContent === 'boolean' ? { licensedContent: meta.licensedContent } : {}),
    ...(meta.license === 'youtube' || meta.license === 'creativeCommon'
      ? { license: meta.license }
      : {}),
    ...(typeof meta.hasCaptions === 'boolean' ? { hasCaptions: meta.hasCaptions } : {}),
    ...(typeof meta.ageRestricted === 'boolean' ? { ageRestricted: meta.ageRestricted } : {}),
    ...(Array.isArray(meta.topicCategories)
      ? { topicCategories: meta.topicCategories.filter((x): x is string => typeof x === 'string') }
      : {}),
    source: (row.source as DataSourceType) || 'innertube',
    fetchedAt: row.fetchedAt,
    updatedAt: row.updatedAt,
  };
}

export async function getCached<T>(key: string): Promise<T | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(cacheEntries)
    .where(eq(cacheEntries.key, key))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (Date.now() > row.expiresAt) {
    await db.delete(cacheEntries).where(eq(cacheEntries.key, key));
    return null;
  }
  try {
    return JSON.parse(row.payloadJson) as T;
  } catch {
    return null;
  }
}

export async function setCached<T>(
  key: string,
  value: T,
  ttlMs: number,
): Promise<void> {
  const db = await ensureDbReady();
  const expiresAt = Date.now() + Math.max(1000, ttlMs);
  const payloadJson = JSON.stringify(value);
  await db
    .insert(cacheEntries)
    .values({ key, payloadJson, expiresAt })
    .onConflictDoUpdate({
      target: cacheEntries.key,
      set: { payloadJson, expiresAt },
    });
}

export async function clearCache(): Promise<void> {
  const db = await ensureDbReady();
  await db.delete(cacheEntries);
}

export async function purgeExpiredCache(): Promise<void> {
  const db = await ensureDbReady();
  await db.delete(cacheEntries).where(lt(cacheEntries.expiresAt, Date.now()));
}

/**
 * Caller-invoked helper to purge expired cache entries and cached YouTube
 * metadata rows (`videos`, `channels`, and `video_snapshots`) older than
 * `maxAgeDays` (default 28 days). Not scheduled automatically by @content-lab/core.
 */
export async function purgeStaleYouTubeData(
  maxAgeDays = 28,
): Promise<{
  expiredCacheDeleted: boolean;
  cutoffIso: string;
}> {
  const db = await ensureDbReady();
  const safeDays = Math.max(1, Math.min(30, Math.floor(maxAgeDays)));
  const cutoffIso = new Date(
    Date.now() - safeDays * 86_400_000,
  ).toISOString();

  await db.delete(cacheEntries).where(lt(cacheEntries.expiresAt, Date.now()));
  await db.delete(videoSnapshots).where(lt(videoSnapshots.capturedAt, cutoffIso));
  await db.delete(videos).where(lt(videos.updatedAt, cutoffIso));
  await db.delete(channels).where(lt(channels.updatedAt, cutoffIso));
  return { expiredCacheDeleted: true, cutoffIso };
}

export async function getCacheStats(): Promise<{
  dbPath: string;
  cacheEntriesCount: number;
  channelsCount: number;
  videosCount: number;
  snapshotsCount: number;
}> {
  const db = await ensureDbReady();
  const [cacheCount, channelCount, videoCount, snapshotCount] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(cacheEntries),
    db.select({ count: sql<number>`count(*)` }).from(channels),
    db.select({ count: sql<number>`count(*)` }).from(videos),
    db.select({ count: sql<number>`count(*)` }).from(videoSnapshots),
  ]);
  return {
    dbPath: resolveDbPath(),
    cacheEntriesCount: Number(cacheCount[0]?.count ?? 0),
    channelsCount: Number(channelCount[0]?.count ?? 0),
    videosCount: Number(videoCount[0]?.count ?? 0),
    snapshotsCount: Number(snapshotCount[0]?.count ?? 0),
  };
}

export async function upsertChannel(channel: ChannelSummary): Promise<void> {
  const db = await ensureDbReady();
  const now = new Date().toISOString();
  const metadataJson = serializeChannelMetadata(channel);
  await db
    .insert(channels)
    .values({
      id: channel.id,
      handle: channel.handle,
      title: channel.title,
      description: channel.description,
      avatarUrl: channel.avatarUrl,
      bannerUrl: channel.bannerUrl,
      subscriberCount: channel.subscriberCount,
      totalViews: channel.totalViews,
      videoCount: channel.videoCount,
      country: channel.country,
      medianViewsLong: channel.medianViewsLong,
      medianViewsShort: channel.medianViewsShort,
      medianVphLong: channel.medianVphLong,
      metadataJson,
      fetchedAt: channel.fetchedAt || now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: channels.id,
      set: {
        handle: channel.handle,
        title: channel.title,
        description: channel.description,
        avatarUrl: channel.avatarUrl,
        bannerUrl: channel.bannerUrl,
        subscriberCount: channel.subscriberCount,
        totalViews: channel.totalViews,
        videoCount: channel.videoCount,
        country: channel.country,
        medianViewsLong: channel.medianViewsLong,
        medianViewsShort: channel.medianViewsShort,
        medianVphLong: channel.medianVphLong,
        metadataJson: sql`COALESCE(${metadataJson}, ${channels.metadataJson})`,
        updatedAt: now,
      },
    });
}

export async function getChannelById(id: string): Promise<ChannelSummary | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(channels)
    .where(eq(channels.id, id))
    .limit(1);
  return rows[0] ? mapChannelRow(rows[0]) : null;
}

export async function getVideosByChannelId(
  channelId: string,
): Promise<VideoRecord[]> {
  const db = await ensureDbReady();
  const ch = await getChannelById(channelId);
  const rows = await db
    .select()
    .from(videos)
    .where(eq(videos.channelId, channelId));
  return rows.map((r) => mapVideoRow(r, ch));
}

export async function getVideoById(videoId: string): Promise<VideoRecord | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(videos)
    .where(eq(videos.id, videoId))
    .limit(1);
  if (!rows[0]) return null;
  const ch = await getChannelById(rows[0].channelId);
  return mapVideoRow(rows[0], ch);
}

export async function upsertVideosAndSnapshots(
  videoList: VideoRecord[],
): Promise<void> {
  if (videoList.length === 0) return;
  const db = await ensureDbReady();
  const now = new Date().toISOString();
  const nowMs = Date.now();

  for (const video of videoList) {
    const tagsJson = JSON.stringify(video.tags || []);
    const metadataJson = serializeVideoMetadata(video);
    await db
      .insert(videos)
      .values({
        id: video.id,
        channelId: video.channelId,
        title: video.title,
        description: video.description,
        thumbnailUrl: video.thumbnailUrl,
        publishedAt: video.publishedAt,
        publishedText: video.publishedText,
        durationSeconds: video.durationSeconds,
        isShort: video.isShort ? 1 : 0,
        viewCount: video.viewCount,
        likeCount: video.likeCount,
        commentCount: video.commentCount,
        tagsJson,
        metadataJson,
        source: video.source,
        fetchedAt: video.fetchedAt || now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: videos.id,
        set: {
          channelId: video.channelId,
          title: video.title,
          description: sql`COALESCE(${video.description}, ${videos.description})`,
          thumbnailUrl: video.thumbnailUrl,
          publishedAt: sql`COALESCE(${video.publishedAt}, ${videos.publishedAt})`,
          publishedText: sql`COALESCE(${video.publishedText}, ${videos.publishedText})`,
          durationSeconds:
            video.durationSeconds > 0
              ? video.durationSeconds
              : sql`${videos.durationSeconds}`,
          isShort: video.isShort ? 1 : 0,
          viewCount: video.viewCount,
          likeCount: sql`COALESCE(${video.likeCount}, ${videos.likeCount})`,
          commentCount: sql`COALESCE(${video.commentCount}, ${videos.commentCount})`,
          tagsJson:
            video.tags.length > 0 ? tagsJson : sql`${videos.tagsJson}`,
          metadataJson: sql`COALESCE(${metadataJson}, ${videos.metadataJson})`,
          source: video.source,
          updatedAt: now,
        },
      });

    const latestRows = await db
      .select()
      .from(videoSnapshots)
      .where(eq(videoSnapshots.videoId, video.id))
      .orderBy(desc(videoSnapshots.id))
      .limit(1);

    const prev = latestRows[0];
    if (!prev) {
      await db.insert(videoSnapshots).values({
        videoId: video.id,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        viewCount: video.viewCount,
        likeCount: video.likeCount,
        commentCount: video.commentCount,
        capturedAt: now,
        titleChanged: 0,
        thumbnailChanged: 0,
      });
      continue;
    }

    const titleChanged = prev.title !== video.title;
    const thumbnailChanged = prev.thumbnailUrl !== video.thumbnailUrl;
    const prevTime = Date.parse(prev.capturedAt);
    const intervalElapsed =
      Number.isNaN(prevTime) || nowMs - prevTime >= SNAPSHOT_MIN_INTERVAL_MS;

    if (titleChanged || thumbnailChanged || intervalElapsed) {
      await db.insert(videoSnapshots).values({
        videoId: video.id,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        viewCount: video.viewCount,
        likeCount: video.likeCount,
        commentCount: video.commentCount,
        capturedAt: now,
        titleChanged: titleChanged ? 1 : 0,
        thumbnailChanged: thumbnailChanged ? 1 : 0,
      });
    }
  }
}

export async function getVideoSnapshots(
  videoId: string,
): Promise<VideoSnapshot[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(videoSnapshots)
    .where(eq(videoSnapshots.videoId, videoId))
    .orderBy(desc(videoSnapshots.id))
    .limit(50);

  return rows.map((r) => ({
    id: r.id,
    videoId: r.videoId,
    title: r.title,
    thumbnailUrl: r.thumbnailUrl,
    viewCount: r.viewCount,
    likeCount: r.likeCount,
    commentCount: r.commentCount,
    capturedAt: r.capturedAt,
    titleChanged: r.titleChanged === 1,
    thumbnailChanged: r.thumbnailChanged === 1,
  }));
}

export async function listRecentPackagingChanges(
  channelIds?: string[],
): Promise<Array<VideoSnapshot & { channelId: string; channelTitle: string | null }>> {
  if (Array.isArray(channelIds) && channelIds.length === 0) {
    return [];
  }
  const db = await ensureDbReady();
  const rows = await db
    .select({
      snapshot: videoSnapshots,
      channelId: videos.channelId,
      channelTitle: channels.title,
    })
    .from(videoSnapshots)
    .innerJoin(videos, eq(videoSnapshots.videoId, videos.id))
    .leftJoin(channels, eq(videos.channelId, channels.id))
    .where(
      channelIds && channelIds.length > 0
        ? sql`(${videoSnapshots.titleChanged} = 1 OR ${videoSnapshots.thumbnailChanged} = 1) AND ${inArray(videos.channelId, channelIds)}`
        : sql`(${videoSnapshots.titleChanged} = 1 OR ${videoSnapshots.thumbnailChanged} = 1)`,
    )
    .orderBy(desc(videoSnapshots.id))
    .limit(30);

  return rows.map((r) => ({
    id: r.snapshot.id,
    videoId: r.snapshot.videoId,
    title: r.snapshot.title,
    thumbnailUrl: r.snapshot.thumbnailUrl,
    viewCount: r.snapshot.viewCount,
    likeCount: r.snapshot.likeCount,
    commentCount: r.snapshot.commentCount,
    capturedAt: r.snapshot.capturedAt,
    titleChanged: r.snapshot.titleChanged === 1,
    thumbnailChanged: r.snapshot.thumbnailChanged === 1,
    channelId: r.channelId,
    channelTitle: r.channelTitle,
  }));
}

export async function listSavedOutliers(
  workspaceId = 'default',
): Promise<SavedOutlierRecord[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(savedOutliers)
    .where(eq(savedOutliers.workspaceId, workspaceId))
    .orderBy(desc(savedOutliers.id));

  if (rows.length === 0) return [];

  const videoIds = rows.map((r) => r.videoId);
  const channelIds = Array.from(new Set(rows.map((r) => r.channelId)));

  const [videoRows, channelRows] = await Promise.all([
    db.select().from(videos).where(inArray(videos.id, videoIds)),
    db.select().from(channels).where(inArray(channels.id, channelIds)),
  ]);

  const channelMap = new Map(channelRows.map((c) => [c.id, mapChannelRow(c)]));
  const videoMap = new Map(
    videoRows.map((v) => [v.id, mapVideoRow(v, channelMap.get(v.channelId))]),
  );

  return rows.map((r) => ({
    id: r.id,
    videoId: r.videoId,
    channelId: r.channelId,
    outlierScore: r.outlierScore,
    notes: r.notes,
    tags: safeParseJsonArray(r.tagsJson),
    savedAt: r.savedAt,
    video: videoMap.get(r.videoId) ?? null,
    channel: channelMap.get(r.channelId) ?? null,
  }));
}

export async function getSavedOutlier(
  videoId: string,
  workspaceId = 'default',
): Promise<SavedOutlierRecord | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(savedOutliers)
    .where(
      and(
        eq(savedOutliers.workspaceId, workspaceId),
        eq(savedOutliers.videoId, videoId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    videoId: row.videoId,
    channelId: row.channelId,
    outlierScore: row.outlierScore,
    notes: row.notes,
    tags: safeParseJsonArray(row.tagsJson),
    savedAt: row.savedAt,
  };
}

export async function getSavedVideoIds(
  videoIds: string[],
  workspaceId = 'default',
): Promise<Set<string>> {
  if (videoIds.length === 0) return new Set();
  const db = await ensureDbReady();
  const rows = await db
    .select({ videoId: savedOutliers.videoId })
    .from(savedOutliers)
    .where(
      and(
        eq(savedOutliers.workspaceId, workspaceId),
        inArray(savedOutliers.videoId, videoIds),
      ),
    );
  return new Set(rows.map((r) => r.videoId));
}

export async function saveOutlier(input: {
  workspaceId?: string;
  videoId: string;
  channelId: string;
  outlierScore: number;
  notes?: string;
  tags?: string[];
}): Promise<SavedOutlierRecord> {
  const db = await ensureDbReady();
  const workspaceId = input.workspaceId ?? 'default';
  const now = new Date().toISOString();
  const tagsJson = JSON.stringify(input.tags ?? []);
  const notes = input.notes ?? '';

  await db
    .insert(savedOutliers)
    .values({
      workspaceId,
      videoId: input.videoId,
      channelId: input.channelId,
      outlierScore: input.outlierScore,
      notes,
      tagsJson,
      savedAt: now,
    })
    .onConflictDoUpdate({
      target: [savedOutliers.workspaceId, savedOutliers.videoId],
      set: {
        outlierScore: input.outlierScore,
        notes,
        tagsJson,
      },
    });

  const saved = await getSavedOutlier(input.videoId, workspaceId);
  return saved!;
}

export async function updateSavedOutlier(input: {
  workspaceId?: string;
  videoId: string;
  notes?: string;
  tags?: string[];
}): Promise<SavedOutlierRecord | null> {
  const db = await ensureDbReady();
  const workspaceId = input.workspaceId ?? 'default';
  const existing = await getSavedOutlier(input.videoId, workspaceId);
  if (!existing) return null;

  const nextNotes = input.notes !== undefined ? input.notes : existing.notes;
  const nextTags = input.tags !== undefined ? input.tags : existing.tags;

  await db
    .update(savedOutliers)
    .set({
      notes: nextNotes,
      tagsJson: JSON.stringify(nextTags),
    })
    .where(
      and(
        eq(savedOutliers.workspaceId, workspaceId),
        eq(savedOutliers.videoId, input.videoId),
      ),
    );

  return getSavedOutlier(input.videoId, workspaceId);
}

export async function removeSavedOutlier(
  videoId: string,
  workspaceId = 'default',
): Promise<boolean> {
  const db = await ensureDbReady();
  const existing = await getSavedOutlier(videoId, workspaceId);
  if (!existing) return false;
  await db
    .delete(savedOutliers)
    .where(
      and(
        eq(savedOutliers.workspaceId, workspaceId),
        eq(savedOutliers.videoId, videoId),
      ),
    );
  return true;
}

export async function listWatchlistChannels(
  workspaceId = 'default',
): Promise<WatchlistChannelRecord[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(watchlistChannels)
    .where(eq(watchlistChannels.workspaceId, workspaceId))
    .orderBy(desc(watchlistChannels.addedAt));
  return rows.map((r) => ({
    channelId: r.channelId,
    handle: r.handle,
    title: r.title,
    avatarUrl: r.avatarUrl,
    nicheTag: r.nicheTag,
    addedAt: r.addedAt,
    lastCheckedAt: r.lastCheckedAt,
  }));
}

export async function isChannelInWatchlist(
  channelId: string,
  workspaceId = 'default',
): Promise<boolean> {
  const db = await ensureDbReady();
  const rows = await db
    .select({ channelId: watchlistChannels.channelId })
    .from(watchlistChannels)
    .where(
      and(
        eq(watchlistChannels.workspaceId, workspaceId),
        eq(watchlistChannels.channelId, channelId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function addWatchlistChannel(input: {
  workspaceId?: string;
  channelId: string;
  handle?: string | null;
  title: string;
  avatarUrl?: string | null;
  nicheTag?: string | null;
}): Promise<WatchlistChannelRecord> {
  const db = await ensureDbReady();
  const workspaceId = input.workspaceId ?? 'default';
  const now = new Date().toISOString();
  await db
    .insert(watchlistChannels)
    .values({
      workspaceId,
      channelId: input.channelId,
      handle: input.handle ?? null,
      title: input.title,
      avatarUrl: input.avatarUrl ?? null,
      nicheTag: input.nicheTag ?? null,
      addedAt: now,
      lastCheckedAt: now,
    })
    .onConflictDoUpdate({
      target: [watchlistChannels.workspaceId, watchlistChannels.channelId],
      set: {
        handle: input.handle ?? null,
        title: input.title,
        avatarUrl: input.avatarUrl ?? null,
        nicheTag: input.nicheTag ?? null,
      },
    });

  const rows = await db
    .select()
    .from(watchlistChannels)
    .where(
      and(
        eq(watchlistChannels.workspaceId, workspaceId),
        eq(watchlistChannels.channelId, input.channelId),
      ),
    )
    .limit(1);
  const r = rows[0]!;
  return {
    channelId: r.channelId,
    handle: r.handle,
    title: r.title,
    avatarUrl: r.avatarUrl,
    nicheTag: r.nicheTag,
    addedAt: r.addedAt,
    lastCheckedAt: r.lastCheckedAt,
  };
}

export async function touchWatchlistChannel(
  channelId: string,
  workspaceId = 'default',
): Promise<void> {
  const db = await ensureDbReady();
  await db
    .update(watchlistChannels)
    .set({ lastCheckedAt: new Date().toISOString() })
    .where(
      and(
        eq(watchlistChannels.workspaceId, workspaceId),
        eq(watchlistChannels.channelId, channelId),
      ),
    );
}

export async function removeWatchlistChannel(
  channelId: string,
  workspaceId = 'default',
): Promise<boolean> {
  const db = await ensureDbReady();
  const present = await isChannelInWatchlist(channelId, workspaceId);
  if (!present) return false;
  await db
    .delete(watchlistChannels)
    .where(
      and(
        eq(watchlistChannels.workspaceId, workspaceId),
        eq(watchlistChannels.channelId, channelId),
      ),
    );
  return true;
}

export async function saveAiAnalysis(input: {
  workspaceId?: string;
  videoId: string;
  taskType: AiTaskType;
  provider: AiProviderId;
  model: string;
  result: AiAnalysisRecord['result'];
}): Promise<AiAnalysisRecord> {
  const db = await ensureDbReady();
  const workspaceId = input.workspaceId ?? 'default';
  const createdAt = new Date().toISOString();
  const resultJson = JSON.stringify(input.result);

  const inserted = await db
    .insert(aiAnalyses)
    .values({
      workspaceId,
      videoId: input.videoId,
      taskType: input.taskType,
      provider: input.provider,
      model: input.model,
      resultJson,
      createdAt,
    })
    .returning();

  const row = inserted[0]!;
  return {
    id: row.id,
    videoId: row.videoId,
    taskType: row.taskType as AiTaskType,
    provider: row.provider as AiProviderId,
    model: row.model,
    result: input.result,
    createdAt: row.createdAt,
  };
}

export async function getAiAnalysesForVideo(
  videoId: string,
  workspaceId = 'default',
): Promise<AiAnalysisRecord[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(aiAnalyses)
    .where(
      and(
        eq(aiAnalyses.workspaceId, workspaceId),
        eq(aiAnalyses.videoId, videoId),
      ),
    )
    .orderBy(desc(aiAnalyses.id));

  return rows.map((r) => {
    let parsed: AiAnalysisRecord['result'] = { rawMarkdown: r.resultJson };
    try {
      parsed = JSON.parse(r.resultJson) as AiAnalysisRecord['result'];
    } catch {
      // Keep fallback rawMarkdown
    }
    return {
      id: r.id,
      videoId: r.videoId,
      taskType: r.taskType as AiTaskType,
      provider: r.provider as AiProviderId,
      model: r.model,
      result: parsed,
      createdAt: r.createdAt,
    };
  });
}

export async function saveAuditRun(
  audit: DemonetizationAuditResult,
  workspaceId = 'default',
): Promise<AuditRunRecord> {
  const db = await ensureDbReady();
  const id = `arun_${crypto.randomBytes(8).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const storedAudit: DemonetizationAuditResult = {
    ...audit,
    auditRunId: id,
  };

  await db.insert(auditRuns).values({
    id,
    workspaceId,
    channelId: audit.channel.id,
    payloadJson: JSON.stringify(storedAudit),
    createdAt,
  });

  return {
    id,
    workspaceId,
    channelId: audit.channel.id,
    audit: storedAudit,
    createdAt,
  };
}

export async function getAuditRun(
  id: string,
  workspaceId = 'default',
): Promise<AuditRunRecord | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(auditRuns)
    .where(and(eq(auditRuns.id, id), eq(auditRuns.workspaceId, workspaceId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  try {
    const audit = JSON.parse(row.payloadJson) as DemonetizationAuditResult;
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      channelId: row.channelId,
      audit,
      createdAt: row.createdAt,
    };
  } catch {
    return null;
  }
}

export async function listAuditRuns(
  workspaceId = 'default',
  limit = 25,
): Promise<AuditRunRecord[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(auditRuns)
    .where(eq(auditRuns.workspaceId, workspaceId))
    .orderBy(desc(auditRuns.createdAt))
    .limit(Math.max(1, Math.min(100, limit)));

  const out: AuditRunRecord[] = [];
  for (const row of rows) {
    try {
      const audit = JSON.parse(row.payloadJson) as DemonetizationAuditResult;
      out.push({
        id: row.id,
        workspaceId: row.workspaceId,
        channelId: row.channelId,
        audit,
        createdAt: row.createdAt,
      });
    } catch {
      // Skip malformed historical rows
    }
  }
  return out;
}

export async function updateAuditRun(
  id: string,
  workspaceId: string,
  audit: DemonetizationAuditResult,
): Promise<AuditRunRecord | null> {
  const db = await ensureDbReady();
  const existing = await getAuditRun(id, workspaceId);
  if (!existing) return null;

  const updatedAudit: DemonetizationAuditResult = {
    ...audit,
    auditRunId: id,
  };
  await db
    .update(auditRuns)
    .set({ payloadJson: JSON.stringify(updatedAudit) })
    .where(and(eq(auditRuns.id, id), eq(auditRuns.workspaceId, workspaceId)));

  return {
    ...existing,
    audit: updatedAudit,
  };
}

const DEFAULT_SETTINGS: StoredSettings = {
  dataMode: 'hybrid',
  youtubeApiKey: '',
  aiProvider: 'gemini',
  aiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  anthropicApiKey: '',
  geminiApiKey: '',
  openrouterApiKey: '',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  customBaseUrl: '',
  customApiKey: '',
  defaultHl: 'en',
  defaultGl: 'US',
};

export function maskSecret(secret: string): string | null {
  const trimmed = secret.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function getStoredSettings(): Promise<StoredSettings> {
  const db = await ensureDbReady();
  const rows = await db.select().from(settings);
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const read = (key: keyof StoredSettings, envFallback?: string): string => {
    const val = map.get(key);
    if (val !== undefined && val !== '') return val;
    if (envFallback) return envFallback.trim();
    return String(DEFAULT_SETTINGS[key]);
  };

  return {
    dataMode: (read('dataMode') as DataMode) || 'hybrid',
    youtubeApiKey: read('youtubeApiKey', process.env.YOUTUBE_API_KEY),
    aiProvider: (read('aiProvider') as AiProviderId) || 'gemini',
    aiModel: read('aiModel'),
    openaiApiKey: read('openaiApiKey', process.env.OPENAI_API_KEY),
    anthropicApiKey: read('anthropicApiKey', process.env.ANTHROPIC_API_KEY),
    geminiApiKey: read('geminiApiKey', process.env.GEMINI_API_KEY),
    openrouterApiKey: read('openrouterApiKey', process.env.OPENROUTER_API_KEY),
    ollamaBaseUrl: read('ollamaBaseUrl', process.env.OLLAMA_BASE_URL),
    customBaseUrl: read('customBaseUrl'),
    customApiKey: read('customApiKey'),
    defaultHl: read('defaultHl') || 'en',
    defaultGl: read('defaultGl') || 'US',
  };
}

export function isAiProviderConfigured(stored: StoredSettings): boolean {
  switch (stored.aiProvider) {
    case 'openai':
      return Boolean(stored.openaiApiKey);
    case 'anthropic':
      return Boolean(stored.anthropicApiKey);
    case 'gemini':
      return Boolean(stored.geminiApiKey);
    case 'openrouter':
      return Boolean(stored.openrouterApiKey);
    case 'ollama':
      return Boolean(stored.ollamaBaseUrl);
    case 'custom':
      return Boolean(stored.customBaseUrl);
    default:
      return false;
  }
}

export async function getPublicSettings(): Promise<AppSettings> {
  const s = await getStoredSettings();
  return {
    dataMode: s.dataMode,
    hasYoutubeApiKey: Boolean(s.youtubeApiKey),
    youtubeApiKeyMasked: maskSecret(s.youtubeApiKey),
    aiProvider: s.aiProvider,
    aiModel: s.aiModel,
    aiConfigured: isAiProviderConfigured(s),
    hasOpenaiApiKey: Boolean(s.openaiApiKey),
    openaiApiKeyMasked: maskSecret(s.openaiApiKey),
    hasAnthropicApiKey: Boolean(s.anthropicApiKey),
    anthropicApiKeyMasked: maskSecret(s.anthropicApiKey),
    hasGeminiApiKey: Boolean(s.geminiApiKey),
    geminiApiKeyMasked: maskSecret(s.geminiApiKey),
    hasOpenrouterApiKey: Boolean(s.openrouterApiKey),
    openrouterApiKeyMasked: maskSecret(s.openrouterApiKey),
    ollamaBaseUrl: s.ollamaBaseUrl,
    customBaseUrl: s.customBaseUrl,
    hasCustomApiKey: Boolean(s.customApiKey),
    customApiKeyMasked: maskSecret(s.customApiKey),
    defaultHl: s.defaultHl,
    defaultGl: s.defaultGl,
  };
}

export async function updateSettings(
  input: UpdateSettingsInput,
): Promise<AppSettings> {
  const db = await ensureDbReady();
  const now = new Date().toISOString();

  const entries: Array<[string, string | undefined]> = [
    ['dataMode', input.dataMode],
    ['aiProvider', input.aiProvider],
    ['aiModel', input.aiModel],
    ['ollamaBaseUrl', input.ollamaBaseUrl],
    ['customBaseUrl', input.customBaseUrl],
    ['defaultHl', input.defaultHl],
    ['defaultGl', input.defaultGl],
    ['youtubeApiKey', input.clearYoutubeApiKey ? '' : input.youtubeApiKey?.trim() || undefined],
    ['openaiApiKey', input.clearOpenaiApiKey ? '' : input.openaiApiKey?.trim() || undefined],
    ['anthropicApiKey', input.clearAnthropicApiKey ? '' : input.anthropicApiKey?.trim() || undefined],
    ['geminiApiKey', input.clearGeminiApiKey ? '' : input.geminiApiKey?.trim() || undefined],
    ['openrouterApiKey', input.clearOpenrouterApiKey ? '' : input.openrouterApiKey?.trim() || undefined],
    ['customApiKey', input.clearCustomApiKey ? '' : input.customApiKey?.trim() || undefined],
  ];

  for (const [key, value] of entries) {
    if (value === undefined) continue;
    await db
      .insert(settings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value, updatedAt: now },
      });
  }

  return getPublicSettings();
}

function sanitizeReportSlugPart(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'channel';
}

function mapPublishedReportRow(
  row: typeof publishedAuditReports.$inferSelect,
): PublishedAuditReportRecord | null {
  try {
    const audit = JSON.parse(row.payloadJson) as DemonetizationAuditResult;
    return {
      slug: row.slug,
      workspaceId: row.workspaceId,
      channelId: row.channelId,
      channelTitle: row.channelTitle,
      channelHandle: row.channelHandle,
      overallRiskScore: row.overallRiskScore,
      verdict: row.verdict as DemonetizationVerdict,
      audit,
      createdAt: row.createdAt,
    };
  } catch {
    return null;
  }
}

export async function publishAuditReport(
  audit: DemonetizationAuditResult,
  workspaceId = 'default',
): Promise<PublishedAuditReportRecord> {
  const db = await ensureDbReady();
  const base = sanitizeReportSlugPart(
    audit.channel.handle || audit.channel.title || audit.channel.id,
  );
  const suffix = crypto.randomBytes(3).toString('hex');
  const slug = `${base}-${suffix}`;
  const createdAt = new Date().toISOString();

  await db.insert(publishedAuditReports).values({
    slug,
    workspaceId,
    channelId: audit.channel.id,
    channelTitle: audit.channel.title,
    channelHandle: audit.channel.handle,
    overallRiskScore: audit.overallRiskScore,
    verdict: audit.verdict,
    payloadJson: JSON.stringify(audit),
    createdAt,
  });

  return {
    slug,
    workspaceId,
    channelId: audit.channel.id,
    channelTitle: audit.channel.title,
    channelHandle: audit.channel.handle,
    overallRiskScore: audit.overallRiskScore,
    verdict: audit.verdict,
    audit,
    createdAt,
  };
}

export async function getPublishedAuditReport(
  slug: string,
): Promise<PublishedAuditReportRecord | null> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(publishedAuditReports)
    .where(eq(publishedAuditReports.slug, slug))
    .limit(1);
  return rows[0] ? mapPublishedReportRow(rows[0]) : null;
}

export async function listPublishedAuditReports(
  workspaceId = 'default',
  limit = 20,
): Promise<PublishedAuditReportRecord[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(publishedAuditReports)
    .where(eq(publishedAuditReports.workspaceId, workspaceId))
    .orderBy(desc(publishedAuditReports.createdAt))
    .limit(limit);
  return rows
    .map(mapPublishedReportRow)
    .filter((r): r is PublishedAuditReportRecord => r !== null);
}

function mapPortfolioRow(
  row: typeof portfolioMonitors.$inferSelect,
): PortfolioChannelRecord {
  const riskDelta =
    row.lastRiskScore !== null && row.previousRiskScore !== null
      ? row.lastRiskScore - row.previousRiskScore
      : null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    channelId: row.channelId,
    channelHandle: row.channelHandle,
    channelTitle: row.channelTitle,
    avatarUrl: row.avatarUrl,
    lastRiskScore: row.lastRiskScore,
    previousRiskScore: row.previousRiskScore,
    riskDelta,
    lastVerdict: (row.lastVerdict as DemonetizationVerdict | null) ?? null,
    lastAuditedAt: row.lastAuditedAt,
    createdAt: row.createdAt,
  };
}

export async function upsertPortfolioChannel(input: {
  workspaceId?: string;
  name?: string;
  channelId: string;
  channelHandle?: string | null;
  channelTitle: string;
  avatarUrl?: string | null;
}): Promise<PortfolioChannelRecord> {
  const db = await ensureDbReady();
  const workspaceId = input.workspaceId ?? 'default';
  const now = new Date().toISOString();
  const name = input.name?.trim() || 'Default Portfolio';

  await db
    .insert(portfolioMonitors)
    .values({
      workspaceId,
      name,
      channelId: input.channelId,
      channelHandle: input.channelHandle ?? null,
      channelTitle: input.channelTitle,
      avatarUrl: input.avatarUrl ?? null,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: [portfolioMonitors.workspaceId, portfolioMonitors.channelId],
      set: {
        name,
        channelHandle: input.channelHandle ?? null,
        channelTitle: input.channelTitle,
        avatarUrl: input.avatarUrl ?? null,
      },
    });

  const rows = await db
    .select()
    .from(portfolioMonitors)
    .where(
      and(
        eq(portfolioMonitors.workspaceId, workspaceId),
        eq(portfolioMonitors.channelId, input.channelId),
      ),
    )
    .limit(1);
  return mapPortfolioRow(rows[0]!);
}

export async function recordPortfolioAuditSnapshot(input: {
  workspaceId?: string;
  channel: ChannelSummary;
  overallRiskScore: number;
  verdict: DemonetizationVerdict;
  name?: string;
}): Promise<PortfolioChannelRecord> {
  const db = await ensureDbReady();
  const workspaceId = input.workspaceId ?? 'default';
  const existingRows = await db
    .select()
    .from(portfolioMonitors)
    .where(
      and(
        eq(portfolioMonitors.workspaceId, workspaceId),
        eq(portfolioMonitors.channelId, input.channel.id),
      ),
    )
    .limit(1);

  const existing = existingRows[0];
  const now = new Date().toISOString();

  if (!existing) {
    await db.insert(portfolioMonitors).values({
      workspaceId,
      name: input.name?.trim() || 'Default Portfolio',
      channelId: input.channel.id,
      channelHandle: input.channel.handle,
      channelTitle: input.channel.title,
      avatarUrl: input.channel.avatarUrl,
      lastRiskScore: input.overallRiskScore,
      previousRiskScore: null,
      lastVerdict: input.verdict,
      lastAuditedAt: now,
      createdAt: now,
    });
  } else {
    await db
      .update(portfolioMonitors)
      .set({
        channelHandle: input.channel.handle,
        channelTitle: input.channel.title,
        avatarUrl: input.channel.avatarUrl,
        previousRiskScore: existing.lastRiskScore,
        lastRiskScore: input.overallRiskScore,
        lastVerdict: input.verdict,
        lastAuditedAt: now,
      })
      .where(eq(portfolioMonitors.id, existing.id));
  }

  const updatedRows = await db
    .select()
    .from(portfolioMonitors)
    .where(
      and(
        eq(portfolioMonitors.workspaceId, workspaceId),
        eq(portfolioMonitors.channelId, input.channel.id),
      ),
    )
    .limit(1);
  return mapPortfolioRow(updatedRows[0]!);
}

export async function listPortfolioChannels(
  workspaceId = 'default',
): Promise<PortfolioChannelRecord[]> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(portfolioMonitors)
    .where(eq(portfolioMonitors.workspaceId, workspaceId))
    .orderBy(desc(portfolioMonitors.id));
  return rows.map(mapPortfolioRow);
}

export async function removePortfolioChannel(
  channelId: string,
  workspaceId = 'default',
): Promise<boolean> {
  const db = await ensureDbReady();
  const existing = await db
    .select({ id: portfolioMonitors.id })
    .from(portfolioMonitors)
    .where(
      and(
        eq(portfolioMonitors.workspaceId, workspaceId),
        eq(portfolioMonitors.channelId, channelId),
      ),
    )
    .limit(1);
  if (existing.length === 0) return false;
  await db
    .delete(portfolioMonitors)
    .where(eq(portfolioMonitors.id, existing[0]!.id));
  return true;
}
