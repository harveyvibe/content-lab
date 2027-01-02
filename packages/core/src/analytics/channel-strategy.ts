import type {
  ChannelStrategyReport,
  DurationBucketInsight,
  EnrichedVideo,
  TopicClusterInsight,
} from '../types.js';
import { formatCompactNumber } from '../format.js';
import { computeMedian, hasReliablePublishDate, roundTo } from './outlier.js';

const STRATEGY_STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'from',
  'is',
  'are',
  'was',
  'were',
  'be',
  'this',
  'that',
  'these',
  'those',
  'it',
  'its',
  'you',
  'your',
  'my',
  'me',
  'we',
  'our',
  'they',
  'their',
  'how',
  'why',
  'what',
  'when',
  'where',
  'who',
  'which',
  'can',
  'will',
  'just',
  'not',
  'all',
  'new',
  'best',
  'top',
  'most',
  'more',
  'very',
  'really',
  'actually',
  'every',
  'about',
  'into',
  'out',
  'up',
  'so',
  'no',
  'if',
  'than',
  'then',
  'after',
  'before',
  'made',
  'make',
  'using',
  'used',
  'tried',
  'built',
  'tested',
  'video',
  'videos',
  'part',
  'episode',
  'things',
  'ways',
  'tips',
  'mistakes',
  'reasons',
  'của',
  'và',
  'là',
  'cho',
  'với',
  'trong',
  'một',
  'những',
  'các',
  'cách',
  'tại',
  'sao',
  'không',
  'được',
  'nhất',
  'mình',
  'tôi',
  'này',
  'khi',
  'về',
]);

function sortEnrichedNewestFirst(videos: EnrichedVideo[]): EnrichedVideo[] {
  return [...videos].sort((a, b) => {
    const ta = a.video.publishedAt ? Date.parse(a.video.publishedAt) : Number.NaN;
    const tb = b.video.publishedAt ? Date.parse(b.video.publishedAt) : Number.NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return tb - ta;
    if (!Number.isNaN(tb)) return 1;
    if (!Number.isNaN(ta)) return -1;
    return 0;
  });
}

function tokenizeTopicWords(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => {
      if (w.length < 2) return false;
      if (STRATEGY_STOPWORDS.has(w)) return false;
      if (/^\d+$/.test(w)) return false;
      return true;
    });
}

const DURATION_BUCKET_DEFS: Array<{
  bucket: DurationBucketInsight['bucket'];
  label: string;
  match: (sec: number) => boolean;
}> = [
  { bucket: 'under_6m', label: 'Under 6 min', match: (s) => s > 0 && s < 360 },
  {
    bucket: '6_to_12m',
    label: '6–12 min',
    match: (s) => s >= 360 && s < 720,
  },
  {
    bucket: '12_to_20m',
    label: '12–20 min',
    match: (s) => s >= 720 && s < 1200,
  },
  { bucket: 'over_20m', label: '20+ min', match: (s) => s >= 1200 },
];

export function buildChannelStrategyReport(
  videos: EnrichedVideo[],
  now: Date = new Date(),
): ChannelStrategyReport {
  const ordered = sortEnrichedNewestFirst(videos);
  const longVideos = ordered.filter((v) => !v.video.isShort);
  const shortVideos = ordered.filter((v) => v.video.isShort);

  // 1. Momentum Trend (newest ~33% vs older ~67% of mature >=7d uploads to avoid recency bias)
  const rawMomentumPool =
    longVideos.length >= 6
      ? longVideos
      : longVideos.length === 0 && shortVideos.length >= 6
        ? shortVideos
        : [];
  const sevenDaysMs = 7 * 86_400_000;
  const momentumPool = rawMomentumPool.filter((v) => {
    if (!hasReliablePublishDate(v.video, now) || !v.video.publishedAt) {
      return false;
    }
    const ts = Date.parse(v.video.publishedAt);
    return Number.isFinite(ts) && now.getTime() - ts >= sevenDaysMs;
  });

  let momentumStatus: ChannelStrategyReport['momentumStatus'] =
    'insufficient_data';
  let momentumDeltaPct: number | null = null;
  let recentMedianViews: number | null = null;
  let olderMedianViews: number | null = null;

  if (momentumPool.length >= 6) {
    const recentCount = Math.max(
      2,
      Math.min(momentumPool.length - 3, Math.round(momentumPool.length / 3)),
    );
    const recentSlice = momentumPool.slice(0, recentCount);
    const olderSlice = momentumPool.slice(recentCount);

    recentMedianViews = Math.round(
      computeMedian(recentSlice.map((v) => v.video.viewCount)),
    );
    olderMedianViews = Math.round(
      computeMedian(olderSlice.map((v) => v.video.viewCount)),
    );

    if (olderMedianViews > 0) {
      momentumDeltaPct = roundTo(
        ((recentMedianViews - olderMedianViews) / olderMedianViews) * 100,
        1,
      );
      if (momentumDeltaPct >= 20) {
        momentumStatus = 'accelerating';
      } else if (momentumDeltaPct <= -20) {
        momentumStatus = 'declining';
      } else {
        momentumStatus = 'stable';
      }
    }
  }

  // 2. Uploads Per Week from dated uploads
  const cadencePool = longVideos.length >= 3 ? longVideos : ordered;
  const datedTimestamps = cadencePool
    .map((v) =>
      v.video.publishedAt ? Date.parse(v.video.publishedAt) : Number.NaN,
    )
    .filter((ts) => !Number.isNaN(ts))
    .sort((a, b) => b - a);

  let uploadsPerWeek: number | null = null;
  if (datedTimestamps.length >= 2) {
    const newest = datedTimestamps[0]!;
    const oldest = datedTimestamps[datedTimestamps.length - 1]!;
    const spanWeeks = Math.max(
      1,
      (Math.max(newest, now.getTime()) - oldest) / (7 * 86_400_000),
    );
    uploadsPerWeek = roundTo(datedTimestamps.length / spanWeeks, 1);
  }

  // 3. Duration Sweet Spot across 4 long-form buckets
  const durationBreakdown: DurationBucketInsight[] = DURATION_BUCKET_DEFS.map(
    (def) => {
      const matched = longVideos.filter((v) =>
        def.match(v.video.durationSeconds),
      );
      const medianViews =
        matched.length > 0
          ? Math.round(computeMedian(matched.map((m) => m.video.viewCount)))
          : 0;
      const avgOutlierScore =
        matched.length > 0
          ? roundTo(
              matched.reduce((sum, m) => sum + m.outlier.outlierScore, 0) /
                matched.length,
              2,
            )
          : 0;
      return {
        bucket: def.bucket,
        label: def.label,
        videoCount: matched.length,
        medianViews,
        avgOutlierScore,
      };
    },
  );

  const nonEmptyBuckets = durationBreakdown.filter((b) => b.videoCount > 0);
  const reliableBuckets = nonEmptyBuckets.filter((b) => b.videoCount >= 2);
  const sweetSpotCandidates =
    reliableBuckets.length > 0 ? reliableBuckets : nonEmptyBuckets;
  const durationSweetSpot =
    sweetSpotCandidates.length > 0
      ? [...sweetSpotCandidates].sort(
          (a, b) =>
            b.avgOutlierScore - a.avgOutlierScore ||
            b.medianViews - a.medianViews,
        )[0]!
      : null;

  // 4. Topic Clusters (1-2 word meaningful topics, min 2 videos)
  const topicPool = longVideos.length >= 4 ? longVideos : ordered;
  const topicMap = new Map<string, Map<string, EnrichedVideo>>();

  for (const item of topicPool) {
    const words = tokenizeTopicWords(item.video.title);
    const seenInTitle = new Set<string>();

    for (const w of words) {
      if (w.length >= 3) {
        seenInTitle.add(w);
      }
    }
    for (let i = 0; i < words.length - 1; i += 1) {
      const bigram = `${words[i]} ${words[i + 1]}`;
      seenInTitle.add(bigram);
    }

    for (const topic of seenInTitle) {
      let bucket = topicMap.get(topic);
      if (!bucket) {
        bucket = new Map<string, EnrichedVideo>();
        topicMap.set(topic, bucket);
      }
      bucket.set(item.video.id, item);
    }
  }

  // Deduplicate exact-same video sets (prefer descriptive 2-word bigram over 1-word unigram)
  const rawClusters: Array<{
    topic: string;
    items: EnrichedVideo[];
    signature: string;
  }> = [];

  for (const [topic, map] of topicMap.entries()) {
    if (map.size < 2) continue;
    const items = [...map.values()];
    const signature = items
      .map((i) => i.video.id)
      .sort()
      .join(',');
    rawClusters.push({ topic, items, signature });
  }

  const bySignature = new Map<
    string,
    { topic: string; items: EnrichedVideo[] }
  >();
  for (const c of rawClusters) {
    const existing = bySignature.get(c.signature);
    if (!existing) {
      bySignature.set(c.signature, { topic: c.topic, items: c.items });
    } else {
      const existingWords = existing.topic.split(' ').length;
      const candidateWords = c.topic.split(' ').length;
      if (
        candidateWords > existingWords ||
        (candidateWords === existingWords &&
          c.topic.length > existing.topic.length)
      ) {
        bySignature.set(c.signature, { topic: c.topic, items: c.items });
      }
    }
  }

  const allClusters: TopicClusterInsight[] = [...bySignature.values()].map(
    ({ topic, items }) => {
      const medianViews = Math.round(
        computeMedian(items.map((i) => i.video.viewCount)),
      );
      const avgOutlierScore = roundTo(
        items.reduce((sum, i) => sum + i.outlier.outlierScore, 0) /
          items.length,
        2,
      );
      const verdict: TopicClusterInsight['verdict'] =
        avgOutlierScore >= 1.35
          ? 'double_down'
          : avgOutlierScore <= 0.78
            ? 'stop_doing'
            : 'neutral';
      const sortedSamples = [...items].sort((a, b) =>
        verdict === 'stop_doing'
          ? a.outlier.outlierScore - b.outlier.outlierScore
          : b.outlier.outlierScore - a.outlier.outlierScore,
      );
      return {
        topic,
        videoCount: items.length,
        medianViews,
        avgOutlierScore,
        verdict,
        sampleTitles: sortedSamples.slice(0, 3).map((i) => i.video.title),
      };
    },
  );

  const doubleDownTopics = allClusters
    .filter((c) => c.verdict === 'double_down')
    .sort(
      (a, b) =>
        b.avgOutlierScore - a.avgOutlierScore || b.medianViews - a.medianViews,
    )
    .slice(0, 5);

  const stopDoingTopics = allClusters
    .filter((c) => c.verdict === 'stop_doing')
    .sort(
      (a, b) =>
        a.avgOutlierScore - b.avgOutlierScore || a.medianViews - b.medianViews,
    )
    .slice(0, 5);

  // 5. Format Comparison (Long-form vs Shorts)
  const longCount = longVideos.length;
  const shortCount = shortVideos.length;
  const longMedianViews =
    longCount > 0
      ? Math.round(computeMedian(longVideos.map((v) => v.video.viewCount)))
      : 0;
  const shortMedianViews =
    shortCount > 0
      ? Math.round(computeMedian(shortVideos.map((v) => v.video.viewCount)))
      : 0;

  let recommendedFocus = 'Insufficient uploads to compare Long-form vs Shorts.';
  if (longCount > 0 && shortCount === 0) {
    recommendedFocus = `Long-form primary (${formatCompactNumber(longMedianViews)} median views across ${longCount} videos) — test Shorts selectively as top-of-funnel trailers linked to winning long-form uploads.`;
  } else if (shortCount > 0 && longCount === 0) {
    recommendedFocus = `Shorts-led catalog (${formatCompactNumber(shortMedianViews)} median views across ${shortCount} Shorts) — pilot 6–12m long-form deep dives on top Shorts topics to unlock higher RPM.`;
  } else if (longCount > 0 && shortCount > 0) {
    if (longMedianViews >= shortMedianViews * 0.6) {
      recommendedFocus = `Prioritize Long-form (${formatCompactNumber(longMedianViews)} median vs ${formatCompactNumber(shortMedianViews)} Shorts) for stronger watch time, session depth, and ad RPM.`;
    } else {
      recommendedFocus = `Shorts outperform in raw reach (${formatCompactNumber(shortMedianViews)} vs ${formatCompactNumber(longMedianViews)} Long-form) — use Shorts to funnel viewers into your highest-performing Long-form series.`;
    }
  }

  // 6. Executive Bullets (3–5 concrete data-backed insights)
  const executiveBullets: string[] = [];

  if (
    momentumStatus !== 'insufficient_data' &&
    momentumDeltaPct !== null &&
    recentMedianViews !== null &&
    olderMedianViews !== null
  ) {
    const sign = momentumDeltaPct > 0 ? '+' : '';
    executiveBullets.push(
      `Momentum is ${momentumStatus.toUpperCase()} (${sign}${momentumDeltaPct}%): recent mature uploads (≥7d old) average ${formatCompactNumber(recentMedianViews)} median views vs ${formatCompactNumber(olderMedianViews)} across older uploads.`,
    );
  } else {
    executiveBullets.push(
      `Need at least 6 mature (≥7d old) uploads for a reliable momentum split (currently tracking ${momentumPool.length} mature of ${longCount} long-form and ${shortCount} Shorts).`,
    );
  }

  if (durationSweetSpot) {
    executiveBullets.push(
      `Duration sweet spot is ${durationSweetSpot.label} (${durationSweetSpot.avgOutlierScore}x avg outlier, ${formatCompactNumber(durationSweetSpot.medianViews)} median views across ${durationSweetSpot.videoCount} video${durationSweetSpot.videoCount > 1 ? 's' : ''}).`,
    );
  }

  if (doubleDownTopics.length > 0) {
    const top = doubleDownTopics[0]!;
    executiveBullets.push(
      `Double down on "${top.topic}" (${top.avgOutlierScore}x avg outlier, ${formatCompactNumber(top.medianViews)} median views across ${top.videoCount} uploads).`,
    );
  }

  if (stopDoingTopics.length > 0) {
    const weak = stopDoingTopics[0]!;
    executiveBullets.push(
      `Cut or repackage "${weak.topic}" (${weak.avgOutlierScore}x avg outlier, ${formatCompactNumber(weak.medianViews)} median views across ${weak.videoCount} uploads).`,
    );
  }

  if (uploadsPerWeek !== null) {
    const cadenceLabel =
      longCount >= 3 ? 'Long-form publishing cadence' : 'Publishing cadence';
    executiveBullets.push(
      `${cadenceLabel} averages ${uploadsPerWeek} uploads/week (${longCount} long-form, ${shortCount} Shorts) — ${recommendedFocus}`,
    );
  } else {
    executiveBullets.push(recommendedFocus);
  }

  return {
    momentumStatus,
    momentumDeltaPct,
    recentMedianViews,
    olderMedianViews,
    uploadsPerWeek,
    durationSweetSpot,
    durationBreakdown,
    doubleDownTopics,
    stopDoingTopics,
    formatComparison: {
      longCount,
      shortCount,
      longMedianViews,
      shortMedianViews,
      recommendedFocus,
    },
    executiveBullets: executiveBullets.slice(0, 5),
  };
}
