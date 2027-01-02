import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const channels = sqliteTable('channels', {
  id: text('id').primaryKey(),
  handle: text('handle'),
  title: text('title').notNull(),
  description: text('description'),
  avatarUrl: text('avatar_url'),
  bannerUrl: text('banner_url'),
  subscriberCount: integer('subscriber_count'),
  totalViews: integer('total_views'),
  videoCount: integer('video_count'),
  country: text('country'),
  medianViewsLong: integer('median_views_long'),
  medianViewsShort: integer('median_views_short'),
  medianVphLong: real('median_vph_long'),
  metadataJson: text('metadata_json'),
  fetchedAt: text('fetched_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const videos = sqliteTable(
  'videos',
  {
    id: text('id').primaryKey(),
    channelId: text('channel_id').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    thumbnailUrl: text('thumbnail_url').notNull(),
    publishedAt: text('published_at'),
    publishedText: text('published_text'),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    isShort: integer('is_short').notNull().default(0),
    viewCount: integer('view_count').notNull().default(0),
    likeCount: integer('like_count'),
    commentCount: integer('comment_count'),
    tagsJson: text('tags_json').notNull().default('[]'),
    metadataJson: text('metadata_json'),
    source: text('source').notNull().default('innertube'),
    fetchedAt: text('fetched_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_videos_channel_id').on(table.channelId)],
);

export const videoSnapshots = sqliteTable(
  'video_snapshots',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    videoId: text('video_id').notNull(),
    title: text('title').notNull(),
    thumbnailUrl: text('thumbnail_url').notNull(),
    viewCount: integer('view_count').notNull().default(0),
    likeCount: integer('like_count'),
    commentCount: integer('comment_count'),
    capturedAt: text('captured_at').notNull(),
    titleChanged: integer('title_changed').notNull().default(0),
    thumbnailChanged: integer('thumbnail_changed').notNull().default(0),
  },
  (table) => [index('idx_snapshots_video_id').on(table.videoId)],
);

export const savedOutliers = sqliteTable(
  'saved_outliers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull().default('default'),
    videoId: text('video_id').notNull(),
    channelId: text('channel_id').notNull(),
    outlierScore: real('outlier_score').notNull().default(1),
    notes: text('notes').notNull().default(''),
    tagsJson: text('tags_json').notNull().default('[]'),
    savedAt: text('saved_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_saved_outliers_workspace_video').on(
      table.workspaceId,
      table.videoId,
    ),
  ],
);

export const watchlistChannels = sqliteTable(
  'watchlist_channels',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull().default('default'),
    channelId: text('channel_id').notNull(),
    handle: text('handle'),
    title: text('title').notNull(),
    avatarUrl: text('avatar_url'),
    nicheTag: text('niche_tag'),
    addedAt: text('added_at').notNull(),
    lastCheckedAt: text('last_checked_at'),
  },
  (table) => [
    uniqueIndex('idx_watchlist_workspace_channel').on(
      table.workspaceId,
      table.channelId,
    ),
  ],
);

export const aiAnalyses = sqliteTable(
  'ai_analyses',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull().default('default'),
    videoId: text('video_id').notNull(),
    taskType: text('task_type').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    resultJson: text('result_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_ai_analyses_video_id').on(table.videoId),
    index('idx_ai_analyses_workspace_video').on(
      table.workspaceId,
      table.videoId,
    ),
  ],
);

export const cacheEntries = sqliteTable('cache_entries', {
  key: text('key').primaryKey(),
  payloadJson: text('payload_json').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const publishedAuditReports = sqliteTable(
  'published_audit_reports',
  {
    slug: text('slug').primaryKey(),
    workspaceId: text('workspace_id').notNull().default('default'),
    channelId: text('channel_id').notNull(),
    channelTitle: text('channel_title').notNull(),
    channelHandle: text('channel_handle'),
    overallRiskScore: integer('overall_risk_score').notNull(),
    verdict: text('verdict').notNull(),
    payloadJson: text('payload_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_published_reports_channel').on(table.channelId)],
);

export const portfolioMonitors = sqliteTable(
  'portfolio_monitors',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: text('workspace_id').notNull().default('default'),
    name: text('name').notNull(),
    channelId: text('channel_id').notNull(),
    channelHandle: text('channel_handle'),
    channelTitle: text('channel_title').notNull(),
    avatarUrl: text('avatar_url'),
    lastRiskScore: integer('last_risk_score'),
    previousRiskScore: integer('previous_risk_score'),
    lastVerdict: text('last_verdict'),
    lastAuditedAt: text('last_audited_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_portfolio_workspace_channel').on(
      table.workspaceId,
      table.channelId,
    ),
  ],
);

export const auditRuns = sqliteTable(
  'audit_runs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    channelId: text('channel_id').notNull(),
    payloadJson: text('payload_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_audit_runs_workspace_created').on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);
