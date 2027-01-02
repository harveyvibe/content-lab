import { ensureDbReady } from '../db/client.js';
import {
  addWatchlistChannel,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  removeSavedOutlier,
  removeWatchlistChannel,
  saveAuditRun,
  saveOutlier,
} from '../db/repo.js';
import type { AiProviderId, ToolExecutionResult } from '../types.js';
import { hybridYouTube } from '../youtube/hybrid.js';
import { parseVideoId } from '../youtube/parser.js';
import { getCatalogTool } from './catalog.js';

export interface ToolAiOverride {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

export interface ExecuteToolRequest {
  toolId: string;
  input: unknown;
  workspaceId?: string;
  youtubeApiKeyOverride?: string;
  aiOverride?: ToolAiOverride | null;
  strictSsrf?: boolean;
  allowLocalOllama?: boolean;
  handlerOverride?: (
    toolId: string,
    parsedInput: Record<string, unknown>,
  ) => Promise<{ data: unknown; isMiss?: boolean; cacheHit?: boolean }>;
}

export async function runDefaultToolHandler(
  toolId: string,
  args: Record<string, unknown>,
  options: {
    workspaceId?: string;
    youtubeApiKeyOverride?: string;
    aiOverride?: ToolAiOverride | null;
    strictSsrf?: boolean;
    allowLocalOllama?: boolean;
  } = {},
): Promise<{ data: unknown; isMiss?: boolean; cacheHit?: boolean }> {
  await ensureDbReady();
  const workspaceId = options.workspaceId ?? 'default';
  const youtubeApiKeyOverride = options.youtubeApiKeyOverride;

  switch (toolId) {
    case 'youtube.search_niche_outliers': {
      const res = await hybridYouTube.searchNicheOutliers(
        args as unknown as Parameters<
          typeof hybridYouTube.searchNicheOutliers
        >[0],
        { youtubeApiKeyOverride, workspaceId },
      );
      return {
        data: {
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
        },
        isMiss: res.videos.length === 0,
        cacheHit: res.telemetry.sourceUsed === 'cache',
      };
    }

    case 'youtube.analyze_channel_outliers': {
      const res = await hybridYouTube.getChannelBreakdown(
        String(args.channel),
        {
          limit: Number(args.limit ?? 25),
          includeShorts: Boolean(args.includeShorts),
          youtubeApiKeyOverride,
          workspaceId,
        },
      );
      return {
        data: {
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
          strategy: res.strategy,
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
        },
        isMiss: res.videos.length === 0,
        cacheHit: res.sourceUsed === 'cache',
      };
    }

    case 'youtube.get_video_breakdown': {
      const includeTranscript = args.includeTranscript !== false;
      const detail = await hybridYouTube.getVideoDetail(String(args.video), {
        includeTranscript,
        youtubeApiKeyOverride,
        workspaceId,
      });
      return {
        data: {
          video: detail.enriched.video,
          channel: detail.enriched.channel,
          outlier: detail.enriched.outlier,
          seoAudit: detail.enriched.seoAudit,
          adSuitability: detail.adSuitability,
          titlePatterns: detail.enriched.titlePatterns,
          snapshotsCount: detail.snapshots.length,
          packagingChangesDetected: detail.snapshots.filter(
            (s) => s.titleChanged || s.thumbnailChanged,
          ),
          transcriptAvailable: detail.transcript.available,
          transcriptLanguage: detail.transcript.language,
          transcriptText: includeTranscript
            ? detail.transcript.fullText.slice(0, 12_000)
            : undefined,
        },
      };
    }

    case 'youtube.research_keywords': {
      const res = await hybridYouTube.researchKeywords(String(args.seed), {
        hl: typeof args.hl === 'string' ? args.hl : undefined,
        gl: typeof args.gl === 'string' ? args.gl : undefined,
        expandQuestions: args.expandQuestions !== false,
        analyzeCompetition: args.analyzeCompetition !== false,
        youtubeApiKeyOverride,
        workspaceId,
      });
      return {
        data: {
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
                freshnessGapPct: res.competition.freshnessGapPct,
                avgTopAgeDays: res.competition.avgTopAgeDays,
                serpFormats: res.competition.serpFormats,
                personalizedScore: res.competition.personalizedScore,
                trends: res.competition.trends,
                topVideoTitles: res.competition.topVideos.map((v) => ({
                  videoId: v.video.id,
                  title: v.video.title,
                  views: v.video.viewCount,
                  outlierScore: v.outlier.outlierScore,
                  channelTitle: v.channel?.title || v.video.channelTitle,
                })),
              }
            : null,
        },
        isMiss: res.suggestions.length === 0 && !res.competition,
      };
    }

    case 'youtube.retention_heatmap': {
      const heatmap = await hybridYouTube.getVideoHeatmap(String(args.video), {
        forceRefresh: Boolean(args.forceRefresh),
        youtubeApiKeyOverride,
        workspaceId,
      });
      return {
        data: heatmap,
        isMiss: !heatmap.available,
      };
    }

    case 'youtube.mine_comments': {
      const mined = await hybridYouTube.mineVideoComments(String(args.video), {
        limit: Number(args.limit ?? 60),
        sortBy:
          args.sortBy === 'NEWEST_FIRST' ? 'NEWEST_FIRST' : 'TOP_COMMENTS',
        youtubeApiKeyOverride,
        workspaceId,
      });
      return {
        data: mined,
        isMiss: !mined.available,
      };
    }

    case 'youtube.sponsor_intel': {
      const sponsorIntel = await hybridYouTube.getVideoSponsorIntel(
        String(args.video),
        {
          forceRefresh: Boolean(args.forceRefresh),
          youtubeApiKeyOverride,
          workspaceId,
        },
      );
      return { data: sponsorIntel };
    }

    case 'ypp.audit_channel': {
      const audit = await hybridYouTube.auditChannelDemonetization(
        String(args.channel),
        {
          includeThumbnails: args.includeThumbnails !== false,
          includeTranscripts: args.includeTranscripts !== false,
          includeAiReview: Boolean(args.includeAiReview),
          youtubeApiKeyOverride,
          providerOverride: options.aiOverride?.provider,
          apiKeyOverride: options.aiOverride?.apiKey,
          modelOverride: options.aiOverride?.model,
          baseUrlOverride: options.aiOverride?.baseUrl,
          strictSsrf: options.strictSsrf,
          allowLocalOllama: options.allowLocalOllama,
          workspaceId,
        },
      );
      const run = await saveAuditRun(audit, workspaceId);
      return { data: { ...audit, auditRunId: run.id } };
    }

    case 'ypp.pre_publish_check': {
      const check = await hybridYouTube.runPrePublishCheck(
        {
          channel: String(args.channel),
          title: String(args.title),
          script: typeof args.script === 'string' ? args.script : undefined,
          durationSeconds:
            typeof args.durationSeconds === 'number'
              ? args.durationSeconds
              : undefined,
          thumbnailUrl:
            typeof args.thumbnailUrl === 'string'
              ? args.thumbnailUrl
              : undefined,
          thumbnailBase64:
            typeof args.thumbnailBase64 === 'string'
              ? args.thumbnailBase64
              : undefined,
        },
        { youtubeApiKeyOverride, workspaceId },
      );
      return { data: check };
    }

    case 'ypp.audit_portfolio': {
      const channels = Array.isArray(args.channels)
        ? args.channels.map(String)
        : [];
      const batch = await hybridYouTube.auditChannelPortfolio(channels, {
        workspaceId,
        includeThumbnails: args.includeThumbnails !== false,
        includeTranscripts: Boolean(args.includeTranscripts),
        persistToPortfolio: args.persistToPortfolio !== false,
        youtubeApiKeyOverride,
      });
      return {
        data: batch,
        isMiss: batch.auditedCount === 0,
      };
    }

    case 'ai.analyze_outlier': {
      const analysis = await hybridYouTube.runVideoAiAnalysis({
        videoInput: String(args.video),
        task: args.task as
          | 'outlier_breakdown'
          | 'thumbnail_audit'
          | 'packaging_remix'
          | 'hook_pacing',
        userNiche:
          typeof args.userNiche === 'string' ? args.userNiche : undefined,
        forceRefresh: Boolean(args.forceRefresh),
        youtubeApiKeyOverride,
        workspaceId,
        providerOverride: options.aiOverride?.provider,
        apiKeyOverride: options.aiOverride?.apiKey,
        modelOverride: options.aiOverride?.model,
        baseUrlOverride: options.aiOverride?.baseUrl,
        strictSsrf: options.strictSsrf,
        allowLocalOllama: options.allowLocalOllama,
      });
      return { data: analysis };
    }

    case 'workspace.manage_swipe_file': {
      const action = String(args.action);
      if (action === 'list') {
        return { data: { items: await listSavedOutliers(workspaceId) } };
      }
      if (!args.videoId || typeof args.videoId !== 'string') {
        throw new Error('videoId is required for save/remove actions.');
      }
      const id = parseVideoId(args.videoId);
      if (!id) throw new Error(`Invalid videoId: ${args.videoId}`);

      if (action === 'remove') {
        const removed = await removeSavedOutlier(id, workspaceId);
        return { data: { removed, videoId: id } };
      }

      const detail = await hybridYouTube.getVideoDetail(id, {
        includeTranscript: false,
        youtubeApiKeyOverride,
        workspaceId,
      });
      const saved = await saveOutlier({
        workspaceId,
        videoId: detail.enriched.video.id,
        channelId: detail.enriched.video.channelId,
        outlierScore: detail.enriched.outlier.outlierScore,
        notes: typeof args.notes === 'string' ? args.notes : '',
        tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
      });
      return { data: { saved } };
    }

    case 'workspace.manage_watchlist': {
      const action = String(args.action);
      if (action === 'list') {
        const channels = await listWatchlistChannels(workspaceId);
        const recentChanges = await listRecentPackagingChanges(
          channels.map((c) => c.channelId),
        );
        return { data: { channels, recentChanges } };
      }
      if (action === 'refresh') {
        const refreshed = await hybridYouTube.refreshWatchlist(1.5, {
          workspaceId,
          youtubeApiKeyOverride,
        });
        return { data: refreshed };
      }
      if (!args.channel || typeof args.channel !== 'string') {
        throw new Error('channel is required for add/remove actions.');
      }
      if (action === 'remove') {
        const resolved = await hybridYouTube.resolveChannelSummary(
          args.channel,
          { youtubeApiKeyOverride, workspaceId },
        );
        const removed = await removeWatchlistChannel(resolved.id, workspaceId);
        return { data: { removed, channelId: resolved.id } };
      }

      const breakdown = await hybridYouTube.getChannelBreakdown(args.channel, {
        limit: 20,
        youtubeApiKeyOverride,
        workspaceId,
      });
      const added = await addWatchlistChannel({
        workspaceId,
        channelId: breakdown.channel.id,
        handle: breakdown.channel.handle,
        title: breakdown.channel.title,
        avatarUrl: breakdown.channel.avatarUrl,
        nicheTag: typeof args.nicheTag === 'string' ? args.nicheTag : null,
      });
      return { data: { added } };
    }

    default:
      throw new Error(`No handler registered for tool "${toolId}".`);
  }
}

export async function executeTool(
  req: ExecuteToolRequest,
): Promise<ToolExecutionResult> {
  const startMs = Date.now();
  const tool = getCatalogTool(req.toolId);
  if (!tool) {
    return {
      ok: false,
      status: 404,
      code: 'TOOL_NOT_FOUND',
      error: `Unknown tool "${req.toolId}".`,
      latencyMs: Date.now() - startMs,
    };
  }

  const parsed = tool.inputSchema.safeParse(req.input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      error: parsed.error.issues[0]?.message || 'Invalid tool input.',
      latencyMs: Date.now() - startMs,
    };
  }

  try {
    const res = req.handlerOverride
      ? await req.handlerOverride(tool.id, parsed.data)
      : await runDefaultToolHandler(tool.id, parsed.data, {
          workspaceId: req.workspaceId,
          youtubeApiKeyOverride: req.youtubeApiKeyOverride,
          aiOverride: req.aiOverride,
          strictSsrf: req.strictSsrf,
          allowLocalOllama: req.allowLocalOllama,
        });

    return {
      ok: true,
      status: 200,
      data: res.data,
      isMiss: Boolean(res.isMiss),
      cacheHit: Boolean(res.cacheHit),
      latencyMs: Date.now() - startMs,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      code: 'EXECUTION_ERROR',
      error: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - startMs,
    };
  }
}
