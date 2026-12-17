import { isCloudMode } from '../config/runtime.js';
import { ensureDbReady } from '../db/client.js';
import {
  addWatchlistChannel,
  getStoredSettings,
  isAiProviderConfigured,
  listRecentPackagingChanges,
  listSavedOutliers,
  listWatchlistChannels,
  removeSavedOutlier,
  removeWatchlistChannel,
  saveAuditRun,
  saveOutlier,
} from '../db/repo.js';
import { formatMicroUsd } from '../format.js';
import type {
  AiProviderId,
  ByokVaultProvider,
  GatewayBillingMode,
  GatewayExecutionResult,
  GatewayTransport,
  GatewayWorkspaceRecord,
} from '../types.js';
import { hybridYouTube } from '../youtube/hybrid.js';
import { parseVideoId } from '../youtube/parser.js';
import {
  authenticateGatewayApiKey,
  commitWorkspaceCreditLedger,
  DEFAULT_WORKSPACE_ID,
  ensureWorkspace,
  findMatchingVaultByok,
  getDecryptedByokSecret,
  getTodaySpendMicros,
  recordToolCallLog,
  refundWorkspaceReservation,
  reserveWorkspaceExecution,
  type ReservedExecutionHandle,
} from './billing.js';
import { getCatalogTool } from './catalog.js';

export interface ExecuteGatewayToolRequest {
  toolId: string;
  input: unknown;
  transport: GatewayTransport;
  authToken?: string | null;
  workspaceId?: string;
  enforceBilling?: boolean;
  handlerOverride?: (
    toolId: string,
    parsedInput: Record<string, unknown>,
  ) => Promise<{ data: unknown; isMiss?: boolean; cacheHit?: boolean }>;
}

async function runDefaultToolHandler(
  toolId: string,
  args: Record<string, unknown>,
  vaultByok: { provider: ByokVaultProvider; secret: string } | null,
  workspaceId: string,
): Promise<{ data: unknown; isMiss?: boolean; cacheHit?: boolean }> {
  await ensureDbReady();
  const youtubeApiKeyOverride =
    (await getDecryptedByokSecret(workspaceId, 'youtube')) ?? undefined;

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
      const aiOverride =
        vaultByok && vaultByok.provider !== 'youtube'
          ? {
              providerOverride: vaultByok.provider as AiProviderId,
              apiKeyOverride: vaultByok.secret,
            }
          : {};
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
        ...aiOverride,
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

function remainingCounts(workspace: GatewayWorkspaceRecord): {
  freeAuditsRemaining: number;
  freeTrialsRemaining: number;
} {
  return {
    freeAuditsRemaining: Math.max(
      0,
      workspace.freeAuditsLimit - workspace.freeAuditsUsed,
    ),
    freeTrialsRemaining: Math.max(
      0,
      workspace.freeTrialsLimit - workspace.freeTrialsUsed,
    ),
  };
}

export async function executeGatewayTool(
  req: ExecuteGatewayToolRequest,
): Promise<GatewayExecutionResult> {
  const startMs = Date.now();
  const tool = getCatalogTool(req.toolId);
  if (!tool) {
    return {
      ok: false,
      status: 404,
      code: 'TOOL_NOT_FOUND',
      error: `Unknown tool "${req.toolId}". Query /api/v1/catalog or catalog_search for valid tool IDs.`,
    };
  }

  const parsed = tool.inputSchema.safeParse(req.input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      error: parsed.error.issues[0]?.message || 'Invalid tool input.',
    };
  }

  const cloudMode = isCloudMode();
  const rawToken = req.authToken?.trim() || '';
  const explicitWorkspaceId = req.workspaceId?.trim() || '';

  let workspace: GatewayWorkspaceRecord;
  let apiKeyId: string | null = null;

  if (rawToken) {
    const auth = await authenticateGatewayApiKey(rawToken);
    if (!auth) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_API_KEY',
        error: 'Invalid or revoked Content Lab API token.',
      };
    }
    workspace = auth.workspace;
    apiKeyId = auth.apiKey.id;
  } else if (explicitWorkspaceId) {
    workspace = await ensureWorkspace(explicitWorkspaceId);
  } else if (cloudMode) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error:
        'Authorization Bearer token is required in Cloud Gateway mode. Create one in /console.',
    };
  } else {
    workspace = await ensureWorkspace(DEFAULT_WORKSPACE_ID);
  }

  const billingActive =
    cloudMode || Boolean(req.enforceBilling) || Boolean(rawToken);

  const vaultByok =
    tool.byokFree && tool.byokProviders.length > 0
      ? await findMatchingVaultByok(workspace.id, tool.byokProviders)
      : null;

  let localSettingsByok = false;
  if (!cloudMode && !rawToken && tool.byokFree) {
    const stored = await getStoredSettings();
    localSettingsByok = isAiProviderConfigured(stored);
  }

  const watchlistAction =
    tool.id === 'workspace.manage_watchlist'
      ? String(parsed.data.action ?? '')
      : '';
  const isFreeAction =
    tool.priceUsdMicros === 0 ||
    (tool.id === 'workspace.manage_watchlist' && watchlistAction !== 'refresh');

  let reservation: ReservedExecutionHandle;
  if (!billingActive) {
    const plannedMode: GatewayBillingMode = isFreeAction
      ? 'free'
      : vaultByok || localSettingsByok
        ? 'byok_free'
        : 'local_free';
    reservation = {
      billingMode: plannedMode,
      costMicros: 0,
      workspace,
      toolId: tool.id,
    };
  } else {
    const reserved = await reserveWorkspaceExecution({
      workspaceId: workspace.id,
      toolId: tool.id,
      priceUsdMicros: tool.priceUsdMicros,
      byokFreeEligible: tool.byokFree,
      hasVaultOrLocalByok: Boolean(vaultByok || localSettingsByok),
      allowFreeQuota: true,
      isFreeAction,
    });
    if (!reserved.ok) {
      const latencyMs = Date.now() - startMs;
      await recordToolCallLog({
        workspaceId: workspace.id,
        apiKeyId,
        toolId: tool.id,
        transport: req.transport,
        status: 'denied',
        billingMode: 'denied',
        costMicros: 0,
        latencyMs,
        cacheHit: false,
        errorMessage: reserved.code,
      });
      return {
        ok: false,
        status: reserved.status,
        code: reserved.code,
        error: reserved.error,
      };
    }
    reservation = reserved.reservation;
    workspace = reservation.workspace;
  }

  let todaySpendMicros = await getTodaySpendMicros(workspace.id);

  let result: { data: unknown; isMiss?: boolean; cacheHit?: boolean };
  try {
    result = req.handlerOverride
      ? await req.handlerOverride(tool.id, parsed.data)
      : await runDefaultToolHandler(
          tool.id,
          parsed.data,
          vaultByok,
          workspace.id,
        );
  } catch (err) {
    if (billingActive) {
      workspace = await refundWorkspaceReservation(reservation);
    }
    const latencyMs = Date.now() - startMs;
    const message = err instanceof Error ? err.message : String(err);
    await recordToolCallLog({
      workspaceId: workspace.id,
      apiKeyId,
      toolId: tool.id,
      transport: req.transport,
      status: 'error',
      billingMode: 'miss_free',
      costMicros: 0,
      latencyMs,
      cacheHit: false,
      errorMessage: message.slice(0, 400),
    });
    return {
      ok: false,
      status: 500,
      code: 'EXECUTION_ERROR',
      error: message,
      meta: {
        toolId: tool.id,
        mcpName: tool.mcpName,
        workspaceId: workspace.id,
        billingMode: 'miss_free',
        costMicros: 0,
        costUsdDisplay: '$0.00',
        balanceMicros: workspace.balanceMicros,
        balanceUsdDisplay: formatMicroUsd(workspace.balanceMicros),
        todaySpendMicros,
        dailySpendCapMicros: workspace.dailySpendCapMicros,
        ...remainingCounts(workspace),
        latencyMs,
        cacheHit: false,
      },
    };
  }

  const latencyMs = Date.now() - startMs;
  const cacheHit = Boolean(result.cacheHit);

  if (result.isMiss) {
    if (billingActive) {
      workspace = await refundWorkspaceReservation(reservation);
    }
    await recordToolCallLog({
      workspaceId: workspace.id,
      apiKeyId,
      toolId: tool.id,
      transport: req.transport,
      status: 'miss',
      billingMode: 'miss_free',
      costMicros: 0,
      latencyMs,
      cacheHit,
    });
    return {
      ok: true,
      status: 200,
      data: result.data,
      meta: {
        toolId: tool.id,
        mcpName: tool.mcpName,
        workspaceId: workspace.id,
        billingMode: 'miss_free',
        costMicros: 0,
        costUsdDisplay: '$0.00',
        balanceMicros: workspace.balanceMicros,
        balanceUsdDisplay: formatMicroUsd(workspace.balanceMicros),
        todaySpendMicros,
        dailySpendCapMicros: workspace.dailySpendCapMicros,
        ...remainingCounts(workspace),
        latencyMs,
        cacheHit,
      },
    };
  }

  if (
    billingActive &&
    reservation.billingMode === 'credit_charged' &&
    reservation.costMicros > 0
  ) {
    await commitWorkspaceCreditLedger(
      reservation,
      `Gateway call: ${tool.id}`,
    );
    todaySpendMicros += reservation.costMicros;
  }

  await recordToolCallLog({
    workspaceId: workspace.id,
    apiKeyId,
    toolId: tool.id,
    transport: req.transport,
    status: 'ok',
    billingMode: reservation.billingMode,
    costMicros: reservation.costMicros,
    latencyMs,
    cacheHit,
  });

  return {
    ok: true,
    status: 200,
    data: result.data,
    meta: {
      toolId: tool.id,
      mcpName: tool.mcpName,
      workspaceId: workspace.id,
      billingMode: reservation.billingMode,
      costMicros: reservation.costMicros,
      costUsdDisplay: formatMicroUsd(reservation.costMicros),
      balanceMicros: workspace.balanceMicros,
      balanceUsdDisplay: formatMicroUsd(workspace.balanceMicros),
      todaySpendMicros,
      dailySpendCapMicros: workspace.dailySpendCapMicros,
      ...remainingCounts(workspace),
      latencyMs,
      cacheHit,
    },
  };
}
