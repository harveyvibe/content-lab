#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  addWatchlistChannel,
  ensureDbReady,
  hybridYouTube,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  parseVideoId,
  removeSavedOutlier,
  removeWatchlistChannel,
  saveOutlier,
} from '@content-lab/core';

const server = new McpServer({
  name: 'content-lab',
  version: '0.1.0',
});

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `Error: ${message}` }],
  };
}

server.registerTool(
  'search_niche_outliers',
  {
    title: 'Search Niche Outliers',
    description:
      'Discover breakout YouTube videos for any keyword/niche, scored against each video channel trimmed median baseline (Outlier Multiplier, Views Per Hour, 1-of-10 rank). Works zero-key or with BYOK YouTube Data API.',
    inputSchema: {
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
  },
  async (args) => {
    try {
      await ensureDbReady();
      const res = await hybridYouTube.searchNicheOutliers(args);
      return jsonResult({
        query: res.query,
        telemetry: res.telemetry,
        count: res.videos.length,
        outliers: res.videos.map((e) => ({
          videoId: e.video.id,
          url: `https://www.youtube.com/watch?v=${e.video.id}`,
          title: e.video.title,
          channelId: e.video.channelId,
          channelTitle: e.channel?.title || e.video.channelTitle,
          channelSubscribers: e.channel?.subscriberCount ?? null,
          views: e.video.viewCount,
          baselineMedianViews: e.outlier.baselineMedianViews,
          outlierScore: e.outlier.outlierScore,
          tier: e.outlier.tier,
          viewsPerHour: e.outlier.viewsPerHour,
          velocityRatio: e.outlier.velocityRatio,
          rankInLast10: e.outlier.rankInLast10,
          publishedAt: e.video.publishedAt,
          publishedText: e.video.publishedText,
          durationSeconds: e.video.durationSeconds,
          isShort: e.video.isShort,
        })),
      });
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'analyze_channel_outliers',
  {
    title: 'Analyze Channel Outliers',
    description:
      'Break down any YouTube channel (@handle, URL, or UC... ID): computes long-form & shorts trimmed median baselines, outlier scores for recent uploads, 1-of-10 rankings, and winning title pattern lift.',
    inputSchema: {
      channel: z
        .string()
        .min(1)
        .describe('Channel @handle, YouTube channel URL, or UC... ID'),
      limit: z.number().int().min(5).max(50).optional().default(25),
      includeShorts: z.boolean().optional().default(false),
    },
  },
  async (args) => {
    try {
      await ensureDbReady();
      const res = await hybridYouTube.getChannelBreakdown(args.channel, {
        limit: args.limit,
        includeShorts: args.includeShorts,
      });
      return jsonResult({
        channel: {
          id: res.channel.id,
          handle: res.channel.handle,
          title: res.channel.title,
          subscribers: res.channel.subscriberCount,
        },
        baselineLong: res.baselineLong,
        baselineShort: res.baselineShort,
        outlierHitRatePercent: res.outlierHitRate,
        sourceUsed: res.sourceUsed,
        titleInsights: res.titleInsights,
        topOutliers: res.videos
          .slice()
          .sort((a, b) => b.outlier.outlierScore - a.outlier.outlierScore)
          .slice(0, 10)
          .map((e) => ({
            videoId: e.video.id,
            title: e.video.title,
            views: e.video.viewCount,
            outlierScore: e.outlier.outlierScore,
            viewsPerHour: e.outlier.viewsPerHour,
            rankInLast10: e.outlier.rankInLast10,
            publishedAt: e.video.publishedAt || e.video.publishedText,
          })),
        warnings: res.warnings,
      });
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'get_video_breakdown',
  {
    title: 'Get Video Breakdown & Transcript',
    description:
      'Fetch complete video metadata, outlier multiplier vs channel baseline, SEO packaging audit score, title/thumbnail A/B snapshot history, and timed transcript.',
    inputSchema: {
      video: z.string().min(1).describe('YouTube video ID or watch/shorts URL'),
      includeTranscript: z.boolean().optional().default(true),
    },
  },
  async (args) => {
    try {
      await ensureDbReady();
      const detail = await hybridYouTube.getVideoDetail(args.video, {
        includeTranscript: args.includeTranscript,
      });
      return jsonResult({
        video: detail.enriched.video,
        channel: detail.enriched.channel,
        outlier: detail.enriched.outlier,
        seoAudit: detail.enriched.seoAudit,
        titlePatterns: detail.enriched.titlePatterns,
        snapshotsCount: detail.snapshots.length,
        packagingChangesDetected: detail.snapshots.filter(
          (s) => s.titleChanged || s.thumbnailChanged,
        ),
        transcriptAvailable: detail.transcript.available,
        transcriptLanguage: detail.transcript.language,
        transcriptText: args.includeTranscript
          ? detail.transcript.fullText.slice(0, 12_000)
          : undefined,
      });
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'research_keywords',
  {
    title: 'Research YouTube Keywords',
    description:
      'Query YouTube Autocomplete suggestions with question/alphabet modifiers and optionally score search Demand Proxy, Competition, Opportunity Score, and small-channel breakthroughs.',
    inputSchema: {
      seed: z.string().min(1).describe('Seed keyword or topic'),
      hl: z.string().optional().default('en'),
      gl: z.string().optional().default('US'),
      expandQuestions: z.boolean().optional().default(true),
      analyzeCompetition: z.boolean().optional().default(true),
    },
  },
  async (args) => {
    try {
      await ensureDbReady();
      const res = await hybridYouTube.researchKeywords(args.seed, {
        hl: args.hl,
        gl: args.gl,
        expandQuestions: args.expandQuestions,
        analyzeCompetition: args.analyzeCompetition,
      });
      return jsonResult({
        seed: res.seed,
        hl: res.hl,
        gl: res.gl,
        suggestionsCount: res.suggestions.length,
        suggestions: res.suggestions,
        competition: res.competition
          ? {
              demandProxy: res.competition.demandProxy,
              competitionScore: res.competition.competitionScore,
              opportunityScore: res.competition.opportunityScore,
              verdict: res.competition.verdict,
              smallChannelBreakthroughs:
                res.competition.smallChannelBreakthroughs,
              medianTopViews: res.competition.medianTopViews,
              topVideoTitles: res.competition.topVideos.map((v) => ({
                videoId: v.video.id,
                title: v.video.title,
                views: v.video.viewCount,
                outlierScore: v.outlier.outlierScore,
                channelTitle: v.channel?.title || v.video.channelTitle,
              })),
            }
          : null,
      });
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'ai_analyze_outlier',
  {
    title: 'AI Packaging & Outlier Analysis (BYOK)',
    description:
      'Run the user-configured BYOK AI provider (OpenAI, Anthropic, Gemini, OpenRouter, Ollama, or Custom) on a YouTube video for outlier diagnosis, thumbnail vision audit, title/hook remixes, or transcript pacing analysis.',
    inputSchema: {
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
  },
  async (args) => {
    try {
      await ensureDbReady();
      const analysis = await hybridYouTube.runVideoAiAnalysis({
        videoInput: args.video,
        task: args.task,
        userNiche: args.userNiche,
        forceRefresh: args.forceRefresh,
      });
      return jsonResult(analysis);
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'manage_swipe_file',
  {
    title: 'Manage Outlier Swipe File',
    description:
      'List, save, or remove outlier videos in the local Content Lab Swipe File with personal notes and tags.',
    inputSchema: {
      action: z.enum(['list', 'save', 'remove']),
      videoId: z.string().optional(),
      notes: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
  },
  async (args) => {
    try {
      await ensureDbReady();
      if (args.action === 'list') {
        return jsonResult({ items: await listSavedOutliers() });
      }
      if (!args.videoId) {
        throw new Error('videoId is required for save/remove actions.');
      }
      const id = parseVideoId(args.videoId);
      if (!id) throw new Error(`Invalid videoId: ${args.videoId}`);

      if (args.action === 'remove') {
        const removed = await removeSavedOutlier(id);
        return jsonResult({ removed, videoId: id });
      }

      const detail = await hybridYouTube.getVideoDetail(id, {
        includeTranscript: false,
      });
      const saved = await saveOutlier({
        videoId: detail.enriched.video.id,
        channelId: detail.enriched.video.channelId,
        outlierScore: detail.enriched.outlier.outlierScore,
        notes: args.notes || '',
        tags: args.tags || [],
      });
      return jsonResult({ saved });
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'manage_watchlist',
  {
    title: 'Manage Competitor Watchlist',
    description:
      'List, add, remove, or refresh tracked competitor YouTube channels and surface new outliers and Title/Thumbnail A/B changes.',
    inputSchema: {
      action: z.enum(['list', 'add', 'remove', 'refresh']),
      channel: z
        .string()
        .optional()
        .describe('Channel @handle, URL, or UC... ID for add/remove'),
      nicheTag: z.string().optional(),
    },
  },
  async (args) => {
    try {
      await ensureDbReady();
      if (args.action === 'list') {
        const channels = await listWatchlistChannels();
        const recentChanges = await listRecentPackagingChanges(
          channels.map((c) => c.channelId),
        );
        return jsonResult({ channels, recentChanges });
      }
      if (args.action === 'refresh') {
        const refreshed = await hybridYouTube.refreshWatchlist(1.5);
        return jsonResult(refreshed);
      }
      if (!args.channel) {
        throw new Error('channel is required for add/remove actions.');
      }

      if (args.action === 'remove') {
        const resolved = await hybridYouTube.resolveChannelSummary(args.channel);
        const removed = await removeWatchlistChannel(resolved.id);
        return jsonResult({ removed, channelId: resolved.id });
      }

      const breakdown = await hybridYouTube.getChannelBreakdown(args.channel, {
        limit: 20,
      });
      const added = await addWatchlistChannel({
        channelId: breakdown.channel.id,
        handle: breakdown.channel.handle,
        title: breakdown.channel.title,
        avatarUrl: breakdown.channel.avatarUrl,
        nicheTag: args.nicheTag ?? null,
      });
      return jsonResult({ added });
    } catch (err) {
      return errorResult(err);
    }
  },
);

server.registerTool(
  'audit_channel_demonetization',
  {
    title: 'Audit Channel Demonetization Risk',
    description:
      'Analyze a YouTube channel across 9 YPP repetitive/AI-slop risk signals (thumbnail visual similarity via dHash+color histogram, title formula repetition, duration monotony, upload velocity, script opener overlap, opinion/AI cliché tone, format diversity, brand identity, and voice/human presence). Supports optional 5-question production quiz and optional BYOK AI review.',
    inputSchema: {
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
  },
  async (args) => {
    try {
      await ensureDbReady();
      const quiz =
        args.voiceSource ||
        args.humanPresence ||
        args.scriptProcess ||
        args.visualVariety ||
        args.footageOriginality
          ? {
              voiceSource: args.voiceSource,
              humanPresence: args.humanPresence,
              scriptProcess: args.scriptProcess,
              visualVariety: args.visualVariety,
              footageOriginality: args.footageOriginality,
            }
          : undefined;

      const audit = await hybridYouTube.auditChannelDemonetization(
        args.channel,
        {
          quiz,
          includeThumbnails: args.includeThumbnails,
          includeTranscripts: args.includeTranscripts,
          includeAiReview: args.includeAiReview,
        },
      );
      return jsonResult(audit);
    } catch (err) {
      return errorResult(err);
    }
  },
);

async function main() {
  await ensureDbReady();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Content Lab MCP server running on stdio');
}

main().catch((err) => {
  console.error('Fatal MCP error:', err);
  process.exit(1);
});
