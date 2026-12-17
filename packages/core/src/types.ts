export type DataMode = 'hybrid' | 'innertube' | 'data_api';

export type VideoFormat = 'long' | 'short';

export type OutlierTier =
  | 'mega'
  | 'strong'
  | 'above_avg'
  | 'normal'
  | 'underperforming';

export type ConfidenceLevel = 'low' | 'medium' | 'high';

export type DataSourceType = 'innertube' | 'data_api' | 'rss' | 'cache';

export type UploadDateFilter = 'any' | 'today' | 'week' | 'month' | 'year';

export type SearchSortBy = 'outlier' | 'vph' | 'views' | 'recent';

export interface ChannelSummary {
  id: string;
  handle: string | null;
  title: string;
  description: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  subscriberCount: number | null;
  totalViews: number | null;
  videoCount: number | null;
  country: string | null;
  medianViewsLong: number | null;
  medianViewsShort: number | null;
  medianVphLong: number | null;
  fetchedAt: string;
  updatedAt: string;
}

export interface VideoRecord {
  id: string;
  channelId: string;
  channelTitle?: string | null;
  channelHandle?: string | null;
  channelAvatarUrl?: string | null;
  title: string;
  description: string | null;
  thumbnailUrl: string;
  publishedAt: string | null;
  publishedText: string | null;
  durationSeconds: number;
  isShort: boolean;
  viewCount: number;
  likeCount: number | null;
  commentCount: number | null;
  tags: string[];
  source: DataSourceType;
  fetchedAt: string;
  updatedAt: string;
}

export interface VideoSnapshot {
  id: number;
  videoId: string;
  title: string;
  thumbnailUrl: string;
  viewCount: number;
  likeCount: number | null;
  commentCount: number | null;
  capturedAt: string;
  titleChanged: boolean;
  thumbnailChanged: boolean;
}

export interface OutlierMetrics {
  outlierScore: number;
  baselineMedianViews: number;
  baselineMedianVph: number;
  ageHours: number;
  viewsPerHour: number;
  viewsPerDay: number;
  velocityRatio: number;
  logZScore: number;
  rankInLast10: number | null;
  engagementRate: number | null;
  confidence: ConfidenceLevel;
  tier: OutlierTier;
  sampleSize: number;
  formatCompared: VideoFormat;
}

export interface TitlePatterns {
  hasNumber: boolean;
  hasYear: boolean;
  hasQuestion: boolean;
  hasBrackets: boolean;
  hasNegation: boolean;
  hasTimeframe: boolean;
  hasFirstPerson: boolean;
  wordCount: number;
  charCount: number;
  uppercaseRatio: number;
}

export interface TitlePatternInsight {
  key: keyof Pick<
    TitlePatterns,
    | 'hasNumber'
    | 'hasYear'
    | 'hasQuestion'
    | 'hasBrackets'
    | 'hasNegation'
    | 'hasTimeframe'
    | 'hasFirstPerson'
  >;
  label: string;
  count: number;
  avgOutlierScore: number;
  liftVsChannel: number;
}

export interface SeoAuditItem {
  id: string;
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface SeoAuditResult {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  items: SeoAuditItem[];
}

export interface EnrichedVideo {
  video: VideoRecord;
  channel: ChannelSummary | null;
  outlier: OutlierMetrics;
  titlePatterns: TitlePatterns;
  seoAudit: SeoAuditResult;
  isSaved?: boolean;
}

export interface ChannelBreakdownResult {
  channel: ChannelSummary;
  videos: EnrichedVideo[];
  baselineLong: {
    medianViews: number;
    medianVph: number;
    sampleSize: number;
  };
  baselineShort: {
    medianViews: number;
    medianVph: number;
    sampleSize: number;
  };
  outlierHitRate: number;
  titleInsights: TitlePatternInsight[];
  sourceUsed: DataSourceType;
  rssEnrichedCount: number;
  inWatchlist: boolean;
  warnings: string[];
}

export interface NicheOutlierSearchFilters {
  query: string;
  format?: 'all' | VideoFormat;
  minOutlierScore?: number;
  uploadDate?: UploadDateFilter;
  sortBy?: SearchSortBy;
  hl?: string;
  gl?: string;
  limit?: number;
}

export interface NicheOutlierSearchResult {
  query: string;
  filters: Required<NicheOutlierSearchFilters>;
  videos: EnrichedVideo[];
  telemetry: {
    sourceUsed: DataSourceType;
    rawCandidates: number;
    channelsHydrated: number;
    cachedChannels: number;
    durationMs: number;
    warnings: string[];
  };
}

export interface TranscriptSegment {
  startMs: number;
  endMs: number;
  text: string;
}

export interface TranscriptResult {
  available: boolean;
  language: string | null;
  segments: TranscriptSegment[];
  fullText: string;
  reason?: string;
}

export interface SavedOutlierRecord {
  id: number;
  videoId: string;
  channelId: string;
  outlierScore: number;
  notes: string;
  tags: string[];
  savedAt: string;
  video?: VideoRecord | null;
  channel?: ChannelSummary | null;
}

export interface WatchlistChannelRecord {
  channelId: string;
  handle: string | null;
  title: string;
  avatarUrl: string | null;
  nicheTag: string | null;
  addedAt: string;
  lastCheckedAt: string | null;
}

export type AiProviderId =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'ollama'
  | 'custom';

export type AiTaskType =
  | 'outlier_breakdown'
  | 'thumbnail_audit'
  | 'packaging_remix'
  | 'hook_pacing';

export interface OutlierBreakdownAi {
  summary: string;
  whyItBlewUp: string[];
  topicVsPackagingSplit: string;
  curiosityGapMechanism: string;
  targetAudienceTrigger: string;
  repeatableFramework: string;
  actionableTakeaways: string[];
}

export interface ThumbnailAuditAi {
  overallScore: number;
  scores: {
    clarity: number;
    contrast: number;
    focalPoint: number;
    mobileLegibility: number;
    curiositySynergy: number;
  };
  strengths: string[];
  weaknesses: string[];
  titleThumbnailSynergy: string;
  redesignIdeas: string[];
}

export interface PackagingRemixAi {
  remixedTitles: Array<{
    title: string;
    archetype: string;
    reasoning: string;
  }>;
  thumbnailConcepts: Array<{
    concept: string;
    visualElements: string[];
    textOverlay: string;
  }>;
  openingHooks: Array<{
    style: string;
    script: string;
  }>;
}

export interface HookPacingAi {
  hookScore: number;
  hookType: string;
  first30SecondsBreakdown: string;
  openLoops: string[];
  pacingInsights: string[];
  scriptTemplate: string;
}

export interface AiAnalysisRecord {
  id: number;
  videoId: string;
  taskType: AiTaskType;
  provider: AiProviderId;
  model: string;
  result:
    | OutlierBreakdownAi
    | ThumbnailAuditAi
    | PackagingRemixAi
    | HookPacingAi
    | { rawMarkdown: string };
  rawText?: string;
  createdAt: string;
}

export interface VideoDetailResult {
  enriched: EnrichedVideo;
  snapshots: VideoSnapshot[];
  transcript: TranscriptResult;
  aiAnalyses: AiAnalysisRecord[];
  savedRecord: SavedOutlierRecord | null;
}

export interface KeywordSuggestion {
  keyword: string;
  category: 'direct' | 'question' | 'long_tail';
  modifier?: string;
  rank: number;
}

export interface KeywordCompetitionResult {
  keyword: string;
  demandProxy: number;
  competitionScore: number;
  opportunityScore: number;
  verdict: 'high_opportunity' | 'balanced' | 'saturated';
  smallChannelBreakthroughs: number;
  medianTopViews: number;
  topVideos: EnrichedVideo[];
}

export interface KeywordResearchResult {
  seed: string;
  hl: string;
  gl: string;
  suggestions: KeywordSuggestion[];
  competition: KeywordCompetitionResult | null;
  fetchedAt: string;
}

export interface StoredSettings {
  dataMode: DataMode;
  youtubeApiKey: string;
  aiProvider: AiProviderId;
  aiModel: string;
  openaiApiKey: string;
  anthropicApiKey: string;
  geminiApiKey: string;
  openrouterApiKey: string;
  ollamaBaseUrl: string;
  customBaseUrl: string;
  customApiKey: string;
  defaultHl: string;
  defaultGl: string;
}

export interface AppSettings {
  dataMode: DataMode;
  hasYoutubeApiKey: boolean;
  youtubeApiKeyMasked: string | null;
  aiProvider: AiProviderId;
  aiModel: string;
  aiConfigured: boolean;
  hasOpenaiApiKey: boolean;
  openaiApiKeyMasked: string | null;
  hasAnthropicApiKey: boolean;
  anthropicApiKeyMasked: string | null;
  hasGeminiApiKey: boolean;
  geminiApiKeyMasked: string | null;
  hasOpenrouterApiKey: boolean;
  openrouterApiKeyMasked: string | null;
  ollamaBaseUrl: string;
  customBaseUrl: string;
  hasCustomApiKey: boolean;
  customApiKeyMasked: string | null;
  defaultHl: string;
  defaultGl: string;
}

export interface UpdateSettingsInput {
  dataMode?: DataMode;
  youtubeApiKey?: string;
  clearYoutubeApiKey?: boolean;
  aiProvider?: AiProviderId;
  aiModel?: string;
  openaiApiKey?: string;
  clearOpenaiApiKey?: boolean;
  anthropicApiKey?: string;
  clearAnthropicApiKey?: boolean;
  geminiApiKey?: string;
  clearGeminiApiKey?: boolean;
  openrouterApiKey?: string;
  clearOpenrouterApiKey?: boolean;
  ollamaBaseUrl?: string;
  customBaseUrl?: string;
  customApiKey?: string;
  clearCustomApiKey?: boolean;
  defaultHl?: string;
  defaultGl?: string;
}

export type RiskLevel = 'safe' | 'warning' | 'high_risk';

export type DemonetizationVerdict =
  | 'low_risk'
  | 'moderate_risk'
  | 'high_risk'
  | 'critical_risk';

export type DemonetizationSignalId =
  | 'repetitive_thumbnails'
  | 'repetitive_titles'
  | 'uniform_duration'
  | 'upload_velocity'
  | 'repetitive_scripts'
  | 'lack_of_opinion'
  | 'low_format_diversity'
  | 'weak_brand_identity'
  | 'ai_voice_human_presence';

export interface DemonetizationSignalResult {
  id: DemonetizationSignalId;
  name: string;
  status: RiskLevel;
  riskScore: number;
  weight: number;
  metricValue: string;
  evidence: string;
  recommendation: string;
  dataSource: 'automated';
}

export interface DemonetizationProtectiveMove {
  priority: number;
  title: string;
  action: string;
  impactedSignals: DemonetizationSignalId[];
}

export interface DemonetizationAiReview {
  reviewerPerspective: string;
  topTriggers: string[];
  channelStrengths: string[];
  thirtyDayActionPlan: string[];
}

export interface DemonetizationAuditResult {
  auditRunId?: string;
  channel: ChannelSummary;
  overallRiskScore: number;
  verdict: DemonetizationVerdict;
  redFlagCount: number;
  warningCount: number;
  safeCount: number;
  signals: DemonetizationSignalResult[];
  protectiveMoves: DemonetizationProtectiveMove[];
  sampledVideosCount: number;
  sampledThumbnailsCount: number;
  sampledTranscriptsCount: number;
  thumbnailSimilarityAvg: number | null;
  thumbnailSamples: Array<{
    videoId: string;
    title: string;
    thumbnailUrl: string;
  }>;
  disclaimer: string;
  aiDeepReview: DemonetizationAiReview | null;
  auditedAt: string;
}

export type PrePublishCheckId =
  | 'thumbnail_similarity'
  | 'title_repetition'
  | 'script_originality'
  | 'duration_monotony'
  | 'upload_cadence';

export type PrePublishVerdict =
  | 'clear_for_takeoff'
  | 'caution_revise'
  | 'hold_high_risk';

export interface PrePublishCheckInput {
  channel: string;
  title: string;
  script?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
  thumbnailBase64?: string;
}

export interface PrePublishCheckItem {
  id: PrePublishCheckId;
  name: string;
  status: RiskLevel;
  riskScore: number;
  weight: number;
  metricValue: string;
  evidence: string;
  recommendation: string;
}

export interface PrePublishFlightResult {
  channel: ChannelSummary;
  draftTitle: string;
  flightScore: number;
  riskScore: number;
  verdict: PrePublishVerdict;
  closestThumbnailMatch: {
    videoId: string;
    title: string;
    thumbnailUrl: string;
    similarity: number;
  } | null;
  closestTitleMatch: {
    videoId: string;
    title: string;
    similarity: number;
  } | null;
  checks: PrePublishCheckItem[];
  actionChecklist: string[];
  comparedVideosCount: number;
  checkedAt: string;
}

export interface PublishedAuditReportRecord {
  slug: string;
  workspaceId: string;
  channelId: string;
  channelTitle: string;
  channelHandle: string | null;
  overallRiskScore: number;
  verdict: DemonetizationVerdict;
  audit: DemonetizationAuditResult;
  createdAt: string;
}

export interface AuditRunRecord {
  id: string;
  workspaceId: string;
  channelId: string;
  audit: DemonetizationAuditResult;
  createdAt: string;
}

export interface PortfolioChannelRecord {
  id: number;
  workspaceId: string;
  name: string;
  channelId: string;
  channelHandle: string | null;
  channelTitle: string;
  avatarUrl: string | null;
  lastRiskScore: number | null;
  previousRiskScore: number | null;
  riskDelta: number | null;
  lastVerdict: DemonetizationVerdict | null;
  lastAuditedAt: string | null;
  createdAt: string;
}

export interface PortfolioAuditBatchResult {
  auditedCount: number;
  failedCount: number;
  avgRiskScore: number;
  highRiskChannelsCount: number;
  items: Array<{
    channel: string;
    record?: PortfolioChannelRecord;
    audit?: DemonetizationAuditResult;
    error?: string;
  }>;
  auditedAt: string;
}

export interface HeatmapMarkerPoint {
  startMs: number;
  durationMs: number;
  intensity: number;
}

export interface HeatmapPeakInsight {
  rank: number;
  startMs: number;
  endMs: number;
  timestampLabel: string;
  intensity: number;
  transcriptExcerpt: string;
}

export interface VideoHeatmapResult {
  videoId: string;
  available: boolean;
  markers: HeatmapMarkerPoint[];
  peaks: HeatmapPeakInsight[];
  avgIntensity: number;
  hookIntensity: number | null;
  reason?: string;
}

export interface VideoCommentItem {
  id: string;
  author: string;
  text: string;
  likeCount: number;
  replyCount: number;
  publishedText: string | null;
  isPinned: boolean;
  isHearted: boolean;
  isCreator: boolean;
}

export interface CommentIdeaCluster {
  topic: string;
  mentions: number;
  sampleQuotes: string[];
  suggestedAngle: string;
}

export interface CommentMiningResult {
  videoId: string;
  available: boolean;
  totalSampled: number;
  unansweredQuestions: VideoCommentItem[];
  painPointsAndRequests: VideoCommentItem[];
  objectionsAndDebates: VideoCommentItem[];
  ideaClusters: CommentIdeaCluster[];
  topComments: VideoCommentItem[];
  reason?: string;
}

export type SponsorPlacementBucket =
  | 'none'
  | 'pre_roll'
  | 'early_mid'
  | 'mid_roll'
  | 'late_roll';

export interface SponsorSegmentItem {
  uuid: string;
  category: string;
  actionType: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  placementPct: number | null;
  transcriptExcerpt: string;
}

export interface SponsorIntelResult {
  videoId: string;
  hasPaidSponsor: boolean;
  totalSponsorSeconds: number;
  sponsorSharePct: number;
  placementBucket: SponsorPlacementBucket;
  detectedBrands: string[];
  promoDomains: string[];
  couponCodes: string[];
  segments: SponsorSegmentItem[];
  sourceNotes: string[];
}

export type ToolCategory =
  | 'ypp_shield'
  | 'youtube_intel'
  | 'ai_studio'
  | 'workspace';

export type GatewayBillingMode =
  | 'free'
  | 'local_free'
  | 'byok_free'
  | 'free_audit'
  | 'free_trial'
  | 'pro_included'
  | 'credit_charged'
  | 'miss_free'
  | 'denied';

export type CheckoutPackId = 'pack_5' | 'pack_20' | 'pack_50' | 'pro_monthly';

export type GatewayTransport = 'rest' | 'mcp_http' | 'mcp_stdio' | 'cli' | 'web';

export type ByokVaultProvider =
  | 'youtube'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'custom';

export interface ToolParameterDoc {
  name: string;
  type: string;
  required: boolean;
  description: string;
  defaultValue?: unknown;
}

export interface ToolTelemetrySummary {
  totalCalls: number;
  successCalls: number;
  missCalls: number;
  errorCalls: number;
  successRatePct: number;
  avgLatencyMs: number;
}

export interface ToolCatalogPublicEntry {
  id: string;
  mcpName: string;
  name: string;
  category: ToolCategory;
  description: string;
  priceUsdMicros: number;
  priceDisplay: string;
  byokFree: boolean;
  byokProviders: ByokVaultProvider[];
  cacheable: boolean;
  cacheTtlSec: number;
  parameters: ToolParameterDoc[];
  sampleInput: Record<string, unknown>;
  sampleOutput: Record<string, unknown>;
  telemetry: ToolTelemetrySummary;
}

export interface GatewayWorkspaceRecord {
  id: string;
  ownerUserId: string | null;
  name: string;
  plan: string;
  balanceMicros: number;
  dailySpendCapMicros: number;
  freeAuditsLimit: number;
  freeAuditsUsed: number;
  freeTrialsLimit: number;
  freeTrialsUsed: number;
  proExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayApiKeyRecord {
  id: string;
  workspaceId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ByokVaultEntryRecord {
  id: number;
  workspaceId: string;
  provider: ByokVaultProvider;
  maskedPreview: string;
  updatedAt: string;
}

export interface CreditLedgerRecord {
  id: number;
  workspaceId: string;
  entryType: 'starter_grant' | 'topup' | 'tool_charge' | 'refund' | 'adjustment';
  amountMicros: number;
  balanceAfterMicros: number;
  toolId: string | null;
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface GatewayCallLogRecord {
  id: number;
  workspaceId: string;
  apiKeyId: string | null;
  toolId: string;
  transport: GatewayTransport;
  status: 'ok' | 'miss' | 'error' | 'denied';
  billingMode: GatewayBillingMode;
  costMicros: number;
  latencyMs: number;
  cacheHit: boolean;
  errorMessage: string | null;
  createdAt: string;
}

export interface GatewayExecutionMeta {
  toolId: string;
  mcpName: string;
  workspaceId: string;
  billingMode: GatewayBillingMode;
  costMicros: number;
  costUsdDisplay: string;
  balanceMicros: number;
  balanceUsdDisplay: string;
  todaySpendMicros: number;
  dailySpendCapMicros: number;
  freeAuditsRemaining: number;
  freeTrialsRemaining: number;
  latencyMs: number;
  cacheHit: boolean;
}

export interface GatewayExecutionResult<T = unknown> {
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  data?: T;
  meta?: GatewayExecutionMeta;
}

export interface ProxyPoolStats {
  enabled: boolean;
  totalProxies: number;
  healthyProxies: number;
  proxies: Array<{
    maskedUrl: string;
    healthy: boolean;
    successCount: number;
    failCount: number;
    cooldownUntil: string | null;
  }>;
}

