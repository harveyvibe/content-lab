import type {
  EnrichedVideo,
  KeywordCompetitionResult,
  KeywordSuggestion,
  PersonalizedKeywordScore,
  YouTubeTrendsResult,
} from '../types.js';
import { computeMedian, roundTo } from '../analytics/outlier.js';

const EN_MODIFIERS = ['how to', 'why', 'best', 'vs', 'tutorial', 'for beginners'];
const VI_MODIFIERS = ['cách', 'tại sao', 'review', 'hướng dẫn', 'cho người mới'];

export async function fetchYouTubeSuggestions(
  query: string,
  options: { hl?: string; gl?: string } = {},
): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const params = new URLSearchParams({
    client: 'firefox',
    ds: 'yt',
    hl: options.hl || 'en',
    gl: options.gl || 'US',
    q: trimmed,
  });

  const url = `https://suggestqueries.google.com/complete/search?${params.toString()}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(6000),
    headers: {
      'User-Agent': 'Mozilla/5.0 ContentLab/0.1',
    },
  });

  if (!res.ok) {
    throw new Error(`YouTube Suggest request failed (${res.status}).`);
  }

  const payload = (await res.json()) as [string, unknown[]];
  const rawList = Array.isArray(payload[1]) ? payload[1] : [];
  return rawList
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

export async function expandKeywordSuggestions(
  seed: string,
  options: {
    hl?: string;
    gl?: string;
    expandQuestions?: boolean;
    includeAlphabet?: boolean;
  } = {},
): Promise<KeywordSuggestion[]> {
  const hl = options.hl || 'en';
  const gl = options.gl || 'US';
  const results = new Map<string, KeywordSuggestion>();

  const direct = await fetchYouTubeSuggestions(seed, { hl, gl });
  direct.forEach((kw, idx) => {
    const norm = kw.toLowerCase();
    if (!results.has(norm)) {
      results.set(norm, {
        keyword: kw,
        category: kw.split(/\s+/).length >= 4 ? 'long_tail' : 'direct',
        rank: idx + 1,
      });
    }
  });

  if (options.expandQuestions !== false) {
    const modifiers = hl.toLowerCase().startsWith('vi')
      ? VI_MODIFIERS
      : EN_MODIFIERS;

    const batches = await Promise.allSettled(
      modifiers.map(async (mod) => {
        const list = await fetchYouTubeSuggestions(`${mod} ${seed}`, { hl, gl });
        return { mod, list };
      }),
    );

    for (const outcome of batches) {
      if (outcome.status !== 'fulfilled') continue;
      outcome.value.list.slice(0, 5).forEach((kw, idx) => {
        const norm = kw.toLowerCase();
        if (!results.has(norm)) {
          results.set(norm, {
            keyword: kw,
            category: 'question',
            modifier: outcome.value.mod,
            rank: idx + 1,
          });
        }
      });
    }
  }

  if (options.includeAlphabet) {
    const letters = ['a', 'b', 'c', 'f', 'h', 'p', 't', 'w'];
    const batches = await Promise.allSettled(
      letters.map(async (letter) => {
        const list = await fetchYouTubeSuggestions(`${seed} ${letter}`, {
          hl,
          gl,
        });
        return { letter, list };
      }),
    );

    for (const outcome of batches) {
      if (outcome.status !== 'fulfilled') continue;
      outcome.value.list.slice(0, 3).forEach((kw, idx) => {
        const norm = kw.toLowerCase();
        if (!results.has(norm)) {
          results.set(norm, {
            keyword: kw,
            category: 'long_tail',
            modifier: outcome.value.letter,
            rank: idx + 1,
          });
        }
      });
    }
  }

  return Array.from(results.values());
}

export interface KeywordChannelContext {
  channelTitle?: string | null;
  subscriberCount: number | null;
  medianViewsLong: number | null;
}

export function computePersonalizedKeywordScore(
  topVideos: EnrichedVideo[],
  channelContext: KeywordChannelContext,
): PersonalizedKeywordScore {
  const top10 = topVideos.slice(0, 10);
  const sub = channelContext.subscriberCount;
  const medianViewsLong = channelContext.medianViewsLong;

  if (top10.length === 0) {
    return {
      channelTitle: channelContext.channelTitle ?? null,
      subscriberCount: sub,
      medianViewsLong,
      rankabilityScore: 55,
      verdict: 'achievable',
      targetViewBenchmark: Math.max(1000, medianViewsLong ?? 1000),
      smallerChannelsInTop10: 0,
      rationale: 'Not enough top-10 videos available to benchmark against your channel yet.',
    };
  }

  const topViews = top10.map((v) => v.video.viewCount).sort((a, b) => a - b);
  const targetViewBenchmark = Math.round(
    topViews[Math.floor(topViews.length * 0.25)] ?? computeMedian(topViews),
  );
  const medianSerpViews = computeMedian(topViews);

  const serpSubs = top10
    .map((v) => v.channel?.subscriberCount)
    .filter((s): s is number => typeof s === 'number' && s > 0)
    .sort((a, b) => a - b);
  const medianSerpSubs = serpSubs.length > 0 ? computeMedian(serpSubs) : 100_000;

  const smallerChannelsInTop10 =
    typeof sub === 'number' && sub > 0
      ? top10.filter(
          (v) =>
            typeof v.channel?.subscriberCount === 'number' &&
            v.channel.subscriberCount <= sub * 1.25,
        ).length
      : top10.filter(
          (v) =>
            typeof v.channel?.subscriberCount === 'number' &&
            v.channel.subscriberCount < 100_000,
        ).length;

  let score = 50;
  if (typeof sub === 'number' && sub > 0) {
    const subLogRatio = Math.log10(Math.max(100, sub)) - Math.log10(Math.max(100, medianSerpSubs));
    score += Math.max(-28, Math.min(28, subLogRatio * 18));
  }
  if (typeof medianViewsLong === 'number' && medianViewsLong > 0) {
    const viewRatio = medianViewsLong / Math.max(500, targetViewBenchmark);
    if (viewRatio >= 1.5) score += 18;
    else if (viewRatio >= 0.8) score += 10;
    else if (viewRatio >= 0.4) score += 0;
    else score -= 16;
  }
  score += Math.min(18, smallerChannelsInTop10 * 4);

  const rankabilityScore = Math.round(Math.max(5, Math.min(98, score)));
  const verdict: PersonalizedKeywordScore['verdict'] =
    rankabilityScore >= 72
      ? 'strong_fit'
      : rankabilityScore >= 52
        ? 'achievable'
        : rankabilityScore >= 32
          ? 'stretch'
          : 'outmatched';

  const ratioHint =
    typeof medianViewsLong === 'number' && medianViewsLong > 0
      ? `your median (${medianViewsLong.toLocaleString('en-US')}) vs ~${targetViewBenchmark.toLocaleString('en-US')} entry-level top-10 views`
      : `~${Math.round(medianSerpViews).toLocaleString('en-US')} median top-10 views`;

  const rationale = `${smallerChannelsInTop10}/${top10.length} top-10 results come from channels near or below your size (${ratioHint}).`;

  return {
    channelTitle: channelContext.channelTitle ?? null,
    subscriberCount: sub,
    medianViewsLong,
    rankabilityScore,
    verdict,
    targetViewBenchmark,
    smallerChannelsInTop10,
    rationale,
  };
}

export function computeKeywordCompetitionMetrics(
  keyword: string,
  topVideos: EnrichedVideo[],
  options: {
    suggestionsCount?: number;
    trends?: YouTubeTrendsResult | null;
    channelContext?: KeywordChannelContext | null;
  } = {},
): KeywordCompetitionResult {
  const top10 = topVideos.slice(0, 10);
  if (top10.length === 0) {
    return {
      keyword,
      demandProxy: 0,
      competitionScore: 50,
      opportunityScore: 50,
      verdict: 'balanced',
      smallChannelBreakthroughs: 0,
      medianTopViews: 0,
      freshnessGapPct: 0,
      avgTopAgeDays: null,
      serpFormats: { longCount: 0, shortCount: 0 },
      personalizedScore:
        options.channelContext &&
        (options.channelContext.subscriberCount !== null ||
          options.channelContext.medianViewsLong !== null)
          ? computePersonalizedKeywordScore([], options.channelContext)
          : null,
      trends: options.trends ?? null,
      topVideos: [],
    };
  }

  const medianTopViews = Math.round(
    computeMedian(top10.map((item) => item.video.viewCount)),
  );
  const medianTopVph = computeMedian(
    top10.map((item) => item.outlier.viewsPerHour),
  );

  // Freshness gap & SERP format split
  const datedDays = top10
    .filter((v) => v.outlier.hasReliableDate !== false)
    .map((v) => v.outlier.ageHours / 24);
  const staleCount = datedDays.filter((d) => d > 365).length;
  const freshnessGapPct =
    datedDays.length > 0 ? Math.round((staleCount / datedDays.length) * 100) : 0;
  const avgTopAgeDays =
    datedDays.length > 0 ? Math.round(computeMedian(datedDays)) : null;

  const shortCount = top10.filter((v) => v.video.isShort).length;
  const longCount = top10.length - shortCount;

  // Demand proxy (0-100): median top-10 views, VPH, autocomplete breadth, optional Trends
  const viewsLogScore = Math.min(
    70,
    Math.max(0, (Math.log10(Math.max(100, medianTopViews)) - 2) * 17.5),
  );
  const vphBonus = Math.min(20, Math.log10(Math.max(1, medianTopVph)) * 6.5);
  const breadthBonus =
    typeof options.suggestionsCount === 'number' && options.suggestionsCount > 0
      ? Math.min(10, (options.suggestionsCount / 40) * 10)
      : 0;
  const baseDemand = Math.min(100, viewsLogScore + vphBonus + breadthBonus);
  const demandProxy =
    options.trends?.available && options.trends.currentInterest !== null
      ? Math.round(
          Math.min(100, baseDemand * 0.8 + options.trends.currentInterest * 0.2),
        )
      : Math.round(baseDemand);

  // Competition score (0-100): channel subscriber authority in top 5 + exact keyword saturation - freshness discount
  const top5 = top10.slice(0, 5);
  const subCounts = top5
    .map((v) => v.channel?.subscriberCount)
    .filter((s): s is number => typeof s === 'number' && s > 0);
  const medianSubs = subCounts.length > 0 ? computeMedian(subCounts) : 100_000;
  const subAuthority = Math.min(
    65,
    Math.max(0, (Math.log10(Math.max(1000, medianSubs)) - 3) * 16.25),
  );

  const kwLower = keyword.toLowerCase();
  const exactMatches = top10.filter((v) =>
    v.video.title.toLowerCase().includes(kwLower),
  ).length;
  const saturationBonus = (exactMatches / top10.length) * 35;

  const freshnessDiscount =
    freshnessGapPct >= 50
      ? Math.min(10, Math.round(((freshnessGapPct - 40) / 60) * 10))
      : 0;

  const competitionScore = Math.round(
    Math.min(100, Math.max(5, subAuthority + saturationBonus - freshnessDiscount)),
  );

  // Small-channel breakthroughs: smaller channels (<100k subs) OR strong >=2.5x outliers ranking in top 10
  const smallChannelBreakthroughs = top10.filter((v) => {
    const subs = v.channel?.subscriberCount;
    const isSmall = typeof subs === 'number' && subs < 100_000;
    return v.outlier.outlierScore >= 2.5 || (isSmall && v.outlier.outlierScore >= 1.5);
  }).length;

  const recentWinners = top10.filter(
    (v) => v.outlier.ageHours <= 24 * 90 && v.outlier.outlierScore >= 1.5,
  ).length;

  let trendBonus = 0;
  if (options.trends?.available) {
    if (options.trends.trendDirection === 'breakout') trendBonus = 8;
    else if (options.trends.trendDirection === 'rising') trendBonus = 5;
    else if (options.trends.trendDirection === 'declining') trendBonus = -6;
  }

  const rawOpportunity =
    demandProxy * 0.55 +
    (100 - competitionScore) * 0.35 +
    Math.min(25, smallChannelBreakthroughs * 6 + recentWinners * 4) +
    trendBonus;

  const opportunityScore = Math.round(Math.min(100, Math.max(5, rawOpportunity)));
  const verdict =
    opportunityScore >= 65
      ? 'high_opportunity'
      : opportunityScore >= 42
        ? 'balanced'
        : 'saturated';

  const personalizedScore =
    options.channelContext &&
    (options.channelContext.subscriberCount !== null ||
      options.channelContext.medianViewsLong !== null)
      ? computePersonalizedKeywordScore(top10, options.channelContext)
      : null;

  return {
    keyword,
    demandProxy: roundTo(demandProxy, 0),
    competitionScore,
    opportunityScore,
    verdict,
    smallChannelBreakthroughs,
    medianTopViews,
    freshnessGapPct,
    avgTopAgeDays,
    serpFormats: { longCount, shortCount },
    personalizedScore,
    trends: options.trends ?? null,
    topVideos: top10,
  };
}
