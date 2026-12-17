export * from './types.js';
export * from './format.js';
export * as authSchema from './db/auth-schema.js';

export {
  isCloudMode,
  isVercelRuntime,
  requireVaultSecretForCloud,
  resolveDatabaseConfig,
  type ResolvedDatabaseConfig,
} from './config/runtime.js';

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
  listPortfolioChannels,
  listPublishedAuditReports,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  maskSecret,
  publishAuditReport,
  purgeExpiredCache,
  recordPortfolioAuditSnapshot,
  removePortfolioChannel,
  removeSavedOutlier,
  removeWatchlistChannel,
  saveAiAnalysis,
  saveAuditRun,
  saveOutlier,
  setCached,
  touchWatchlistChannel,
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
  sortVideosNewestFirst,
} from './analytics/outlier.js';

export { scoreVideoPackagingSeo } from './analytics/seo.js';

export {
  attachDemonetizationAiReview,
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
  expandKeywordSuggestions,
  fetchYouTubeSuggestions,
} from './youtube/suggest.js';

export {
  getSystemYouTubeApiKeyPool,
  HybridYouTubeClient,
  hybridYouTube,
} from './youtube/hybrid.js';

export {
  createProxiedFetch,
  createProxyPoolFromEnv,
  defaultProxyPool,
  maskProxyUrl,
  proxiedFetch,
  ProxyPool,
  type CreateProxiedFetchOptions,
} from './youtube/proxy.js';

export {
  assertSafeExternalUrl,
  isPrivateOrReservedIp,
  safeFetchExternal,
  SsrfBlockedError,
  type AssertSafeUrlOptions,
  type SafeFetchExternalOptions,
} from './security/ssrf.js';

export {
  checkRateLimit,
  hashClientIp,
  type CheckRateLimitInput,
  type CheckRateLimitResult,
} from './security/rate-limit.js';

export {
  decryptVaultSecret,
  encryptVaultSecret,
  generateGatewayApiKey,
  hashApiKey,
  resolveVaultMasterKey,
  verifyHmacSha256Signature,
  verifyPolarStandardWebhook,
} from './gateway/crypto.js';

export {
  getCatalogTool,
  listCatalogTools,
  TOOL_CATALOG,
  toPublicCatalogEntry,
  type CatalogToolEntry,
} from './gateway/catalog.js';

export {
  authenticateGatewayApiKey,
  chargeWorkspaceToolCall,
  commitWorkspaceCreditLedger,
  createGatewayApiKey,
  creditWorkspace,
  DEFAULT_DAILY_SPEND_CAP_MICROS,
  DEFAULT_STARTER_BALANCE_MICROS,
  DEFAULT_WORKSPACE_ID,
  deleteByokVaultSecret,
  ensureDefaultWorkspace,
  ensureUserWorkspace,
  ensureWorkspace,
  findMatchingVaultByok,
  FREE_AUDIT_TOOL_IDS,
  FREE_TRIAL_TOOL_IDS,
  getAllToolsTelemetry,
  getDecryptedByokSecret,
  getTodaySpendMicros,
  getWorkspace,
  listByokVaultSecrets,
  listCreditLedger,
  listGatewayApiKeys,
  listToolCallLogs,
  MAX_FREE_TRIAL_ACCOUNTS_PER_IP,
  recordToolCallLog,
  refundWorkspaceReservation,
  reserveWorkspaceExecution,
  revokeGatewayApiKey,
  setWorkspaceProStatus,
  updateWorkspaceSpendCap,
  upsertByokVaultSecret,
  type ReservedExecutionHandle,
} from './gateway/billing.js';

export {
  executeGatewayTool,
  type ExecuteGatewayToolRequest,
} from './gateway/executor.js';

export {
  processBillingWebhook,
  type BillingWebhookResult,
} from './gateway/webhooks.js';

export { createPolarCheckoutSession } from './gateway/polar.js';

export { renderLlmsTxt, renderSkillMd } from './gateway/llms.js';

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
