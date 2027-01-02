import { describe, expect, it, vi } from 'vitest';
import type { EnrichedVideo, VideoRecord } from '../src/types.js';
import {
  computeKeywordCompetitionMetrics,
  computePersonalizedKeywordScore,
} from '../src/youtube/suggest.js';
import {
  fetchYouTubeTrendsInterest,
  summarizeTrendsTimeline,
} from '../src/youtube/trends.js';
import { extractTitlePatterns } from '../src/analytics/outlier.js';
import { scoreVideoPackagingSeo } from '../src/analytics/seo.js';

function makeTopVideo(
  id: string,
  title: string,
  views: number,
  subs: number,
  daysOld: number,
  isShort = false,
): EnrichedVideo {
  const now = new Date('2026-12-16T12:00:00.000Z');
  const video: VideoRecord = {
    id,
    channelId: `UCch${id}`,
    title,
    description: null,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    publishedAt: new Date(now.getTime() - daysOld * 86_400_000).toISOString(),
    publishedText: `${daysOld}d ago`,
    durationSeconds: isShort ? 40 : 600,
    isShort,
    viewCount: views,
    likeCount: Math.round(views * 0.04),
    commentCount: Math.round(views * 0.005),
    tags: [],
    source: 'innertube',
    fetchedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  return {
    video,
    channel: {
      id: `UCch${id}`,
      handle: `@${id}`,
      title: `Channel ${id}`,
      description: null,
      avatarUrl: null,
      bannerUrl: null,
      subscriberCount: subs,
      totalViews: views * 10,
      videoCount: 50,
      country: 'US',
      medianViewsLong: views,
      medianViewsShort: null,
      medianVphLong: 100,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    outlier: {
      outlierScore: 2.0,
      baselineMedianViews: Math.round(views / 2),
      baselineMedianVph: 50,
      ageHours: daysOld * 24,
      viewsPerHour: Math.round(views / Math.max(1, daysOld * 24)),
      viewsPerDay: Math.round(views / Math.max(1, daysOld)),
      velocityRatio: 1.5,
      logZScore: 1.0,
      rankInLast10: 1,
      engagementRate: 4.5,
      confidence: 'high',
      tier: 'above_avg',
      sampleSize: 10,
      formatCompared: isShort ? 'short' : 'long',
      hasReliableDate: true,
    },
    titlePatterns: extractTitlePatterns(title),
    seoAudit: scoreVideoPackagingSeo(video),
  };
}

describe('youtube/trends & enhanced keyword accuracy', () => {
  it('classifies breakout, rising, declining, and seasonal Google Trends timelines', () => {
    const mkSeries = (values: number[]) =>
      values.map((v, i) => ({
        date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        value: v,
      }));

    const breakout = summarizeTrendsTimeline(
      mkSeries([...Array(13).fill(20), ...Array(13).fill(75)]),
    );
    expect(breakout.trendDirection).toBe('breakout');
    expect(breakout.momentum90dPct!).toBeGreaterThanOrEqual(80);

    const rising = summarizeTrendsTimeline(
      mkSeries([...Array(13).fill(40), ...Array(13).fill(56)]),
    );
    expect(rising.trendDirection).toBe('rising');

    const declining = summarizeTrendsTimeline(
      mkSeries([...Array(13).fill(80), ...Array(13).fill(45)]),
    );
    expect(declining.trendDirection).toBe('declining');

    const seasonal = summarizeTrendsTimeline(
      mkSeries([10, 12, 10, 11, 10, 95, 100, 10, 12, 10, 11, 10, 10, 12, 11, 10, 10, 12, 95, 100, 10, 11, 12, 10, 10, 12]),
    );
    expect(seasonal.trendDirection).toBe('seasonal');
  });

  it('degrades gracefully when Google Trends returns 429 or HTML consent page', async () => {
    const fetch429 = vi.fn(async () => new Response('Too Many Requests', { status: 429 }));
    const res429 = await fetchYouTubeTrendsInterest('ai agents', {
      fetchFn: fetch429 as unknown as typeof fetch,
      serpApiKey: '',
    });
    expect(res429.available).toBe(false);
    expect(res429.source).toBe('unavailable');
    expect(fetch429).toHaveBeenCalledTimes(1); // No retry storms!

    const fetchHtml = vi.fn(async () => new Response('<html>consent</html>', { status: 200 }));
    const resHtml = await fetchYouTubeTrendsInterest('ai agents', {
      fetchFn: fetchHtml as unknown as typeof fetch,
      serpApiKey: '',
    });
    expect(resHtml.available).toBe(false);
    expect(resHtml.source).toBe('unavailable');
  });

  it('computes freshnessGapPct, serpFormats, trends boost, and personalizedScore', () => {
    const staleTop = [
      makeTopVideo('v1', 'Docker Tutorial', 80_000, 20_000, 500),
      makeTopVideo('v2', 'Docker Guide', 60_000, 15_000, 480),
      makeTopVideo('v3', 'Docker Basics', 45_000, 30_000, 420),
      makeTopVideo('v4', 'Docker Quick Tip', 30_000, 10_000, 40, true),
    ];

    const comp = computeKeywordCompetitionMetrics('docker', staleTop, {
      suggestionsCount: 35,
      trends: {
        available: true,
        source: 'serpapi_trends',
        keyword: 'docker',
        geo: 'US',
        currentInterest: 82,
        peakInterest: 100,
        momentum90dPct: 95,
        trendDirection: 'breakout',
        timeline: [],
        risingQueries: [{ query: 'docker compose watch', value: 'Breakout' }],
      },
      channelContext: {
        channelTitle: 'My Dev Channel',
        subscriberCount: 25_000,
        medianViewsLong: 35_000,
      },
    });

    expect(comp.freshnessGapPct).toBe(75);
    expect(comp.serpFormats).toEqual({ longCount: 3, shortCount: 1 });
    expect(comp.personalizedScore).toBeDefined();
    expect(comp.personalizedScore!.smallerChannelsInTop10).toBe(4);
    expect(comp.personalizedScore!.rankabilityScore).toBeGreaterThanOrEqual(65);
    expect(comp.personalizedScore!.verdict).toBe('achievable');

    const weakChannel = computePersonalizedKeywordScore(staleTop, {
      channelTitle: 'Tiny Channel',
      subscriberCount: 200,
      medianViewsLong: 100,
    });
    expect(weakChannel.rankabilityScore).toBeLessThan(
      comp.personalizedScore!.rankabilityScore,
    );
  });
});
