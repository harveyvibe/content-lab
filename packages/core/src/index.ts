export * from './types.js';
export * from './format.js';

export {
  ensureDbReady,
  getDb,
  resolveDbPath,
  resetDbForTesting,
} from './db/client.js';

export {
  addWatchlistChannel,
  clearCache,
  getAiAnalysesForVideo,
  getCached,
  getCacheStats,
  getChannelById,
  getPublicSettings,
  getSavedOutlier,
  getSavedVideoIds,
  getStoredSettings,
  getVideoById,
  getVideosByChannelId,
  getVideoSnapshots,
  isAiProviderConfigured,
  isChannelInWatchlist,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  maskSecret,
  purgeExpiredCache,
  removeSavedOutlier,
  removeWatchlistChannel,
  saveAiAnalysis,
  saveOutlier,
  setCached,
  touchWatchlistChannel,
  updateSavedOutlier,
  updateSettings,
  upsertChannel,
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
  sortVideosNewestFirst,
} from './analytics/outlier.js';

export { scoreVideoPackagingSeo } from './analytics/seo.js';

export {
  attachDemonetizationAiReview,
  evaluateDemonetizationRisk,
} from './analytics/demonetization.js';

export {
  analyzeThumbnailsVisualSimilarity,
  computeColorHistogramFromRgba,
  computeCosineSimilarity,
  computeDHashFromRgba,
  computeDHashSimilarity,
  computePairwiseThumbnailSimilarity,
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

export { fetchChannelRssFeed } from './youtube/rss.js';

export {
  fetchChannelAndVideosInnertube,
  fetchTranscriptInnertube,
  fetchVideoDetailInnertube,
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
  expandKeywordSuggestions,
  fetchYouTubeSuggestions,
} from './youtube/suggest.js';

export { HybridYouTubeClient, hybridYouTube } from './youtube/hybrid.js';

export {
  DEFAULT_MODELS_BY_PROVIDER,
  fetchThumbnailAsBase64,
  resolveAiConfig,
  runAiCompletion,
  testAiProvider,
} from './ai/providers.js';

export {
  buildAiPromptForTask,
  buildDemonetizationAiPrompt,
  parseStructuredAiResponse,
} from './ai/prompts.js';
