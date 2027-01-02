import type {
  AiAnalysisRecord,
  AiProviderId,
  AiTaskType,
  ChannelBreakdownResult,
  ChannelSummary,
  CommentMiningResult,
  DataMode,
  DataSourceType,
  DemonetizationAiReview,
  DemonetizationAuditResult,
  EnrichedVideo,
  KeywordCompetitionResult,
  KeywordResearchResult,
  NicheOutlierSearchFilters,
  NicheOutlierSearchResult,
  PortfolioAuditBatchResult,
  PrePublishCheckInput,
  PrePublishFlightResult,
  SponsorIntelResult,
  TranscriptResult,
  VideoDetailResult,
  VideoHeatmapResult,
  VideoRecord,
} from '../types.js';
import { mineCommentInsights } from '../analytics/comments.js';
import { buildChannelStrategyReport } from '../analytics/channel-strategy.js';
import { evaluateAdSuitabilityRisk } from '../analytics/ad-suitability.js';
import {
  attachDemonetizationAiReview,
  evaluateDemonetizationRisk,
} from '../analytics/demonetization.js';
import { analyzeHeatmapRetention } from '../analytics/heatmap.js';
import { evaluatePrePublishFlightCheck } from '../analytics/pre-publish.js';
import {
  analyzeSponsorIntelligence,
  fetchSponsorBlockSegments,
} from '../analytics/sponsors.js';
import { buildThumbnailContactSheetBase64 } from '../analytics/thumbnail-grid.js';
import {
  analyzeThumbnailsVisualSimilarity,
  compareTargetThumbnailAgainstPool,
  decodeThumbnailBase64ToVector,
  fetchSingleThumbnailVector,
  fetchThumbnailSampleVectors,
  type ThumbnailSampleVector,
} from '../analytics/thumbnail-similarity.js';
import {
  aggregateChannelTitleInsights,
  computeChannelFormatBaseline,
  computeVideoOutlierMetrics,
  extractTitlePatterns,
  sortVideosNewestFirst,
} from '../analytics/outlier.js';
import { scoreVideoPackagingSeo } from '../analytics/seo.js';
import {
  DEFAULT_MODELS_BY_PROVIDER,
  fetchThumbnailAsBase64,
  resolveAiConfig,
  runAiCompletion,
  runAiCompletionWithVisionFallback,
  supportsVisionModel,
} from '../ai/providers.js';
import {
  buildAiPromptForTask,
  buildDemonetizationAiPrompt,
  parseStructuredAiResponse,
} from '../ai/prompts.js';
import {
  getAiAnalysesForVideo,
  getCached,
  getChannelById,
  getSavedOutlier,
  getSavedVideoIds,
  getStoredSettings,
  getVideoById,
  getVideosByChannelId,
  getVideoSnapshots,
  isAiProviderConfigured,
  isChannelInWatchlist,
  listWatchlistChannels,
  recordPortfolioAuditSnapshot,
  saveAiAnalysis,
  setCached,
  touchWatchlistChannel,
  upsertChannel,
  upsertVideosAndSnapshots,
} from '../db/repo.js';
import {
  fetchChannelAndVideosDataApi,
  fetchVideoDetailDataApi,
  searchVideosDataApi,
  YouTubeDataApiError,
} from './data-api.js';
import {
  fetchChannelAndVideosInnertube,
  fetchTranscriptInnertube,
  fetchVideoCommentsInnertube,
  fetchVideoDetailInnertube,
  fetchVideoHeatmapInnertube,
  resolveChannelIdInnertube,
  searchVideosInnertube,
} from './innertube.js';
import { parseChannelInput, parseVideoId } from './parser.js';
import { fetchChannelRssFeed } from './rss.js';
import {
  computeKeywordCompetitionMetrics,
  computePersonalizedKeywordScore,
  expandKeywordSuggestions,
  type KeywordChannelContext,
} from './suggest.js';
import { fetchYouTubeTrendsInterest } from './trends.js';

const CHANNEL_CACHE_TTL_MS = 6 * 3_600_000;
const SEARCH_CACHE_TTL_MS = 2 * 3_600_000;
const TRANSCRIPT_CACHE_TTL_MS = 12 * 3_600_000;
const KEYWORD_CACHE_TTL_MS = 6 * 3_600_000;

export function getSystemYouTubeApiKeyPool(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const fromPool = (env.YOUTUBE_API_KEYS || '')
    .split(/[\r\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const single = env.YOUTUBE_API_KEY?.trim();
  if (single) {
    fromPool.push(single);
  }
  return Array.from(new Set(fromPool));
}

function resolveYouTubeApiKeys(
  youtubeApiKeyOverride?: string,
  storedYoutubeApiKey?: string,
): string[] {
  const candidates = [
    youtubeApiKeyOverride?.trim(),
    storedYoutubeApiKey?.trim(),
    ...getSystemYouTubeApiKeyPool(),
  ].filter((k): k is string => Boolean(k));
  return Array.from(new Set(candidates));
}

function stripCompetitionSavedState(
  competition: KeywordCompetitionResult | null,
): KeywordCompetitionResult | null {
  if (!competition) return null;
  return {
    ...competition,
    topVideos: competition.topVideos.map(({ isSaved: _ignored, ...rest }) => rest),
  };
}

async function rehydrateCompetitionSavedState(
  competition: KeywordCompetitionResult | null,
  workspaceId: string,
): Promise<KeywordCompetitionResult | null> {
  if (!competition || competition.topVideos.length === 0) {
    return competition;
  }
  const savedSet = await getSavedVideoIds(
    competition.topVideos.map((v) => v.video.id),
    workspaceId,
  );
  return {
    ...competition,
    topVideos: competition.topVideos.map((v) => ({
      ...v,
      isSaved: savedSet.has(v.video.id),
    })),
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function runWorker(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx]!;
      results[idx] = await worker(item, idx);
    }
  }

  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker(),
  );
  await Promise.all(runners);
  return results;
}

export class HybridYouTubeClient {
  async getChannelBreakdown(
    rawInput: string,
    options: {
      limit?: number;
      includeShorts?: boolean;
      forceRefresh?: boolean;
      hl?: string;
      gl?: string;
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<ChannelBreakdownResult> {
    const settings = await getStoredSettings();
    const limit = Math.min(Math.max(options.limit ?? 30, 5), 60);
    const includeShorts = Boolean(options.includeShorts);
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';
    const mode: DataMode = settings.dataMode;
    const workspaceId = options.workspaceId ?? 'default';
    const apiKeys = resolveYouTubeApiKeys(
      options.youtubeApiKeyOverride,
      settings.youtubeApiKey,
    );
    const warnings: string[] = [];

    const parsedInput = parseChannelInput(rawInput);
    const cacheKey = `channel:v1:${parsedInput.value.toLowerCase()}:${limit}:${includeShorts}:${mode}:${hl}:${gl}`;

    if (!options.forceRefresh) {
      const cached = await getCached<{
        channel: ChannelSummary;
        videos: VideoRecord[];
        sourceUsed: DataSourceType;
        rssEnrichedCount: number;
      }>(cacheKey);
      if (cached) {
        return this.assembleChannelBreakdown(
          cached.channel,
          cached.videos,
          'cache',
          cached.rssEnrichedCount,
          warnings,
          workspaceId,
        );
      }
    }

    let channel: ChannelSummary | null = null;
    let videos: VideoRecord[] = [];
    let sourceUsed: DataSourceType = 'innertube';

    const canUseDataApi =
      apiKeys.length > 0 &&
      (mode === 'data_api' || mode === 'hybrid') &&
      (parsedInput.kind === 'channel_id' || parsedInput.kind === 'handle');

    if (canUseDataApi && mode === 'data_api') {
      let last403Error: YouTubeDataApiError | null = null;
      for (const key of apiKeys) {
        try {
          const res = await fetchChannelAndVideosDataApi(rawInput, key, limit);
          channel = res.channel;
          videos = res.videos;
          sourceUsed = 'data_api';
          break;
        } catch (err) {
          if (err instanceof YouTubeDataApiError && err.status === 403) {
            last403Error = err;
            continue;
          }
          throw err;
        }
      }
      if (!channel && last403Error) {
        warnings.push(
          `YouTube Data API quota/permission error (${last403Error.reason}); fell back to Zero-Key InnerTube.`,
        );
      }
    }

    if (!channel) {
      if (mode === 'data_api' && apiKeys.length === 0) {
        warnings.push(
          'Data API mode selected without an API key; using Zero-Key InnerTube.',
        );
      }

      let innertubeSucceeded = false;
      try {
        const res = await fetchChannelAndVideosInnertube(rawInput, {
          limit,
          includeShorts,
          lang: hl,
          location: gl,
        });
        channel = res.channel;
        videos = res.videos;
        sourceUsed = 'innertube';
        innertubeSucceeded = true;
      } catch (innertubeErr) {
        if (canUseDataApi && mode === 'hybrid') {
          for (const key of apiKeys) {
            try {
              const apiRes = await fetchChannelAndVideosDataApi(
                rawInput,
                key,
                limit,
              );
              channel = apiRes.channel;
              videos = apiRes.videos;
              sourceUsed = 'data_api';
              warnings.push(
                'InnerTube request failed; fell back to YouTube Data API.',
              );
              break;
            } catch (apiErr) {
              if (apiErr instanceof YouTubeDataApiError && apiErr.status === 403) {
                continue;
              }
              break;
            }
          }
        }
        if (!channel) {
          throw innertubeErr;
        }
      }

      // In hybrid mode with a YouTube API key, optionally enrich missing exact counts/tags on top 30
      if (innertubeSucceeded && mode === 'hybrid' && apiKeys.length > 0) {
        let lastApiErr: YouTubeDataApiError | null = null;
        let enrichedFromDataApi = false;
        for (const key of apiKeys) {
          try {
            const apiRes = await fetchChannelAndVideosDataApi(
              channel.id,
              key,
              limit,
            );
            enrichedFromDataApi = true;
            if (apiRes.videos.length > 0) {
              const apiById = new Map(apiRes.videos.map((v) => [v.id, v]));
              videos = videos.map((v) => {
                const rich = apiById.get(v.id);
                if (!rich) return v;
                return {
                  ...v,
                  publishedAt: rich.publishedAt || v.publishedAt,
                  likeCount: rich.likeCount ?? v.likeCount,
                  commentCount: rich.commentCount ?? v.commentCount,
                  description: rich.description || v.description,
                  tags: rich.tags.length > 0 ? rich.tags : v.tags,
                  categoryId: rich.categoryId ?? v.categoryId,
                  defaultLanguage: rich.defaultLanguage ?? v.defaultLanguage,
                  madeForKids: rich.madeForKids ?? v.madeForKids,
                  licensedContent: rich.licensedContent ?? v.licensedContent,
                  license: rich.license ?? v.license,
                  hasCaptions: rich.hasCaptions ?? v.hasCaptions,
                  ageRestricted: rich.ageRestricted ?? v.ageRestricted,
                  topicCategories: rich.topicCategories ?? v.topicCategories,
                  viewCount: Math.max(v.viewCount, rich.viewCount),
                };
              });
              channel = {
                ...channel,
                subscriberCount:
                  apiRes.channel.subscriberCount ?? channel.subscriberCount,
                totalViews: apiRes.channel.totalViews ?? channel.totalViews,
                videoCount: apiRes.channel.videoCount ?? channel.videoCount,
                madeForKids: apiRes.channel.madeForKids ?? channel.madeForKids,
                topicCategories:
                  apiRes.channel.topicCategories ?? channel.topicCategories,
              };
              sourceUsed = 'data_api';
            }
            break;
          } catch (err) {
            if (err instanceof YouTubeDataApiError) {
              lastApiErr = err;
              if (err.status === 403) {
                continue;
              }
            }
            break;
          }
        }
        if (!enrichedFromDataApi && lastApiErr) {
          warnings.push(`Data API enrichment skipped (${lastApiErr.reason}).`);
        }
      }
    }

    // Opportunistically enrich latest 15 videos with exact ISO timestamps from public YouTube RSS
    let rssEnrichedCount = 0;
    const rssMap = await fetchChannelRssFeed(channel.id);
    if (rssMap.size > 0) {
      videos = videos.map((v) => {
        const rss = rssMap.get(v.id);
        if (!rss) return v;
        rssEnrichedCount += 1;
        return {
          ...v,
          publishedAt: rss.publishedAt,
          viewCount:
            rss.viewCount && rss.viewCount > v.viewCount
              ? rss.viewCount
              : v.viewCount,
        };
      });
    }

    // Compute and store channel baselines before persisting
    const baselineLong = computeChannelFormatBaseline(videos, 'long');
    const baselineShort = computeChannelFormatBaseline(videos, 'short');
    channel = {
      ...channel,
      medianViewsLong: baselineLong.medianViews,
      medianViewsShort: baselineShort.medianViews,
      medianVphLong: baselineLong.medianVph,
    };

    await upsertChannel(channel);
    await upsertVideosAndSnapshots(videos);
    await setCached(
      cacheKey,
      { channel, videos, sourceUsed, rssEnrichedCount },
      CHANNEL_CACHE_TTL_MS,
    );

    return this.assembleChannelBreakdown(
      channel,
      videos,
      sourceUsed,
      rssEnrichedCount,
      warnings,
      workspaceId,
    );
  }

  private async assembleChannelBreakdown(
    channel: ChannelSummary,
    rawVideos: VideoRecord[],
    sourceUsed: DataSourceType,
    rssEnrichedCount: number,
    warnings: string[],
    workspaceId = 'default',
  ): Promise<ChannelBreakdownResult> {
    const videos = sortVideosNewestFirst(rawVideos);
    const baselineLong = computeChannelFormatBaseline(videos, 'long');
    const baselineShort = computeChannelFormatBaseline(videos, 'short');
    const savedSet = await getSavedVideoIds(
      videos.map((v) => v.id),
      workspaceId,
    );
    const inWatchlist = await isChannelInWatchlist(channel.id, workspaceId);

    const enriched: EnrichedVideo[] = videos.map((video) => {
      const outlier = computeVideoOutlierMetrics(video, videos, undefined, {
        channelSubscriberCount: channel.subscriberCount,
      });
      const titlePatterns = extractTitlePatterns(video.title);
      const seoAudit = scoreVideoPackagingSeo(video);
      return {
        video,
        channel,
        outlier,
        titlePatterns,
        seoAudit,
        isSaved: savedSet.has(video.id),
      };
    });

    const hitCount = enriched.filter((e) => e.outlier.outlierScore >= 2).length;
    const outlierHitRate =
      enriched.length > 0 ? Math.round((hitCount / enriched.length) * 100) : 0;

    const titleInsights = aggregateChannelTitleInsights(
      enriched.map((e) => ({
        titlePatterns: e.titlePatterns,
        outlierScore: e.outlier.outlierScore,
      })),
    );
    const strategy = buildChannelStrategyReport(enriched);

    return {
      channel,
      videos: enriched,
      baselineLong,
      baselineShort,
      outlierHitRate,
      titleInsights,
      strategy,
      sourceUsed,
      rssEnrichedCount,
      inWatchlist,
      warnings,
    };
  }

  /**
   * 2-Stage Niche Outlier Discovery:
   * 1) Search YouTube candidates for `query`
   * 2) Deduplicate unique channels & hydrate each channel's baseline (from cache or live)
   *    to calculate real Outlier Multiplier, VPH, Velocity Ratio & 1-of-10 Rank!
   */
  async searchNicheOutliers(
    rawFilters: NicheOutlierSearchFilters & {
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    },
    extraOptions: {
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<NicheOutlierSearchResult> {
    const startMs = Date.now();
    const settings = await getStoredSettings();
    const youtubeApiKeyOverride =
      extraOptions.youtubeApiKeyOverride ?? rawFilters.youtubeApiKeyOverride;
    const workspaceId =
      extraOptions.workspaceId ?? rawFilters.workspaceId ?? 'default';
    const apiKeys = resolveYouTubeApiKeys(
      youtubeApiKeyOverride,
      settings.youtubeApiKey,
    );
    const filters: Required<NicheOutlierSearchFilters> = {
      query: rawFilters.query.trim(),
      format: rawFilters.format ?? 'all',
      minOutlierScore: rawFilters.minOutlierScore ?? 0,
      uploadDate: rawFilters.uploadDate ?? 'any',
      sortBy: rawFilters.sortBy ?? 'outlier',
      hl: rawFilters.hl || settings.defaultHl || 'en',
      gl: rawFilters.gl || settings.defaultGl || 'US',
      limit: Math.min(Math.max(rawFilters.limit ?? 20, 4), 35),
    };

    const warnings: string[] = [];
    if (!filters.query) {
      return {
        query: '',
        filters,
        videos: [],
        telemetry: {
          sourceUsed: 'innertube',
          rawCandidates: 0,
          channelsHydrated: 0,
          cachedChannels: 0,
          durationMs: Date.now() - startMs,
          warnings: ['Search query is empty.'],
        },
      };
    }

    const searchCacheKey = `search:v1:${filters.query.toLowerCase()}:${filters.format}:${filters.uploadDate}:${filters.hl}:${filters.gl}`;
    let candidates = await getCached<VideoRecord[]>(searchCacheKey);
    let sourceUsed: DataSourceType = candidates ? 'cache' : 'innertube';

    if (!candidates) {
      const durationOpt =
        filters.format === 'short'
          ? 'short'
          : filters.format === 'long'
            ? 'medium'
            : 'all';

      if (settings.dataMode === 'data_api' && apiKeys.length > 0) {
        let last403Error: YouTubeDataApiError | null = null;
        for (const key of apiKeys) {
          try {
            candidates = await searchVideosDataApi(filters.query, key, {
              limit: Math.max(filters.limit, 24),
              uploadDate: filters.uploadDate,
              hl: filters.hl,
              gl: filters.gl,
            });
            sourceUsed = 'data_api';
            break;
          } catch (err) {
            if (err instanceof YouTubeDataApiError && err.status === 403) {
              last403Error = err;
              continue;
            }
            throw err;
          }
        }
        if (!candidates && last403Error) {
          warnings.push(
            `Data API search quota reached (${last403Error.reason}); fell back to InnerTube search.`,
          );
        }
      }

      if (!candidates) {
        candidates = await searchVideosInnertube(filters.query, {
          limit: Math.max(filters.limit + 6, 26),
          uploadDate: filters.uploadDate,
          duration: durationOpt,
          lang: filters.hl,
          location: filters.gl,
        });
        sourceUsed = 'innertube';
      }

      await setCached(searchCacheKey, candidates, SEARCH_CACHE_TTL_MS);
    }

    const filteredCandidates = candidates.filter((v) => {
      if (filters.format === 'long') return !v.isShort;
      if (filters.format === 'short') return v.isShort;
      return true;
    });

    // Hydrate top 12 unique channels concurrently (limit 3) so every video gets a real channel baseline
    const uniqueChannelIds = Array.from(
      new Set(
        filteredCandidates
          .map((v) => v.channelId)
          .filter((id) => /^UC[A-Za-z0-9_-]{22}$/.test(id)),
      ),
    ).slice(0, 12);

    let cachedChannels = 0;
    const channelPools = new Map<
      string,
      { channel: ChannelSummary; videos: VideoRecord[] }
    >();

    await mapWithConcurrency(uniqueChannelIds, 3, async (channelId) => {
      try {
        // Check if recently hydrated in SQLite first
        const existingChannel = await getChannelById(channelId);
        if (existingChannel) {
          const ageMs = Date.now() - Date.parse(existingChannel.updatedAt);
          if (!Number.isNaN(ageMs) && ageMs < CHANNEL_CACHE_TTL_MS) {
            const dbVideos = await getVideosByChannelId(channelId);
            if (dbVideos.length >= 6) {
              cachedChannels += 1;
              channelPools.set(channelId, {
                channel: existingChannel,
                videos: dbVideos,
              });
              return;
            }
          }
        }

        const breakdown = await this.getChannelBreakdown(channelId, {
          limit: 24,
          includeShorts: filters.format === 'short',
          hl: filters.hl,
          gl: filters.gl,
          youtubeApiKeyOverride,
          workspaceId,
        });
        channelPools.set(channelId, {
          channel: breakdown.channel,
          videos: breakdown.videos.map((e) => e.video),
        });
      } catch (err) {
        warnings.push(
          `Skipped baseline for ${channelId}: ${err instanceof Error ? err.message : 'fetch failed'}`,
        );
      }
    });

    const savedSet = await getSavedVideoIds(
      filteredCandidates.map((v) => v.id),
      workspaceId,
    );
    const enrichedList: EnrichedVideo[] = [];

    for (const candidate of filteredCandidates) {
      const pool = channelPools.get(candidate.channelId);
      const peerVideos = pool?.videos.length ? pool.videos : [candidate];
      const mergedTarget =
        peerVideos.find((v) => v.id === candidate.id) || candidate;

      const effectiveTarget: VideoRecord = {
        ...mergedTarget,
        viewCount: Math.max(candidate.viewCount, mergedTarget.viewCount),
        channelAvatarUrl:
          candidate.channelAvatarUrl ||
          pool?.channel.avatarUrl ||
          mergedTarget.channelAvatarUrl ||
          null,
      };

      const outlier = computeVideoOutlierMetrics(
        effectiveTarget,
        peerVideos,
        undefined,
        { channelSubscriberCount: pool?.channel.subscriberCount ?? null },
      );
      if (outlier.outlierScore < filters.minOutlierScore) {
        continue;
      }

      enrichedList.push({
        video: effectiveTarget,
        channel: pool?.channel ?? null,
        outlier,
        titlePatterns: extractTitlePatterns(effectiveTarget.title),
        seoAudit: scoreVideoPackagingSeo(effectiveTarget),
        isSaved: savedSet.has(effectiveTarget.id),
      });
    }

    if (filters.sortBy !== 'relevance') {
      enrichedList.sort((a, b) => {
        switch (filters.sortBy) {
          case 'vph':
            return b.outlier.viewsPerHour - a.outlier.viewsPerHour;
          case 'views':
            return b.video.viewCount - a.video.viewCount;
          case 'recent': {
            const ta = a.video.publishedAt ? Date.parse(a.video.publishedAt) : 0;
            const tb = b.video.publishedAt ? Date.parse(b.video.publishedAt) : 0;
            return tb - ta;
          }
          case 'outlier':
          default:
            return b.outlier.outlierScore - a.outlier.outlierScore;
        }
      });
    }

    return {
      query: filters.query,
      filters,
      videos: enrichedList.slice(0, filters.limit),
      telemetry: {
        sourceUsed,
        rawCandidates: filteredCandidates.length,
        channelsHydrated: channelPools.size,
        cachedChannels,
        durationMs: Date.now() - startMs,
        warnings,
      },
    };
  }

  async getVideoDetail(
    videoInput: string,
    options: {
      includeTranscript?: boolean;
      hl?: string;
      gl?: string;
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<VideoDetailResult> {
    const videoId = parseVideoId(videoInput);
    if (!videoId) {
      throw new Error(`Invalid YouTube video ID or URL: "${videoInput}"`);
    }

    const settings = await getStoredSettings();
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';
    const workspaceId = options.workspaceId ?? 'default';
    const apiKeys = resolveYouTubeApiKeys(
      options.youtubeApiKeyOverride,
      settings.youtubeApiKey,
    );

    let video: VideoRecord | null = null;
    if (apiKeys.length > 0 && settings.dataMode !== 'innertube') {
      for (const key of apiKeys) {
        try {
          video = await fetchVideoDetailDataApi(videoId, key);
          if (video) break;
        } catch (err) {
          if (err instanceof YouTubeDataApiError && err.status === 403) {
            continue;
          }
          break;
        }
      }
    }
    if (!video) {
      video = await fetchVideoDetailInnertube(videoId, hl, gl);
    }

    // Hydrate parent channel for accurate Outlier Multiplier & channel median
    let channel: ChannelSummary | null = null;
    let channelVideos: VideoRecord[] = [video];

    if (video.channelId) {
      try {
        const breakdown = await this.getChannelBreakdown(video.channelId, {
          limit: 30,
          includeShorts: video.isShort,
          hl,
          gl,
          youtubeApiKeyOverride: options.youtubeApiKeyOverride,
          workspaceId,
        });
        channel = breakdown.channel;
        channelVideos = breakdown.videos.map((e) => e.video);
      } catch {
        channel = await getChannelById(video.channelId);
        if (channel) {
          channelVideos = await getVideosByChannelId(video.channelId);
        }
      }
    }

    // Persist latest detailed metadata + snapshot
    if (channel) {
      video = {
        ...video,
        channelTitle: channel.title,
        channelHandle: channel.handle,
        channelAvatarUrl: channel.avatarUrl,
      };
    }
    await upsertVideosAndSnapshots([video]);

    const poolWithTarget = channelVideos.some((v) => v.id === video!.id)
      ? channelVideos.map((v) => (v.id === video!.id ? video! : v))
      : [video, ...channelVideos];

    const outlier = computeVideoOutlierMetrics(video, poolWithTarget, undefined, {
      channelSubscriberCount: channel?.subscriberCount ?? null,
    });
    const titlePatterns = extractTitlePatterns(video.title);
    const seoAudit = scoreVideoPackagingSeo(video);
    const savedRecord = await getSavedOutlier(video.id, workspaceId);

    const enriched: EnrichedVideo = {
      video,
      channel,
      outlier,
      titlePatterns,
      seoAudit,
      isSaved: Boolean(savedRecord),
    };

    let transcript: TranscriptResult = {
      available: false,
      language: null,
      segments: [],
      fullText: '',
      reason: 'Transcript not requested.',
    };

    if (options.includeTranscript !== false) {
      const trCacheKey = `transcript:v1:${videoId}:${hl}`;
      const cachedTr = await getCached<TranscriptResult>(trCacheKey);
      if (cachedTr) {
        transcript = cachedTr;
      } else {
        transcript = await fetchTranscriptInnertube(videoId, hl, gl);
        if (transcript.available) {
          await setCached(trCacheKey, transcript, TRANSCRIPT_CACHE_TTL_MS);
        }
      }
    }

    const adSuitability = evaluateAdSuitabilityRisk({
      title: video.title,
      description: video.description,
      tags: video.tags,
      transcriptSegments: transcript.available ? transcript.segments : undefined,
      madeForKids: video.madeForKids,
      ageRestricted: video.ageRestricted,
      topicCategories: video.topicCategories,
    });

    const [snapshots, aiAnalyses] = await Promise.all([
      getVideoSnapshots(video.id),
      getAiAnalysesForVideo(video.id, workspaceId),
    ]);

    return {
      enriched,
      snapshots,
      transcript,
      aiAnalyses,
      savedRecord,
      adSuitability,
    };
  }

  async researchKeywords(
    seed: string,
    options: {
      hl?: string;
      gl?: string;
      expandQuestions?: boolean;
      analyzeCompetition?: boolean;
      includeTrends?: boolean;
      channelContext?: KeywordChannelContext | null;
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<KeywordResearchResult> {
    const trimmed = seed.trim();
    if (!trimmed) {
      throw new Error('Keyword seed cannot be empty.');
    }

    const settings = await getStoredSettings();
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';
    const workspaceId = options.workspaceId ?? 'default';
    const expandQuestions = options.expandQuestions !== false;
    const analyzeCompetition = options.analyzeCompetition !== false;
    const includeTrends = options.includeTrends !== false;

    const attachPersonalized = (
      competition: KeywordCompetitionResult | null,
    ): KeywordCompetitionResult | null => {
      if (!competition) return null;
      if (
        options.channelContext &&
        (options.channelContext.subscriberCount !== null ||
          options.channelContext.medianViewsLong !== null)
      ) {
        return {
          ...competition,
          personalizedScore: computePersonalizedKeywordScore(
            competition.topVideos,
            options.channelContext,
          ),
        };
      }
      return competition;
    };

    const cacheKey = `kw:v2:${trimmed.toLowerCase()}:${hl}:${gl}:${expandQuestions}:${analyzeCompetition}:${includeTrends}`;
    const cached = await getCached<KeywordResearchResult>(cacheKey);
    if (cached) {
      const rehydrated = await rehydrateCompetitionSavedState(
        cached.competition,
        workspaceId,
      );
      return {
        ...cached,
        competition: attachPersonalized(rehydrated),
      };
    }

    const trendsCacheKey = `trends:v1:${trimmed.toLowerCase()}:${hl}:${gl}`;
    const [suggestions, cachedTrends] = await Promise.all([
      expandKeywordSuggestions(trimmed, {
        hl,
        gl,
        expandQuestions,
        includeAlphabet: true,
      }),
      includeTrends
        ? getCached<Awaited<ReturnType<typeof fetchYouTubeTrendsInterest>>>(
            trendsCacheKey,
          )
        : Promise.resolve(null),
    ]);

    let trends = cachedTrends;
    if (includeTrends && !trends) {
      trends = await fetchYouTubeTrendsInterest(trimmed, { hl, gl });
      await setCached(
        trendsCacheKey,
        trends,
        trends.available ? 12 * 3_600_000 : 30 * 60_000,
      );
    }

    let competition: KeywordCompetitionResult | null = null;
    if (analyzeCompetition) {
      // Preserve YouTube's native SERP ranking order (NOT sorted by global views)
      const searchRes = await this.searchNicheOutliers({
        query: trimmed,
        hl,
        gl,
        limit: 12,
        sortBy: 'relevance',
        youtubeApiKeyOverride: options.youtubeApiKeyOverride,
        workspaceId,
      });
      competition = computeKeywordCompetitionMetrics(trimmed, searchRes.videos, {
        suggestionsCount: suggestions.length,
        trends,
      });
    }

    const result: KeywordResearchResult = {
      seed: trimmed,
      hl,
      gl,
      suggestions,
      competition,
      fetchedAt: new Date().toISOString(),
    };

    await setCached(
      cacheKey,
      {
        ...result,
        competition: stripCompetitionSavedState(
          competition ? { ...competition, personalizedScore: null } : null,
        ),
      },
      KEYWORD_CACHE_TTL_MS,
    );
    return {
      ...result,
      competition: attachPersonalized(competition),
    };
  }

  async runVideoAiAnalysis(input: {
    videoInput: string;
    task: AiTaskType;
    userNiche?: string;
    forceRefresh?: boolean;
    providerOverride?: AiProviderId;
    apiKeyOverride?: string;
    modelOverride?: string;
    baseUrlOverride?: string;
    strictSsrf?: boolean;
    allowLocalOllama?: boolean;
    youtubeApiKeyOverride?: string;
    workspaceId?: string;
  }): Promise<AiAnalysisRecord> {
    const workspaceId = input.workspaceId ?? 'default';
    const rawSettings = await getStoredSettings();
    const settings =
      input.providerOverride && input.apiKeyOverride
        ? {
            ...rawSettings,
            aiProvider: input.providerOverride,
            aiModel:
              input.modelOverride?.trim() ||
              (rawSettings.aiProvider === input.providerOverride
                ? rawSettings.aiModel
                : DEFAULT_MODELS_BY_PROVIDER[input.providerOverride]),
            openaiApiKey:
              input.providerOverride === 'openai'
                ? input.apiKeyOverride
                : rawSettings.openaiApiKey,
            anthropicApiKey:
              input.providerOverride === 'anthropic'
                ? input.apiKeyOverride
                : rawSettings.anthropicApiKey,
            geminiApiKey:
              input.providerOverride === 'gemini'
                ? input.apiKeyOverride
                : rawSettings.geminiApiKey,
            openrouterApiKey:
              input.providerOverride === 'openrouter'
                ? input.apiKeyOverride
                : rawSettings.openrouterApiKey,
            customApiKey:
              input.providerOverride === 'custom'
                ? input.apiKeyOverride
                : rawSettings.customApiKey,
            customBaseUrl:
              input.providerOverride === 'custom' && input.baseUrlOverride
                ? input.baseUrlOverride
                : rawSettings.customBaseUrl,
          }
        : rawSettings;
    if (!isAiProviderConfigured(settings)) {
      throw new Error(
        `AI provider "${settings.aiProvider}" is not configured. Open Settings to add your API key or configure local Ollama.`,
      );
    }

    const detail = await this.getVideoDetail(input.videoInput, {
      includeTranscript:
        input.task === 'hook_pacing' || input.task === 'outlier_breakdown',
      youtubeApiKeyOverride: input.youtubeApiKeyOverride,
      workspaceId,
    });

    if (!input.forceRefresh && !input.userNiche) {
      const existing = detail.aiAnalyses.find((a) => a.taskType === input.task);
      if (existing) {
        return existing;
      }
    }

    const aiConfig = resolveAiConfig(settings, {
      ...(input.modelOverride ? { model: input.modelOverride } : {}),
      ...(input.baseUrlOverride ? { baseUrl: input.baseUrlOverride } : {}),
    });

    // Enrich AI Studio prompt with cached/live Retention Heatmap, Comment Idea Miner, and Channel top titles
    let heatmap: VideoHeatmapResult | null = null;
    let comments: CommentMiningResult | null = null;
    let channelTopTitles: string[] = [];

    if (input.task !== 'thumbnail_audit') {
      const [hmRes, cmRes, chVideos] = await Promise.all([
        this.getVideoHeatmap(detail.enriched.video.id, {
          youtubeApiKeyOverride: input.youtubeApiKeyOverride,
          workspaceId,
        }).catch(() => null),
        this.mineVideoComments(detail.enriched.video.id, {
          limit: 40,
          youtubeApiKeyOverride: input.youtubeApiKeyOverride,
          workspaceId,
        }).catch(() => null),
        detail.enriched.video.channelId
          ? getVideosByChannelId(detail.enriched.video.channelId).catch(() => [])
          : Promise.resolve([]),
      ]);
      heatmap = hmRes;
      comments = cmRes;
      channelTopTitles = chVideos
        .slice()
        .sort((a, b) => b.viewCount - a.viewCount)
        .slice(0, 8)
        .map((v) => v.title);
    }

    const built = buildAiPromptForTask(
      input.task,
      detail.enriched,
      detail.transcript,
      input.userNiche,
      { heatmap, comments, channelTopTitles },
    );

    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;

    if (built.needsImage) {
      const thumb = await fetchThumbnailAsBase64(
        detail.enriched.video.id,
        detail.enriched.video.thumbnailUrl,
      );
      imageBase64 = thumb.base64;
      imageMimeType = thumb.mimeType;
    }

    const completion = await runAiCompletion({
      provider: aiConfig.provider,
      model: aiConfig.model,
      apiKey: aiConfig.apiKey,
      baseUrl: aiConfig.baseUrl,
      strictSsrf: input.strictSsrf,
      allowLocalOllama: input.allowLocalOllama,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      imageBase64,
      imageMimeType,
      jsonMode: true,
    });

    const structured = parseStructuredAiResponse(completion.text);
    const saved = await saveAiAnalysis({
      workspaceId,
      videoId: detail.enriched.video.id,
      taskType: input.task,
      provider: completion.provider,
      model: completion.model,
      result: structured,
    });

    return {
      ...saved,
      rawText: completion.text,
    };
  }

  async resolveChannelSummary(
    rawInput: string,
    options: { youtubeApiKeyOverride?: string; workspaceId?: string } = {},
  ): Promise<ChannelSummary> {
    const channelId = await resolveChannelIdInnertube(rawInput);
    const cached = await getChannelById(channelId);
    if (cached) return cached;
    const breakdown = await this.getChannelBreakdown(channelId, {
      limit: 15,
      youtubeApiKeyOverride: options.youtubeApiKeyOverride,
      workspaceId: options.workspaceId,
    });
    return breakdown.channel;
  }

  async refreshWatchlist(
    minOutlierScore = 1.5,
    options: { workspaceId?: string; youtubeApiKeyOverride?: string } = {},
  ): Promise<{
    channelsRefreshed: number;
    outliers: EnrichedVideo[];
    errors: Array<{ channelId: string; error: string }>;
  }> {
    const workspaceId = options.workspaceId ?? 'default';
    const tracked = await listWatchlistChannels(workspaceId);
    const outliers: EnrichedVideo[] = [];
    const errors: Array<{ channelId: string; error: string }> = [];

    await mapWithConcurrency(tracked, 2, async (item) => {
      try {
        const res = await this.getChannelBreakdown(item.channelId, {
          limit: 20,
          forceRefresh: true,
          workspaceId,
          youtubeApiKeyOverride: options.youtubeApiKeyOverride,
        });
        await touchWatchlistChannel(item.channelId, workspaceId);
        for (const v of res.videos) {
          if (v.outlier.outlierScore >= minOutlierScore) {
            outliers.push(v);
          }
        }
      } catch (err) {
        errors.push({
          channelId: item.channelId,
          error: err instanceof Error ? err.message : 'Failed to refresh channel',
        });
      }
    });

    outliers.sort((a, b) => b.outlier.outlierScore - a.outlier.outlierScore);
    return {
      channelsRefreshed: tracked.length - errors.length,
      outliers: outliers.slice(0, 30),
      errors,
    };
  }

  async getCachedWatchlistOutliers(
    minOutlierScore = 1.5,
    options: { workspaceId?: string } = {},
  ): Promise<EnrichedVideo[]> {
    const workspaceId = options.workspaceId ?? 'default';
    const tracked = await listWatchlistChannels(workspaceId);
    if (tracked.length === 0) return [];
    const allOutliers: EnrichedVideo[] = [];
    const allIds: string[] = [];

    for (const ch of tracked) {
      const channel = await getChannelById(ch.channelId);
      const vids = await getVideosByChannelId(ch.channelId);
      if (vids.length === 0) continue;
      for (const v of vids) {
        allIds.push(v.id);
        const outlier = computeVideoOutlierMetrics(v, vids, undefined, {
          channelSubscriberCount: channel?.subscriberCount ?? null,
        });
        if (outlier.outlierScore >= minOutlierScore) {
          allOutliers.push({
            video: v,
            channel,
            outlier,
            titlePatterns: extractTitlePatterns(v.title),
            seoAudit: scoreVideoPackagingSeo(v),
          });
        }
      }
    }

    const savedSet = await getSavedVideoIds(allIds, workspaceId);
    for (const item of allOutliers) {
      item.isSaved = savedSet.has(item.video.id);
    }

    return allOutliers
      .sort((a, b) => b.outlier.outlierScore - a.outlier.outlierScore)
      .slice(0, 12);
  }

  async auditChannelDemonetization(
    rawInput: string,
    options: {
      includeThumbnails?: boolean;
      includeTranscripts?: boolean;
      includeAiReview?: boolean;
      forceRefresh?: boolean;
      hl?: string;
      gl?: string;
      youtubeApiKeyOverride?: string;
      providerOverride?: AiProviderId;
      apiKeyOverride?: string;
      modelOverride?: string;
      baseUrlOverride?: string;
      strictSsrf?: boolean;
      allowLocalOllama?: boolean;
      workspaceId?: string;
    } = {},
  ): Promise<DemonetizationAuditResult> {
    const rawSettings = await getStoredSettings();
    const settings =
      options.providerOverride && options.apiKeyOverride
        ? {
            ...rawSettings,
            aiProvider: options.providerOverride,
            aiModel:
              options.modelOverride?.trim() ||
              DEFAULT_MODELS_BY_PROVIDER[options.providerOverride],
            openaiApiKey:
              options.providerOverride === 'openai'
                ? options.apiKeyOverride
                : rawSettings.openaiApiKey,
            anthropicApiKey:
              options.providerOverride === 'anthropic'
                ? options.apiKeyOverride
                : rawSettings.anthropicApiKey,
            geminiApiKey:
              options.providerOverride === 'gemini'
                ? options.apiKeyOverride
                : rawSettings.geminiApiKey,
            openrouterApiKey:
              options.providerOverride === 'openrouter'
                ? options.apiKeyOverride
                : rawSettings.openrouterApiKey,
            customApiKey:
              options.providerOverride === 'custom'
                ? options.apiKeyOverride
                : rawSettings.customApiKey,
            customBaseUrl:
              options.providerOverride === 'custom' && options.baseUrlOverride
                ? options.baseUrlOverride
                : rawSettings.customBaseUrl,
          }
        : rawSettings;
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';

    if (options.includeAiReview && !isAiProviderConfigured(settings)) {
      throw new Error(
        `AI provider "${settings.aiProvider}" is not configured. Open Settings to add your API key or configure local Ollama before running Deep AI Review.`,
      );
    }

    const breakdown = await this.getChannelBreakdown(rawInput, {
      limit: 30,
      includeShorts: true,
      forceRefresh: options.forceRefresh,
      hl,
      gl,
      youtubeApiKeyOverride: options.youtubeApiKeyOverride,
      workspaceId: options.workspaceId,
    });

    const rawVideos = breakdown.videos.map((e) => e.video);
    const longPool = rawVideos.filter((v) => !v.isShort);
    const analysisPool = longPool.length >= 4 ? longPool : rawVideos;

    const thumbnailAnalysis =
      options.includeThumbnails !== false
        ? await analyzeThumbnailsVisualSimilarity(analysisPool, 10)
        : {
            avgSimilarity: null,
            maxPairSimilarity: null,
            highSimilarityPairsCount: 0,
            comparedCount: 0,
            sampledCount: 0,
            topSimilarPairs: [],
          };

    const transcriptTargets =
      options.includeTranscripts !== false ? analysisPool.slice(0, 4) : [];

    const transcripts = await mapWithConcurrency(
      transcriptTargets,
      2,
      async (v) => {
        const trCacheKey = `transcript:v1:${v.id}:${hl}`;
        const cachedTr = await getCached<TranscriptResult>(trCacheKey);
        if (cachedTr) {
          return { videoId: v.id, transcript: cachedTr };
        }
        const tr = await fetchTranscriptInnertube(v.id, hl, gl);
        if (tr.available) {
          await setCached(trCacheKey, tr, TRANSCRIPT_CACHE_TTL_MS);
        }
        return { videoId: v.id, transcript: tr };
      },
    );

    let audit = evaluateDemonetizationRisk({
      channel: breakdown.channel,
      videos: rawVideos,
      thumbnailAnalysis,
      transcripts,
    });

    if (options.includeAiReview) {
      const aiConfig = resolveAiConfig(settings, {
        ...(options.modelOverride ? { model: options.modelOverride } : {}),
        ...(options.baseUrlOverride ? { baseUrl: options.baseUrlOverride } : {}),
      });
      const canAttachGrid =
        options.includeThumbnails !== false &&
        supportsVisionModel(aiConfig.provider, aiConfig.model);
      const contactSheet = canAttachGrid
        ? await buildThumbnailContactSheetBase64(analysisPool.slice(0, 9)).catch(
            () => null,
          )
        : null;
      const openers = transcripts
        .filter((t) => t.transcript.available && t.transcript.fullText)
        .map((t) => t.transcript.fullText.slice(0, 320));
      const { completion } = await runAiCompletionWithVisionFallback(
        {
          provider: aiConfig.provider,
          model: aiConfig.model,
          apiKey: aiConfig.apiKey,
          baseUrl: aiConfig.baseUrl,
          strictSsrf: options.strictSsrf,
          allowLocalOllama: options.allowLocalOllama,
          jsonMode: true,
        },
        {
          imageBase64: contactSheet?.base64,
          imageMimeType: contactSheet?.mimeType,
          buildPrompts: (hasVisualGrid) =>
            buildDemonetizationAiPrompt(
              audit,
              analysisPool.map((v) => v.title),
              openers,
              { hasVisualGrid },
            ),
        },
      );
      const parsed = parseStructuredAiResponse(completion.text);
      if ('reviewerPerspective' in parsed) {
        audit = attachDemonetizationAiReview(
          audit,
          parsed as unknown as DemonetizationAiReview,
        );
      } else {
        audit = attachDemonetizationAiReview(audit, {
          reviewerPerspective: completion.text.slice(0, 600),
          topTriggers: [],
          channelStrengths: [],
          thirtyDayActionPlan: [],
        });
      }
    }

    return audit;
  }

  async runPrePublishCheck(
    input: PrePublishCheckInput & {
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    },
    extraOptions: {
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<PrePublishFlightResult> {
    const settings = await getStoredSettings();
    const hl = settings.defaultHl || 'en';
    const gl = settings.defaultGl || 'US';

    const breakdown = await this.getChannelBreakdown(input.channel, {
      limit: 25,
      includeShorts: false,
      hl,
      gl,
      youtubeApiKeyOverride:
        extraOptions.youtubeApiKeyOverride ?? input.youtubeApiKeyOverride,
      workspaceId: extraOptions.workspaceId ?? input.workspaceId,
    });

    const rawVideos = breakdown.videos.map((e) => e.video);
    const longPool = rawVideos.filter((v) => !v.isShort);
    const pool = (longPool.length >= 4 ? longPool : rawVideos).slice(0, 12);

    let thumbnailComparison: {
      avgSimilarity: number | null;
      maxSimilarity: number | null;
      closestVideoId: string | null;
    } | null = null;

    let draftThumbVector: ThumbnailSampleVector | null = null;
    if (input.thumbnailBase64) {
      draftThumbVector = decodeThumbnailBase64ToVector(
        'draft',
        input.thumbnailBase64,
      );
    } else if (input.thumbnailUrl) {
      draftThumbVector = await fetchSingleThumbnailVector(
        'draft',
        input.thumbnailUrl,
      );
    }

    if (draftThumbVector) {
      const sampleVectors = await fetchThumbnailSampleVectors(pool, 10);
      thumbnailComparison = compareTargetThumbnailAgainstPool(
        draftThumbVector,
        sampleVectors,
      );
    }

    const recentTranscripts =
      input.script && input.script.trim().length >= 30
        ? await mapWithConcurrency(pool.slice(0, 3), 2, async (v) => {
            const trCacheKey = `transcript:v1:${v.id}:${hl}`;
            const cachedTr = await getCached<TranscriptResult>(trCacheKey);
            if (cachedTr) return { videoId: v.id, transcript: cachedTr };
            const tr = await fetchTranscriptInnertube(v.id, hl, gl);
            if (tr.available) {
              await setCached(trCacheKey, tr, TRANSCRIPT_CACHE_TTL_MS);
            }
            return { videoId: v.id, transcript: tr };
          })
        : [];

    return evaluatePrePublishFlightCheck({
      channel: breakdown.channel,
      recentVideos: rawVideos,
      recentTranscripts,
      draftTitle: input.title,
      draftScript: input.script,
      draftDurationSeconds: input.durationSeconds,
      thumbnailComparison,
    });
  }

  async auditChannelPortfolio(
    channels: string[],
    options: {
      workspaceId?: string;
      includeThumbnails?: boolean;
      includeTranscripts?: boolean;
      forceRefresh?: boolean;
      persistToPortfolio?: boolean;
      youtubeApiKeyOverride?: string;
    } = {},
  ): Promise<PortfolioAuditBatchResult> {
    const cleaned = Array.from(
      new Set(channels.map((c) => c.trim()).filter(Boolean)),
    ).slice(0, 25);

    const items = await mapWithConcurrency(cleaned, 2, async (chInput) => {
      try {
        const audit = await this.auditChannelDemonetization(chInput, {
          includeThumbnails: options.includeThumbnails,
          includeTranscripts: options.includeTranscripts,
          forceRefresh: options.forceRefresh,
          youtubeApiKeyOverride: options.youtubeApiKeyOverride,
          workspaceId: options.workspaceId,
        });
        let record;
        if (options.persistToPortfolio !== false) {
          record = await recordPortfolioAuditSnapshot({
            workspaceId: options.workspaceId,
            channel: audit.channel,
            overallRiskScore: audit.overallRiskScore,
            verdict: audit.verdict,
          });
        }
        return { channel: chInput, audit, record };
      } catch (err) {
        return {
          channel: chInput,
          error: err instanceof Error ? err.message : 'Channel audit failed',
        };
      }
    });

    items.sort((a, b) => {
      const sa = a.audit?.overallRiskScore ?? -1;
      const sb = b.audit?.overallRiskScore ?? -1;
      return sb - sa;
    });

    const succeeded = items.filter((i) => i.audit);
    const avgRiskScore =
      succeeded.length > 0
        ? Math.round(
            succeeded.reduce((sum, i) => sum + (i.audit?.overallRiskScore ?? 0), 0) /
              succeeded.length,
          )
        : 0;
    const highRiskChannelsCount = succeeded.filter(
      (i) =>
        i.audit?.verdict === 'high_risk' || i.audit?.verdict === 'critical_risk',
    ).length;

    return {
      auditedCount: succeeded.length,
      failedCount: items.length - succeeded.length,
      avgRiskScore,
      highRiskChannelsCount,
      items,
      auditedAt: new Date().toISOString(),
    };
  }

  async getVideoHeatmap(
    videoInput: string,
    options: {
      forceRefresh?: boolean;
      hl?: string;
      gl?: string;
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<VideoHeatmapResult> {
    const videoId = parseVideoId(videoInput);
    if (!videoId) {
      throw new Error(`Invalid YouTube video ID or URL: "${videoInput}"`);
    }
    const settings = await getStoredSettings();
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';

    const cacheKey = `heatmap:v1:${videoId}:${hl}:${gl}`;
    if (!options.forceRefresh) {
      const cached = await getCached<VideoHeatmapResult>(cacheKey);
      if (cached) return cached;
    }

    const [markers, detail] = await Promise.all([
      fetchVideoHeatmapInnertube(videoId, hl, gl),
      this.getVideoDetail(videoId, {
        includeTranscript: true,
        hl,
        gl,
        youtubeApiKeyOverride: options.youtubeApiKeyOverride,
        workspaceId: options.workspaceId,
      }).catch(() => null),
    ]);

    const result = analyzeHeatmapRetention(
      videoId,
      markers,
      detail?.transcript.segments ?? [],
      detail?.enriched.video.durationSeconds,
    );
    await setCached(cacheKey, result, SEARCH_CACHE_TTL_MS * 3);
    return result;
  }

  async mineVideoComments(
    videoInput: string,
    options: {
      limit?: number;
      sortBy?: 'TOP_COMMENTS' | 'NEWEST_FIRST';
      forceRefresh?: boolean;
      hl?: string;
      gl?: string;
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<CommentMiningResult> {
    const videoId = parseVideoId(videoInput);
    if (!videoId) {
      throw new Error(`Invalid YouTube video ID or URL: "${videoInput}"`);
    }
    const settings = await getStoredSettings();
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';
    const limit = Math.min(Math.max(options.limit ?? 60, 10), 120);
    const sortBy = options.sortBy ?? 'TOP_COMMENTS';

    const cacheKey = `comments:v1:${videoId}:${limit}:${sortBy}:${hl}:${gl}`;
    if (!options.forceRefresh) {
      const cached = await getCached<CommentMiningResult>(cacheKey);
      if (cached) return cached;
    }

    try {
      const comments = await fetchVideoCommentsInnertube(
        videoId,
        limit,
        sortBy,
        hl,
        gl,
      );
      const result = mineCommentInsights(videoId, comments);
      await setCached(cacheKey, result, SEARCH_CACHE_TTL_MS * 3);
      return result;
    } catch (err) {
      return {
        videoId,
        available: false,
        totalSampled: 0,
        unansweredQuestions: [],
        painPointsAndRequests: [],
        objectionsAndDebates: [],
        ideaClusters: [],
        topComments: [],
        reason:
          err instanceof Error
            ? err.message
            : 'Unable to fetch comments for this video.',
      };
    }
  }

  async getVideoSponsorIntel(
    videoInput: string,
    options: {
      forceRefresh?: boolean;
      hl?: string;
      gl?: string;
      youtubeApiKeyOverride?: string;
      workspaceId?: string;
    } = {},
  ): Promise<SponsorIntelResult> {
    const videoId = parseVideoId(videoInput);
    if (!videoId) {
      throw new Error(`Invalid YouTube video ID or URL: "${videoInput}"`);
    }
    const settings = await getStoredSettings();
    const hl = options.hl || settings.defaultHl || 'en';
    const gl = options.gl || settings.defaultGl || 'US';

    const cacheKey = `sponsors:v1:${videoId}:${hl}:${gl}`;
    if (!options.forceRefresh) {
      const cached = await getCached<SponsorIntelResult>(cacheKey);
      if (cached) return cached;
    }

    const [segments, detail] = await Promise.all([
      fetchSponsorBlockSegments(videoId),
      this.getVideoDetail(videoId, {
        includeTranscript: true,
        hl,
        gl,
        youtubeApiKeyOverride: options.youtubeApiKeyOverride,
        workspaceId: options.workspaceId,
      }).catch(() => null),
    ]);

    const result = analyzeSponsorIntelligence({
      videoId,
      segments,
      description: detail?.enriched.video.description ?? null,
      transcriptSegments: detail?.transcript.segments ?? [],
      durationSeconds: detail?.enriched.video.durationSeconds,
    });
    await setCached(cacheKey, result, TRANSCRIPT_CACHE_TTL_MS);
    return result;
  }
}

export const hybridYouTube = new HybridYouTubeClient();

export { parseVideoId, parseChannelInput };
export type { ChannelBreakdownResult, NicheOutlierSearchResult, VideoDetailResult };
