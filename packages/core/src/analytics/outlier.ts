import type {
  ConfidenceLevel,
  OutlierMetrics,
  OutlierTier,
  TitlePatternInsight,
  TitlePatterns,
  VideoFormat,
  VideoRecord,
} from '../types.js';
import { parseRelativeDateToIso } from '../youtube/parser.js';

const MIN_BASELINE_FLOOR = 100;

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/**
 * Computes a trimmed median baseline (removes top 10% and bottom 10% when n >= 10)
 * so one historical mega-viral hit does not skew the channel baseline.
 */
export function computeTrimmedMedian(values: number[]): number {
  const valid = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (valid.length === 0) return MIN_BASELINE_FLOOR;
  const sorted = [...valid].sort((a, b) => a - b);
  if (sorted.length >= 10) {
    const trimCount = Math.floor(sorted.length * 0.1);
    const trimmed = sorted.slice(trimCount, sorted.length - trimCount);
    if (trimmed.length > 0) {
      return Math.max(MIN_BASELINE_FLOOR, computeMedian(trimmed));
    }
  }
  return Math.max(MIN_BASELINE_FLOOR, computeMedian(sorted));
}

export function getVideoAgeHours(
  video: Pick<VideoRecord, 'publishedAt' | 'publishedText'>,
  now: Date = new Date(),
): number {
  const iso =
    video.publishedAt || parseRelativeDateToIso(video.publishedText, now);
  if (!iso) {
    return 24 * 30;
  }
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) {
    return 24 * 30;
  }
  return Math.max(1, (now.getTime() - ts) / 3_600_000);
}

export function classifyOutlierTier(score: number): OutlierTier {
  if (score >= 10) return 'mega';
  if (score >= 3) return 'strong';
  if (score >= 1.5) return 'above_avg';
  if (score >= 0.7) return 'normal';
  return 'underperforming';
}

export function computeChannelFormatBaseline(
  videos: VideoRecord[],
  format: VideoFormat,
  now: Date = new Date(),
): { medianViews: number; medianVph: number; sampleSize: number } {
  const sameFormat = videos.filter((v) =>
    format === 'short' ? v.isShort : !v.isShort,
  );
  const pool = (sameFormat.length >= 3 ? sameFormat : videos).slice(0, 30);
  const views = pool.map((v) => v.viewCount);
  const vphs = pool.map((v) => v.viewCount / getVideoAgeHours(v, now));

  return {
    medianViews: Math.round(computeTrimmedMedian(views)),
    medianVph: roundTo(Math.max(1, computeMedian(vphs)), 1),
    sampleSize: pool.length,
  };
}

/**
 * Scores a single video against peer videos from the same channel.
 * Separates Long-form vs Shorts and uses a leave-one-out trimmed median
 * when the peer pool has at least 5 videos.
 */
export function computeVideoOutlierMetrics(
  target: VideoRecord,
  channelVideos: VideoRecord[],
  now: Date = new Date(),
): OutlierMetrics {
  const formatCompared: VideoFormat = target.isShort ? 'short' : 'long';
  const sameFormatPool = channelVideos.filter((v) =>
    formatCompared === 'short' ? v.isShort : !v.isShort,
  );

  // Fall back to all channel videos only if peer pool of same format is too tiny
  const rawPool =
    sameFormatPool.length >= 3
      ? sameFormatPool
      : channelVideos.length > 0
        ? channelVideos
        : [target];

  // Sort most recent first (preserving API order when dates are missing)
  const orderedPool = sortVideosNewestFirst(rawPool).slice(0, 30);

  // Leave-one-out when pool has enough peers so a 50x outlier doesn't pull its own baseline up
  const peerPool =
    orderedPool.length >= 5
      ? orderedPool.filter((v) => v.id !== target.id)
      : orderedPool;

  const effectivePeers = peerPool.length > 0 ? peerPool : [target];
  const peerViews = effectivePeers.map((v) => v.viewCount);
  const peerVphs = effectivePeers.map(
    (v) => v.viewCount / getVideoAgeHours(v, now),
  );

  const baselineMedianViews = Math.round(computeTrimmedMedian(peerViews));
  const baselineMedianVph = roundTo(
    Math.max(1, computeTrimmedMedian(peerVphs)),
    1,
  );

  const ageHours = roundTo(getVideoAgeHours(target, now), 1);
  const viewsPerHour = roundTo(target.viewCount / ageHours, 1);
  const viewsPerDay = Math.round(target.viewCount / Math.max(1 / 24, ageHours / 24));

  const outlierScore = roundTo(
    target.viewCount / Math.max(MIN_BASELINE_FLOOR, baselineMedianViews),
    2,
  );
  const velocityRatio = roundTo(
    viewsPerHour / Math.max(1, baselineMedianVph),
    2,
  );

  // Log-scaled Z-score handles heavy-tailed YouTube view distributions cleanly
  const logPeers = peerViews.map((v) => Math.log1p(Math.max(0, v)));
  const meanLog =
    logPeers.reduce((sum, x) => sum + x, 0) / Math.max(1, logPeers.length);
  const variance =
    logPeers.reduce((sum, x) => sum + (x - meanLog) ** 2, 0) /
    Math.max(1, logPeers.length);
  const stdLog = Math.max(Math.sqrt(variance), 0.15);
  const logZScore = roundTo(
    (Math.log1p(Math.max(0, target.viewCount)) - meanLog) / stdLog,
    2,
  );

  // "1 of 10" rank within channel's 10 most recent uploads of the same format
  const last10 = orderedPool.slice(0, 10);
  let rankInLast10: number | null = null;
  if (last10.some((v) => v.id === target.id)) {
    const byViewsDesc = [...last10].sort((a, b) => b.viewCount - a.viewCount);
    const idx = byViewsDesc.findIndex((v) => v.id === target.id);
    if (idx !== -1) {
      rankInLast10 = idx + 1;
    }
  }

  let engagementRate: number | null = null;
  if (target.viewCount > 0 && (target.likeCount !== null || target.commentCount !== null)) {
    const interactions = (target.likeCount ?? 0) + (target.commentCount ?? 0);
    engagementRate = roundTo((interactions / target.viewCount) * 100, 2);
  }

  let confidence: ConfidenceLevel = 'high';
  if (ageHours < 48 || effectivePeers.length < 5) {
    confidence = 'low';
  } else if (effectivePeers.length < 12) {
    confidence = 'medium';
  }

  return {
    outlierScore,
    baselineMedianViews,
    baselineMedianVph,
    ageHours,
    viewsPerHour,
    viewsPerDay,
    velocityRatio,
    logZScore,
    rankInLast10,
    engagementRate,
    confidence,
    tier: classifyOutlierTier(outlierScore),
    sampleSize: effectivePeers.length,
    formatCompared,
  };
}

export function sortVideosNewestFirst(videos: VideoRecord[]): VideoRecord[] {
  return [...videos].sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : Number.NaN;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : Number.NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) {
      return tb - ta;
    }
    if (!Number.isNaN(tb)) return 1;
    if (!Number.isNaN(ta)) return -1;
    return 0;
  });
}

export function extractTitlePatterns(title: string): TitlePatterns {
  const trimmed = title.trim();
  const letters = trimmed.replace(/[^a-zA-Z\p{L}]/gu, '');
  const upperLetters = trimmed.replace(/[^A-Z]/g, '');

  return {
    hasNumber: /\d+/.test(trimmed),
    hasYear: /\b20[123]\d\b/.test(trimmed),
    hasQuestion: /\?|\b(?:how|why|what|when|which|who|can|should|is|are|tại sao|làm sao|cách)\b/i.test(
      trimmed,
    ),
    hasBrackets: /[\[\]()【】]/.test(trimmed),
    hasNegation:
      /\b(?:stop|don't|do not|never|avoid|wrong|mistake|mistakes|worst|dead|quit|kill|đừng|sai lầm|ngừng)\b/i.test(
        trimmed,
      ),
    hasTimeframe:
      /\b(?:\d+\s*(?:sec|second|min|minute|hour|hr|day|week|month|year|giây|phút|giờ|ngày|tuần|tháng|năm)s?)\b/i.test(
        trimmed,
      ),
    hasFirstPerson:
      /\b(?:i\s+(?:tried|built|tested|spent|made|quit|switched|learned)|my\s+|how\s+i\s+|tôi\s+đã|mình\s+đã)\b/i.test(
        trimmed,
      ),
    wordCount: trimmed ? trimmed.split(/\s+/).length : 0,
    charCount: trimmed.length,
    uppercaseRatio:
      letters.length > 0 ? roundTo(upperLetters.length / letters.length, 2) : 0,
  };
}

const PATTERN_LABELS: Array<{
  key: TitlePatternInsight['key'];
  label: string;
}> = [
  { key: 'hasNumber', label: 'Contains Numbers' },
  { key: 'hasYear', label: 'Includes Year' },
  { key: 'hasQuestion', label: 'Question / How-To' },
  { key: 'hasBrackets', label: 'Brackets / Callout' },
  { key: 'hasNegation', label: 'Warning / Negation' },
  { key: 'hasTimeframe', label: 'Timeframe Hook' },
  { key: 'hasFirstPerson', label: 'First-Person Story' },
];

export function aggregateChannelTitleInsights(
  items: Array<{ titlePatterns: TitlePatterns; outlierScore: number }>,
): TitlePatternInsight[] {
  if (items.length === 0) return [];
  const overallAvg =
    items.reduce((sum, item) => sum + item.outlierScore, 0) / items.length;

  const insights: TitlePatternInsight[] = [];
  for (const { key, label } of PATTERN_LABELS) {
    const matched = items.filter((item) => item.titlePatterns[key]);
    if (matched.length === 0) continue;
    const avg =
      matched.reduce((sum, item) => sum + item.outlierScore, 0) / matched.length;
    insights.push({
      key,
      label,
      count: matched.length,
      avgOutlierScore: roundTo(avg, 2),
      liftVsChannel: overallAvg > 0 ? roundTo(avg / overallAvg, 2) : 1,
    });
  }

  return insights.sort((a, b) => b.avgOutlierScore - a.avgOutlierScore);
}
