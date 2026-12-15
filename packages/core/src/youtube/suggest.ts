import type {
  EnrichedVideo,
  KeywordCompetitionResult,
  KeywordSuggestion,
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

export function computeKeywordCompetitionMetrics(
  keyword: string,
  topVideos: EnrichedVideo[],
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
      topVideos: [],
    };
  }

  const medianTopViews = Math.round(
    computeMedian(top10.map((item) => item.video.viewCount)),
  );
  const medianTopVph = computeMedian(
    top10.map((item) => item.outlier.viewsPerHour),
  );

  // Demand proxy (0-100) via log scaling of median top-10 views & velocity
  const viewsLogScore = Math.min(
    75,
    Math.max(0, (Math.log10(Math.max(100, medianTopViews)) - 2) * 18.75),
  );
  const vphBonus = Math.min(25, Math.log10(Math.max(1, medianTopVph)) * 8);
  const demandProxy = Math.round(Math.min(100, viewsLogScore + vphBonus));

  // Competition score (0-100): channel subscriber authority in top 5 + exact keyword saturation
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

  const competitionScore = Math.round(
    Math.min(100, Math.max(5, subAuthority + saturationBonus)),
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

  const rawOpportunity =
    demandProxy * 0.55 +
    (100 - competitionScore) * 0.35 +
    Math.min(25, smallChannelBreakthroughs * 6 + recentWinners * 4);

  const opportunityScore = Math.round(Math.min(100, Math.max(5, rawOpportunity)));
  const verdict =
    opportunityScore >= 65
      ? 'high_opportunity'
      : opportunityScore >= 42
        ? 'balanced'
        : 'saturated';

  return {
    keyword,
    demandProxy: roundTo(demandProxy, 0),
    competitionScore,
    opportunityScore,
    verdict,
    smallChannelBreakthroughs,
    medianTopViews,
    topVideos: top10,
  };
}
