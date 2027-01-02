import { describe, expect, it } from 'vitest';
import type { VideoRecord } from '../src/types.js';
import {
  aggregateChannelTitleInsights,
  classifyOutlierTier,
  computeTrimmedMedian,
  computeVideoOutlierMetrics,
  extractTitlePatterns,
} from '../src/analytics/outlier.js';
import { scoreVideoPackagingSeo } from '../src/analytics/seo.js';

function makeVideo(
  id: string,
  viewCount: number,
  daysAgo: number,
  options: Partial<VideoRecord> = {},
): VideoRecord {
  const now = new Date('2026-12-16T12:00:00.000Z');
  const publishedAt = new Date(
    now.getTime() - daysAgo * 86_400_000,
  ).toISOString();
  return {
    id,
    channelId: 'UCtest000000000000000001',
    title: options.title || `Video ${id}`,
    description: options.description ?? null,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    publishedAt,
    publishedText: `${daysAgo}d ago`,
    durationSeconds: options.durationSeconds ?? 600,
    isShort: options.isShort ?? false,
    viewCount,
    likeCount: options.likeCount ?? null,
    commentCount: options.commentCount ?? null,
    tags: options.tags ?? [],
    source: 'innertube',
    fetchedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

describe('analytics/outlier', () => {
  it('computes trimmed median unaffected by extreme viral spikes', () => {
    const baselineViews = [
      9_000, 10_000, 10_200, 10_500, 11_000, 11_200, 11_500, 12_000, 12_500,
      2_500_000, // 250x anomaly should be trimmed away!
    ];
    const trimmed = computeTrimmedMedian(baselineViews);
    expect(trimmed).toBeGreaterThanOrEqual(10_500);
    expect(trimmed).toBeLessThanOrEqual(11_500);
  });

  it('scores outliers with leave-one-out baseline, VPH, rankInLast10, and format isolation', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const longVideos: VideoRecord[] = [
      makeVideo('v01', 150_000, 3), // 15x outlier!
      makeVideo('v02', 9_500, 6),
      makeVideo('v03', 10_200, 9),
      makeVideo('v04', 11_000, 12),
      makeVideo('v05', 9_800, 15),
      makeVideo('v06', 10_500, 18),
      makeVideo('v07', 10_000, 21),
      makeVideo('v08', 11_500, 24),
      makeVideo('v09', 9_900, 27),
      makeVideo('v10', 10_100, 30),
      makeVideo('v11', 10_300, 33),
      makeVideo('v12', 9_700, 36),
    ];

    // Add high-view Shorts that MUST NOT distort long-form median!
    const shorts: VideoRecord[] = [
      makeVideo('s01', 2_000_000, 2, { isShort: true, durationSeconds: 35 }),
      makeVideo('s02', 1_800_000, 5, { isShort: true, durationSeconds: 40 }),
      makeVideo('s03', 1_500_000, 8, { isShort: true, durationSeconds: 30 }),
    ];

    const all = [...longVideos, ...shorts];
    const target = longVideos[0]!;
    const metrics = computeVideoOutlierMetrics(target, all, now);

    expect(metrics.formatCompared).toBe('long');
    expect(metrics.baselineMedianViews).toBeGreaterThan(9_000);
    expect(metrics.baselineMedianViews).toBeLessThan(12_000);
    expect(metrics.outlierScore).toBeGreaterThan(13);
    expect(metrics.tier).toBe('mega');
    expect(metrics.rankInLast10).toBe(1);
    expect(metrics.viewsPerHour).toBeCloseTo(150_000 / 72, 0);
    expect(metrics.velocityRatio).toBeGreaterThan(10);
    expect(metrics.logZScore).toBeGreaterThan(2);
    expect(metrics.confidence).toBe('medium'); // 11 long peers (<12) -> medium
  });

  it('classifies outlier tiers accurately', () => {
    expect(classifyOutlierTier(12)).toBe('mega');
    expect(classifyOutlierTier(4.2)).toBe('strong');
    expect(classifyOutlierTier(1.8)).toBe('above_avg');
    expect(classifyOutlierTier(1.0)).toBe('normal');
    expect(classifyOutlierTier(0.4)).toBe('underperforming');
  });

  it('extracts title patterns and aggregates channel insights', () => {
    const p1 = extractTitlePatterns(
      'I Built 5 AI Agents in 48 Hours [2026 Guide]',
    );
    expect(p1.hasNumber).toBe(true);
    expect(p1.hasYear).toBe(true);
    expect(p1.hasBrackets).toBe(true);
    expect(p1.hasTimeframe).toBe(true);
    expect(p1.hasFirstPerson).toBe(true);

    const p2 = extractTitlePatterns('Stop Doing This One Mistake?');
    expect(p2.hasNegation).toBe(true);
    expect(p2.hasQuestion).toBe(true);

    const insights = aggregateChannelTitleInsights([
      { titlePatterns: p1, outlierScore: 8.5 },
      { titlePatterns: p2, outlierScore: 1.5 },
    ]);
    expect(insights.length).toBeGreaterThan(0);
    expect(insights[0]?.avgOutlierScore).toBe(8.5);
  });

  it('scores video SEO packaging cleanly', () => {
    const strong = scoreVideoPackagingSeo({
      title: 'How I Built a Local AI Agent in 10 Minutes (2026)',
      description:
        '0:00 Intro\n1:20 Architecture\n4:00 Demo\n' + 'x'.repeat(280),
      tags: ['ai', 'agents', 'typescript', 'tutorial', 'coding', 'nextjs'],
      viewCount: 100_000,
      likeCount: 4_500,
      commentCount: 300,
    });
    expect(strong.score).toBeGreaterThanOrEqual(85);
    expect(strong.grade).toBe('A');

    const weak = scoreVideoPackagingSeo({
      title: 'Update',
      description: '',
      tags: [],
      viewCount: 100,
      likeCount: null,
      commentCount: null,
    });
    expect(weak.score).toBeLessThan(40);
    expect(weak.grade).toBe('D');
  });

  it('age-normalizes fresh early breakouts (24h/48h) while preserving rawOutlierScore and ignoring <6h or >=7d', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const maturePeers: VideoRecord[] = Array.from({ length: 10 }, (_, i) =>
      makeVideo(`mp${i}`, 50_000, 14 + i * 7),
    );

    const fresh24h = makeVideo('fresh24', 25_000, 1); // 24h, 0.5x raw, 10x+ velocity
    const m24 = computeVideoOutlierMetrics(
      fresh24h,
      [fresh24h, ...maturePeers],
      now,
      { channelSubscriberCount: 10_000 },
    );
    expect(m24.rawOutlierScore).toBe(0.5);
    expect(m24.ageNormalized).toBe(true);
    expect(m24.outlierScore).toBeGreaterThan(1.0);
    expect(m24.outlierScore).toBeLessThanOrEqual(1.25); // 2.5x cap under 48h
    expect(m24.viewsToSubsRatio).toBe(2.5);
    expect(m24.tier).not.toBe('underperforming');

    const fresh3d = makeVideo('fresh3d', 40_000, 3); // 72h, 0.8x raw
    const m3d = computeVideoOutlierMetrics(
      fresh3d,
      [fresh3d, ...maturePeers],
      now,
    );
    expect(m3d.rawOutlierScore).toBe(0.8);
    expect(m3d.ageNormalized).toBe(true);
    expect(m3d.outlierScore).toBeGreaterThan(1.0);

    // <6h must NOT inflate
    const tooNew: VideoRecord = {
      ...makeVideo('tooNew', 10_000, 1),
      publishedAt: new Date(now.getTime() - 2 * 3_600_000).toISOString(),
    };
    const mNew = computeVideoOutlierMetrics(tooNew, [tooNew, ...maturePeers], now);
    expect(mNew.ageNormalized).toBe(false);
    expect(mNew.outlierScore).toBe(mNew.rawOutlierScore);

    // >=7d must NOT inflate
    const old10d = makeVideo('old10d', 25_000, 10);
    const mOld = computeVideoOutlierMetrics(old10d, [old10d, ...maturePeers], now);
    expect(mOld.ageNormalized).toBe(false);
    expect(mOld.outlierScore).toBe(0.5);
  });
});
