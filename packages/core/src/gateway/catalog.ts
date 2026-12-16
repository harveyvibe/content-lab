import { z, type ZodRawShape } from 'zod';
import { formatMicroUsd } from '../format.js';
import type {
  ByokVaultProvider,
  ToolCatalogPublicEntry,
  ToolCategory,
  ToolParameterDoc,
  ToolTelemetrySummary,
} from '../types.js';

export interface CatalogToolEntry {
  id: string;
  mcpName: string;
  name: string;
  category: ToolCategory;
  description: string;
  priceUsdMicros: number;
  byokFree: boolean;
  byokProviders: ByokVaultProvider[];
  cacheable: boolean;
  cacheTtlSec: number;
  zodShape: ZodRawShape;
  inputSchema: z.ZodObject<ZodRawShape>;
  parameters: ToolParameterDoc[];
  sampleInput: Record<string, unknown>;
  sampleOutput: Record<string, unknown>;
}

function makeTool<T extends ZodRawShape>(
  def: Omit<CatalogToolEntry, 'zodShape' | 'inputSchema'> & { zodShape: T },
): CatalogToolEntry {
  return {
    ...def,
    zodShape: def.zodShape,
    inputSchema: z.object(def.zodShape),
  };
}

export const TOOL_CATALOG: CatalogToolEntry[] = [
  makeTool({
    id: 'youtube.search_niche_outliers',
    mcpName: 'search_niche_outliers',
    name: 'Search Niche Outliers',
    category: 'youtube_intel',
    description:
      'Discover breakout YouTube videos for any keyword or niche, scored against each channel trimmed median baseline (Outlier Multiplier, Views Per Hour, 1-of-10 rank).',
    priceUsdMicros: 8000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 7200,
    zodShape: {
      query: z.string().min(1).describe('Topic or niche search query'),
      limit: z.number().int().min(4).max(30).optional().default(12),
      minOutlierScore: z.number().min(0).optional().default(1.5),
      format: z.enum(['all', 'long', 'short']).optional().default('all'),
      uploadDate: z
        .enum(['any', 'today', 'week', 'month', 'year'])
        .optional()
        .default('any'),
      sortBy: z
        .enum(['outlier', 'vph', 'views', 'recent'])
        .optional()
        .default('outlier'),
      hl: z.string().optional().default('en'),
      gl: z.string().optional().default('US'),
    },
    parameters: [
      { name: 'query', type: 'string', required: true, description: 'Topic or niche query' },
      { name: 'limit', type: 'number', required: false, defaultValue: 12, description: 'Max results (4-30)' },
      { name: 'minOutlierScore', type: 'number', required: false, defaultValue: 1.5, description: 'Minimum multiplier' },
      { name: 'format', type: 'enum', required: false, defaultValue: 'all', description: 'all | long | short' },
      { name: 'uploadDate', type: 'enum', required: false, defaultValue: 'any', description: 'any | today | week | month | year' },
      { name: 'sortBy', type: 'enum', required: false, defaultValue: 'outlier', description: 'outlier | vph | views | recent' },
    ],
    sampleInput: { query: 'AI coding agents', limit: 8, minOutlierScore: 1.5 },
    sampleOutput: {
      query: 'AI coding agents',
      count: 6,
      outliers: [{ videoId: 'abc123xyz99', outlierScore: 6.4, tier: 'strong', viewsPerHour: 1420 }],
    },
  }),
  makeTool({
    id: 'youtube.analyze_channel_outliers',
    mcpName: 'analyze_channel_outliers',
    name: 'Analyze Channel Outliers',
    category: 'youtube_intel',
    description:
      'Break down any YouTube channel (@handle, URL, or UC... ID): computes long-form & shorts trimmed median baselines, 1-of-10 ranks, and winning title pattern lift.',
    priceUsdMicros: 5000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 21600,
    zodShape: {
      channel: z
        .string()
        .min(1)
        .describe('Channel @handle, YouTube channel URL, or UC... ID'),
      limit: z.number().int().min(5).max(50).optional().default(25),
      includeShorts: z.boolean().optional().default(false),
    },
    parameters: [
      { name: 'channel', type: 'string', required: true, description: '@handle, channel URL, or UC... ID' },
      { name: 'limit', type: 'number', required: false, defaultValue: 25, description: 'Recent videos to analyze (5-50)' },
      { name: 'includeShorts', type: 'boolean', required: false, defaultValue: false, description: 'Include Shorts feed' },
    ],
    sampleInput: { channel: '@Fireship', limit: 20 },
    sampleOutput: {
      channel: { id: 'UCsBjURrPoezykLs9EqgamOA', title: 'Fireship' },
      baselineLong: { medianViews: 485000, sampleSize: 20 },
      outlierHitRatePercent: 25,
    },
  }),
  makeTool({
    id: 'youtube.get_video_breakdown',
    mcpName: 'get_video_breakdown',
    name: 'Get Video Breakdown & Transcript',
    category: 'youtube_intel',
    description:
      'Fetch complete video metadata, outlier multiplier vs channel baseline, SEO packaging audit score, Title/Thumbnail A/B snapshots, and timed transcript.',
    priceUsdMicros: 3000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 21600,
    zodShape: {
      video: z.string().min(1).describe('YouTube video ID or watch/shorts URL'),
      includeTranscript: z.boolean().optional().default(true),
    },
    parameters: [
      { name: 'video', type: 'string', required: true, description: 'YouTube video ID or URL' },
      { name: 'includeTranscript', type: 'boolean', required: false, defaultValue: true, description: 'Include timed captions' },
    ],
    sampleInput: { video: 'dQw4w9WgXcQ', includeTranscript: true },
    sampleOutput: {
      outlier: { outlierScore: 4.2, tier: 'strong', viewsPerHour: 890 },
      seoAudit: { score: 86, grade: 'A' },
      transcriptAvailable: true,
    },
  }),
  makeTool({
    id: 'youtube.research_keywords',
    mcpName: 'research_keywords',
    name: 'Research YouTube Keywords',
    category: 'youtube_intel',
    description:
      'Query YouTube Autocomplete suggestions with question/alphabet modifiers and score Demand Proxy, Competition, Opportunity Score, and small-channel breakthroughs.',
    priceUsdMicros: 6000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 21600,
    zodShape: {
      seed: z.string().min(1).describe('Seed keyword or topic'),
      hl: z.string().optional().default('en'),
      gl: z.string().optional().default('US'),
      expandQuestions: z.boolean().optional().default(true),
      analyzeCompetition: z.boolean().optional().default(true),
    },
    parameters: [
      { name: 'seed', type: 'string', required: true, description: 'Seed keyword' },
      { name: 'hl', type: 'string', required: false, defaultValue: 'en', description: 'Language code' },
      { name: 'gl', type: 'string', required: false, defaultValue: 'US', description: 'Region code' },
      { name: 'expandQuestions', type: 'boolean', required: false, defaultValue: true, description: 'Expand question modifiers' },
      { name: 'analyzeCompetition', type: 'boolean', required: false, defaultValue: true, description: 'Compute SERP competition' },
    ],
    sampleInput: { seed: 'youtube automation', expandQuestions: true, analyzeCompetition: true },
    sampleOutput: {
      seed: 'youtube automation',
      suggestionsCount: 38,
      competition: { opportunityScore: 74, verdict: 'high_opportunity', smallChannelBreakthroughs: 4 },
    },
  }),
  makeTool({
    id: 'youtube.retention_heatmap',
    mcpName: 'get_video_retention_heatmap',
    name: 'Most Replayed Retention Heatmap',
    category: 'youtube_intel',
    description:
      'Extract YouTube Most Replayed heatmap markers, measure opening 30s hook intensity, and align top retention replay peaks with transcript excerpts.',
    priceUsdMicros: 4000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 21600,
    zodShape: {
      video: z.string().min(1).describe('YouTube video ID or watch URL'),
      forceRefresh: z.boolean().optional().default(false),
    },
    parameters: [
      { name: 'video', type: 'string', required: true, description: 'YouTube video ID or URL' },
      { name: 'forceRefresh', type: 'boolean', required: false, defaultValue: false, description: 'Bypass cache' },
    ],
    sampleInput: { video: 'dQw4w9WgXcQ' },
    sampleOutput: {
      available: true,
      hookIntensity: 0.71,
      peaks: [{ rank: 1, timestampLabel: '1:18', intensity: 0.94, transcriptExcerpt: '...' }],
    },
  }),
  makeTool({
    id: 'youtube.mine_comments',
    mcpName: 'mine_video_comments',
    name: 'Comment Pain-Point & Idea Miner',
    category: 'youtube_intel',
    description:
      'Mine top YouTube comments to extract unanswered viewer questions, pain points/requests, objections/debates, and clustered follow-up video ideas (EN + VI).',
    priceUsdMicros: 5000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 21600,
    zodShape: {
      video: z.string().min(1).describe('YouTube video ID or watch URL'),
      limit: z.number().int().min(10).max(120).optional().default(60),
      sortBy: z
        .enum(['TOP_COMMENTS', 'NEWEST_FIRST'])
        .optional()
        .default('TOP_COMMENTS'),
    },
    parameters: [
      { name: 'video', type: 'string', required: true, description: 'YouTube video ID or URL' },
      { name: 'limit', type: 'number', required: false, defaultValue: 60, description: 'Comments to sample (10-120)' },
      { name: 'sortBy', type: 'enum', required: false, defaultValue: 'TOP_COMMENTS', description: 'TOP_COMMENTS | NEWEST_FIRST' },
    ],
    sampleInput: { video: 'dQw4w9WgXcQ', limit: 60 },
    sampleOutput: {
      available: true,
      totalSampled: 60,
      unansweredQuestions: [{ author: 'Viewer', text: 'How do you...', likeCount: 84 }],
      ideaClusters: [{ topic: 'docker setup', mentions: 5, suggestedAngle: '...' }],
    },
  }),
  makeTool({
    id: 'youtube.sponsor_intel',
    mcpName: 'get_video_sponsor_intel',
    name: 'SponsorBlock & Brand Intelligence',
    category: 'youtube_intel',
    description:
      'Detect paid sponsorship segments via SponsorBlock K-anonymity API, ad placement timing, brand names, promo outbound domains, and discount coupon codes.',
    priceUsdMicros: 4000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 43200,
    zodShape: {
      video: z.string().min(1).describe('YouTube video ID or watch URL'),
      forceRefresh: z.boolean().optional().default(false),
    },
    parameters: [
      { name: 'video', type: 'string', required: true, description: 'YouTube video ID or URL' },
      { name: 'forceRefresh', type: 'boolean', required: false, defaultValue: false, description: 'Bypass cache' },
    ],
    sampleInput: { video: 'dQw4w9WgXcQ' },
    sampleOutput: {
      hasPaidSponsor: true,
      totalSponsorSeconds: 48,
      placementBucket: 'early_mid',
      detectedBrands: ['NordVPN'],
      couponCodes: ['CREATOR'],
    },
  }),
  makeTool({
    id: 'ypp.audit_channel',
    mcpName: 'audit_channel_demonetization',
    name: '9-Signal YPP Demonetization Audit',
    category: 'ypp_shield',
    description:
      'Audit a YouTube channel across 9 YPP inauthentic/repetitive content signals (visual thumbnail dHash+histogram similarity, title formula overlap, duration CV, cadence, script hooks, AI tone, format diversity, brand identity, and production workflow).',
    priceUsdMicros: 15000,
    byokFree: false,
    byokProviders: [],
    cacheable: true,
    cacheTtlSec: 21600,
    zodShape: {
      channel: z
        .string()
        .min(1)
        .describe('Channel @handle, YouTube channel URL, or UC... ID'),
      includeThumbnails: z.boolean().optional().default(true),
      includeTranscripts: z.boolean().optional().default(true),
      includeAiReview: z.boolean().optional().default(false),
      voiceSource: z.enum(['human', 'custom_edited_ai', 'stock_ai']).optional(),
      humanPresence: z
        .enum(['on_camera_or_cameo', 'brand_character', 'none'])
        .optional(),
      scriptProcess: z
        .enum([
          'human_or_deep_edit',
          'ai_with_community_opinions',
          'one_shot_ai',
        ])
        .optional(),
      visualVariety: z
        .enum([
          'mixed_original_styles',
          'semi_varied_stock',
          'single_template_ai',
        ])
        .optional(),
      footageOriginality: z
        .enum(['original', 'transformative_licensed', 'reused_clips'])
        .optional(),
    },
    parameters: [
      { name: 'channel', type: 'string', required: true, description: '@handle, channel URL, or UC... ID' },
      { name: 'includeThumbnails', type: 'boolean', required: false, defaultValue: true, description: 'Run visual dHash similarity' },
      { name: 'includeTranscripts', type: 'boolean', required: false, defaultValue: true, description: 'Sample transcript openers' },
      { name: 'includeAiReview', type: 'boolean', required: false, defaultValue: false, description: 'Optional BYOK AI reviewer critique' },
    ],
    sampleInput: { channel: '@Fireship', includeThumbnails: true, includeTranscripts: true },
    sampleOutput: {
      overallRiskScore: 18,
      verdict: 'low_risk',
      redFlagCount: 0,
      safeCount: 8,
    },
  }),
  makeTool({
    id: 'ypp.pre_publish_check',
    mcpName: 'pre_publish_ypp_check',
    name: 'Pre-Publish YPP Flight Check',
    category: 'ypp_shield',
    description:
      'Evaluate a draft title, thumbnail, script, and duration against a channel recent catalog before publishing to catch YPP repetitive-content triggers early.',
    priceUsdMicros: 12000,
    byokFree: false,
    byokProviders: [],
    cacheable: false,
    cacheTtlSec: 0,
    zodShape: {
      channel: z.string().min(1).describe('Channel @handle, URL, or UC... ID'),
      title: z.string().min(1).describe('Draft video title'),
      script: z.string().optional().describe('Draft intro or full script'),
      durationSeconds: z
        .number()
        .int()
        .min(1)
        .max(43_200)
        .optional()
        .describe('Planned duration in seconds'),
      thumbnailUrl: z.string().url().optional().describe('Draft JPEG thumbnail URL'),
      thumbnailBase64: z.string().optional().describe('Draft JPEG thumbnail base64'),
    },
    parameters: [
      { name: 'channel', type: 'string', required: true, description: '@handle, channel URL, or UC... ID' },
      { name: 'title', type: 'string', required: true, description: 'Draft video title' },
      { name: 'script', type: 'string', required: false, description: 'Draft script or opening hook' },
      { name: 'durationSeconds', type: 'number', required: false, description: 'Planned duration in seconds' },
      { name: 'thumbnailUrl', type: 'string', required: false, description: 'Draft thumbnail URL' },
    ],
    sampleInput: {
      channel: '@Fireship',
      title: 'I Built an Open-Source Pay-Per-Call MCP Gateway in 400 Lines',
      durationSeconds: 480,
    },
    sampleOutput: {
      flightScore: 84,
      verdict: 'clear_for_takeoff',
      checks: [{ id: 'title_repetition', status: 'safe', riskScore: 14 }],
    },
  }),
  makeTool({
    id: 'ypp.audit_portfolio',
    mcpName: 'audit_channel_portfolio',
    name: 'Batch Channel Portfolio YPP Audit',
    category: 'ypp_shield',
    description:
      'Audit 1–25 YouTube channels concurrently for agencies and faceless channel fleets, tracking risk score deltas in Portfolio Monitor.',
    priceUsdMicros: 10000,
    byokFree: false,
    byokProviders: [],
    cacheable: false,
    cacheTtlSec: 0,
    zodShape: {
      channels: z
        .array(z.string().min(1))
        .min(1)
        .max(25)
        .describe('List of channel @handles, URLs, or UC... IDs'),
      includeThumbnails: z.boolean().optional().default(true),
      includeTranscripts: z.boolean().optional().default(false),
      persistToPortfolio: z.boolean().optional().default(true),
    },
    parameters: [
      { name: 'channels', type: 'string[]', required: true, description: 'Array of 1-25 channel handles/IDs' },
      { name: 'includeThumbnails', type: 'boolean', required: false, defaultValue: true, description: 'Run visual thumbnail audit' },
      { name: 'includeTranscripts', type: 'boolean', required: false, defaultValue: false, description: 'Sample transcripts' },
      { name: 'persistToPortfolio', type: 'boolean', required: false, defaultValue: true, description: 'Save snapshots to Portfolio Monitor' },
    ],
    sampleInput: { channels: ['@Fireship', '@veritasium'], includeThumbnails: true },
    sampleOutput: {
      auditedCount: 2,
      failedCount: 0,
      avgRiskScore: 19,
      highRiskChannelsCount: 0,
    },
  }),
  makeTool({
    id: 'ai.analyze_outlier',
    mcpName: 'ai_analyze_outlier',
    name: 'AI Packaging & Outlier Studio',
    category: 'ai_studio',
    description:
      'Run multimodal AI analysis on any YouTube video (outlier_breakdown, thumbnail_audit, packaging_remix, hook_pacing). 100% Free ($0) when your BYOK key is configured in Vault or Settings!',
    priceUsdMicros: 20000,
    byokFree: true,
    byokProviders: ['openai', 'anthropic', 'gemini', 'openrouter', 'custom'],
    cacheable: true,
    cacheTtlSec: 43200,
    zodShape: {
      video: z.string().min(1).describe('YouTube video ID or URL'),
      task: z.enum([
        'outlier_breakdown',
        'thumbnail_audit',
        'packaging_remix',
        'hook_pacing',
      ]),
      userNiche: z
        .string()
        .optional()
        .describe('Optional target creator niche/topic for packaging_remix'),
      forceRefresh: z.boolean().optional().default(false),
    },
    parameters: [
      { name: 'video', type: 'string', required: true, description: 'YouTube video ID or URL' },
      { name: 'task', type: 'enum', required: true, description: 'outlier_breakdown | thumbnail_audit | packaging_remix | hook_pacing' },
      { name: 'userNiche', type: 'string', required: false, description: 'Optional target niche for remix' },
      { name: 'forceRefresh', type: 'boolean', required: false, defaultValue: false, description: 'Ignore cached AI analysis' },
    ],
    sampleInput: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
    sampleOutput: {
      taskType: 'outlier_breakdown',
      provider: 'gemini',
      result: { summary: '...', repeatableFramework: '...' },
    },
  }),
  makeTool({
    id: 'workspace.manage_swipe_file',
    mcpName: 'manage_swipe_file',
    name: 'Manage Outlier Swipe File',
    category: 'workspace',
    description:
      'List, save, or remove outlier videos in the workspace Swipe File with personal notes and tags. Always Free.',
    priceUsdMicros: 0,
    byokFree: false,
    byokProviders: [],
    cacheable: false,
    cacheTtlSec: 0,
    zodShape: {
      action: z.enum(['list', 'save', 'remove']),
      videoId: z.string().optional(),
      notes: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
    parameters: [
      { name: 'action', type: 'enum', required: true, description: 'list | save | remove' },
      { name: 'videoId', type: 'string', required: false, description: 'Required for save/remove' },
      { name: 'notes', type: 'string', required: false, description: 'Swipe notes' },
      { name: 'tags', type: 'string[]', required: false, description: 'Tags' },
    ],
    sampleInput: { action: 'list' },
    sampleOutput: { items: [] },
  }),
  makeTool({
    id: 'workspace.manage_watchlist',
    mcpName: 'manage_watchlist',
    name: 'Manage Competitor Watchlist',
    category: 'workspace',
    description:
      'List, add, remove, or refresh tracked competitor YouTube channels and detect Title/Thumbnail A/B swaps.',
    priceUsdMicros: 2000,
    byokFree: false,
    byokProviders: [],
    cacheable: false,
    cacheTtlSec: 0,
    zodShape: {
      action: z.enum(['list', 'add', 'remove', 'refresh']),
      channel: z
        .string()
        .optional()
        .describe('Channel @handle, URL, or UC... ID for add/remove'),
      nicheTag: z.string().optional(),
    },
    parameters: [
      { name: 'action', type: 'enum', required: true, description: 'list | add | remove | refresh' },
      { name: 'channel', type: 'string', required: false, description: 'Channel @handle or ID' },
      { name: 'nicheTag', type: 'string', required: false, description: 'Optional niche label' },
    ],
    sampleInput: { action: 'list' },
    sampleOutput: { channels: [], recentChanges: [] },
  }),
];

const EMPTY_TELEMETRY: ToolTelemetrySummary = {
  totalCalls: 0,
  successCalls: 0,
  missCalls: 0,
  errorCalls: 0,
  successRatePct: 100,
  avgLatencyMs: 0,
};

export function getCatalogTool(idOrMcpName: string): CatalogToolEntry | null {
  const normalized = idOrMcpName.trim().toLowerCase();
  return (
    TOOL_CATALOG.find(
      (t) =>
        t.id.toLowerCase() === normalized ||
        t.mcpName.toLowerCase() === normalized,
    ) ?? null
  );
}

export function toPublicCatalogEntry(
  entry: CatalogToolEntry,
  telemetry?: ToolTelemetrySummary,
): ToolCatalogPublicEntry {
  return {
    id: entry.id,
    mcpName: entry.mcpName,
    name: entry.name,
    category: entry.category,
    description: entry.description,
    priceUsdMicros: entry.priceUsdMicros,
    priceDisplay: formatMicroUsd(entry.priceUsdMicros),
    byokFree: entry.byokFree,
    byokProviders: entry.byokProviders,
    cacheable: entry.cacheable,
    cacheTtlSec: entry.cacheTtlSec,
    parameters: entry.parameters,
    sampleInput: entry.sampleInput,
    sampleOutput: entry.sampleOutput,
    telemetry: telemetry ?? EMPTY_TELEMETRY,
  };
}

export function listCatalogTools(options?: {
  category?: ToolCategory | 'all';
  query?: string;
  telemetryMap?: Map<string, ToolTelemetrySummary>;
}): ToolCatalogPublicEntry[] {
  const cat = options?.category;
  const q = options?.query?.trim().toLowerCase();

  return TOOL_CATALOG.filter((tool) => {
    if (cat && cat !== 'all' && tool.category !== cat) return false;
    if (q) {
      const hay =
        `${tool.id} ${tool.mcpName} ${tool.name} ${tool.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).map((tool) =>
    toPublicCatalogEntry(tool, options?.telemetryMap?.get(tool.id)),
  );
}
