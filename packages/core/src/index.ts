export * from './types.js';
export * from './format.js';
export * as coreSchema from './db/schema.js';

export {
  resolveLocalDatabaseConfig,
  resolveLocalDbPath,
  toLibsqlFileUrl,
  type ResolvedDatabaseConfig,
} from './db/path.js';

export {
  configureDatabase,
  ensureDbReady,
  getDb,
  getRawLibsqlClient,
  getTableColumns,
  resolveDbPath,
  resetDbForTesting,
  type ContentLabDb,
  type DatabaseAdapterConfig,
} from './db/client.js';

export {
  addWatchlistChannel,
  clearCache,
  getAiAnalysesForVideo,
  getAuditRun,
  getCached,
  getCacheStats,
  getChannelById,
  getPublicSettings,
  getPublishedAuditReport,
  getSavedOutlier,
  getSavedVideoIds,
  getStoredSettings,
  getVideoById,
  getVideosByChannelId,
  getVideoSnapshots,
  isAiProviderConfigured,
  isChannelInWatchlist,
  listAuditRuns,
  listPortfolioChannels,
  listPublishedAuditReports,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  maskSecret,
  publishAuditReport,
  purgeExpiredCache,
  purgeStaleYouTubeData,
  recordPortfolioAuditSnapshot,
  removePortfolioChannel,
  removeSavedOutlier,
  removeWatchlistChannel,
  saveAiAnalysis,
  saveAuditRun,
  saveOutlier,
  setCached,
  touchWatchlistChannel,
  updateAuditRun,
  updateSavedOutlier,
  updateSettings,
  upsertChannel,
  upsertPortfolioChannel,
  upsertVideosAndSnapshots,
} from './db/repo.js';

export {
  aggregateChannelTitleInsights,
  classifyOutlierTier,
  computeChannelFormatBaseline,
  computeMedian,
  computeTrimmedMedian,
  computeVideoOutlierMetrics,
  extractTitlePatterns,
  getVideoAgeHours,
  hasReliablePublishDate,
  sortVideosNewestFirst,
} from './analytics/outlier.js';

export { buildChannelStrategyReport } from './analytics/channel-strategy.js';

export { analyzeYouTubeStudioCsv } from './analytics/studio-csv.js';

export { scoreVideoPackagingSeo } from './analytics/seo.js';

export { evaluateAdSuitabilityRisk } from './analytics/ad-suitability.js';
export type { EvaluateAdSuitabilityInput } from './analytics/ad-suitability.js';

export {
  buildThumbnailContactSheetBase64,
  composeRgbaThumbnailGrid,
  type RgbaTile,
  type ThumbnailContactSheet,
} from './analytics/thumbnail-grid.js';

export {
  attachDemonetizationAiReview,
  detectChannelProfile,
  evaluateDemonetizationRisk,
} from './analytics/demonetization.js';

export { evaluatePrePublishFlightCheck } from './analytics/pre-publish.js';

export {
  analyzeHeatmapRetention,
  extractHeatmapMarkersFromVideoInfo,
} from './analytics/heatmap.js';

export { mineCommentInsights } from './analytics/comments.js';

export {
  analyzeSponsorIntelligence,
  fetchSponsorBlockSegments,
} from './analytics/sponsors.js';

export {
  analyzeThumbnailsVisualSimilarity,
  compareTargetThumbnailAgainstPool,
  computeColorHistogramFromRgba,
  computeCombinedThumbnailSimilarity,
  computeCosineSimilarity,
  computeDHashFromRgba,
  computeDHashSimilarity,
  computePairwiseThumbnailSimilarity,
  decodeJpegBufferToVector,
  decodeThumbnailBase64ToVector,
  fetchSingleThumbnailVector,
  fetchThumbnailSampleVectors,
} from './analytics/thumbnail-similarity.js';

export {
  buildThumbnailFallbackUrl,
  parseChannelInput,
  parseDurationText,
  parseIso8601Duration,
  parseRelativeDateToIso,
  parseVideoId,
  parseViewCountText,
} from './youtube/parser.js';

export {
  getYouTubeFetch,
  setYouTubeFetch,
  youtubeFetch,
} from './youtube/transport.js';

export { fetchChannelRssFeed } from './youtube/rss.js';

export {
  fetchChannelAndVideosInnertube,
  fetchTranscriptInnertube,
  fetchVideoCommentsInnertube,
  fetchVideoDetailInnertube,
  fetchVideoHeatmapInnertube,
  resolveChannelIdInnertube,
  searchVideosInnertube,
} from './youtube/innertube.js';

export {
  fetchChannelAndVideosDataApi,
  fetchVideoDetailDataApi,
  searchVideosDataApi,
  testYouTubeApiKey,
  YouTubeDataApiError,
} from './youtube/data-api.js';

export {
  computeKeywordCompetitionMetrics,
  computePersonalizedKeywordScore,
  expandKeywordSuggestions,
  fetchYouTubeSuggestions,
  type KeywordChannelContext,
} from './youtube/suggest.js';

export {
  fetchYouTubeTrendsInterest,
  summarizeTrendsTimeline,
  type TrendsTimelineSummary,
} from './youtube/trends.js';

export {
  getSystemYouTubeApiKeyPool,
  HybridYouTubeClient,
  hybridYouTube,
} from './youtube/hybrid.js';

export {
  assertSafeExternalUrl,
  isPrivateOrReservedIp,
  safeFetchExternal,
  SsrfBlockedError,
  type AssertSafeUrlOptions,
  type SafeFetchExternalOptions,
} from './security/ssrf.js';

export {
  getCatalogTool,
  listCatalogTools,
  TOOL_CATALOG,
  toPublicCatalogEntry,
  type CatalogToolEntry,
} from './tools/catalog.js';

export {
  executeTool,
  runDefaultToolHandler,
  type ExecuteToolRequest,
  type ToolAiOverride,
} from './tools/executor.js';

export {
  DEFAULT_MODELS_BY_PROVIDER,
  fetchThumbnailAsBase64,
  resolveAiConfig,
  runAiCompletion,
  runAiCompletionWithVisionFallback,
  supportsVisionModel,
  testAiProvider,
  type AiCompletionRequest,
  type AiCompletionResponse,
  type AiPolicyOptions,
  type ResolvedAiConfig,
} from './ai/providers.js';

export {
  buildAiPromptForTask,
  buildDemonetizationAiPrompt,
  parseStructuredAiResponse,
  type AiPromptExtraIntel,
} from './ai/prompts.js';
