import { describe, expect, it } from 'vitest';
import type {
  ChannelSummary,
  TranscriptResult,
  VideoRecord,
} from '../src/types.js';
import {
  computeColorHistogramFromRgba,
  computeDHashFromRgba,
  computePairwiseThumbnailSimilarity,
} from '../src/analytics/thumbnail-similarity.js';
import { evaluateDemonetizationRisk } from '../src/analytics/demonetization.js';

function makeRgbaPattern(
  width: number,
  height: number,
  mode: 'solid_red' | 'gradient_blue' | 'checker_green',
): Uint8Array {
  const buf = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      if (mode === 'solid_red') {
        buf[idx] = 220;
        buf[idx + 1] = 40 + (x % 15);
        buf[idx + 2] = 40;
      } else if (mode === 'gradient_blue') {
        buf[idx] = 20;
        buf[idx + 1] = Math.min(255, y * 6);
        buf[idx + 2] = Math.min(255, 255 - x * 4);
      } else {
        const isLight = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0;
        buf[idx] = isLight ? 230 : 20;
        buf[idx + 1] = isLight ? 245 : 140;
        buf[idx + 2] = isLight ? 40 : 60;
      }
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeVideo(
  id: string,
  title: string,
  durationSeconds: number,
  daysAgo: number,
): VideoRecord {
  const now = new Date('2026-12-16T12:00:00.000Z');
  return {
    id,
    channelId: 'UCdemo000000000000000001',
    title,
    description: null,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    publishedAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
    publishedText: `${daysAgo}d ago`,
    durationSeconds,
    isShort: false,
    viewCount: 25_000,
    likeCount: 800,
    commentCount: 50,
    tags: [],
    source: 'innertube',
    fetchedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

describe('analytics/demonetization & thumbnail-similarity', () => {
  it('computes high visual similarity for identical RGBA thumbnails and lower similarity for distinct ones', () => {
    const w = 64;
    const h = 36;
    const redA = makeRgbaPattern(w, h, 'solid_red');
    const redB = makeRgbaPattern(w, h, 'solid_red');
    const blue = makeRgbaPattern(w, h, 'gradient_blue');
    const checker = makeRgbaPattern(w, h, 'checker_green');

    const vecRedA = {
      videoId: 'a',
      dhash: computeDHashFromRgba(redA, w, h),
      histogram: computeColorHistogramFromRgba(redA, w, h),
    };
    const vecRedB = {
      videoId: 'b',
      dhash: computeDHashFromRgba(redB, w, h),
      histogram: computeColorHistogramFromRgba(redB, w, h),
    };
    const vecBlue = {
      videoId: 'c',
      dhash: computeDHashFromRgba(blue, w, h),
      histogram: computeColorHistogramFromRgba(blue, w, h),
    };
    const vecChecker = {
      videoId: 'd',
      dhash: computeDHashFromRgba(checker, w, h),
      histogram: computeColorHistogramFromRgba(checker, w, h),
    };

    const sameSummary = computePairwiseThumbnailSimilarity([vecRedA, vecRedB]);
    expect(sameSummary.avgSimilarity).toBe(1);
    expect(sameSummary.highSimilarityPairsCount).toBe(1);

    const diffSummary = computePairwiseThumbnailSimilarity([
      vecRedA,
      vecBlue,
      vecChecker,
    ]);
    expect(diffSummary.avgSimilarity).not.toBeNull();
    expect(diffSummary.avgSimilarity!).toBeLessThan(0.65);
    expect(diffSummary.highSimilarityPairsCount).toBe(0);
  });

  it('flags an AI Slop Factory channel as high/critical demonetization risk', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCslop000000000000000001',
      handle: null,
      title: 'Daily AI Facts Top 10',
      description: 'Facts daily',
      avatarUrl: null,
      bannerUrl: null,
      subscriberCount: 45_000,
      totalViews: 500_000,
      videoCount: 30,
      country: null,
      medianViewsLong: 12_000,
      medianViewsShort: null,
      medianVphLong: 100,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const slopVideos: VideoRecord[] = Array.from({ length: 14 }, (_, i) =>
      makeVideo(
        `slop00000${i.toString().padStart(2, '0')}`,
        `Shocking Trump Secret Nobody Told You Part ${i + 1}`,
        600 + (i % 2) * 10, // Almost identical 10:00 runtime
        i, // 7 uploads/week daily factory pace
      ),
    );

    const boilerplateText =
      "In today's video, let us dive right into this ever-evolving tapestry. It is not just a game-changer, embark on a journey to unlock the secrets without further ado. In conclusion, buckle up for the realm of facts.";

    const transcripts: Array<{ videoId: string; transcript: TranscriptResult }> =
      slopVideos.slice(0, 4).map((v) => ({
        videoId: v.id,
        transcript: {
          available: true,
          language: 'en',
          segments: [{ startMs: 0, endMs: 5000, text: boilerplateText }],
          fullText: boilerplateText,
        },
      }));

    const audit = evaluateDemonetizationRisk({
      channel,
      videos: slopVideos,
      thumbnailAnalysis: {
        avgSimilarity: 0.89,
        maxPairSimilarity: 0.94,
        highSimilarityPairsCount: 28,
        comparedCount: 45,
        sampledCount: 10,
      },
      transcripts,
      now,
    });

    expect(audit.signals.length).toBe(9);
    expect(audit.signals.every((s) => s.dataSource === 'automated')).toBe(true);
    const voiceSignal = audit.signals.find(
      (s) => s.id === 'ai_voice_human_presence',
    );
    expect(voiceSignal).toBeDefined();
    expect(voiceSignal?.evidence).not.toMatch(/self-check|quiz/i);
    expect(audit.overallRiskScore).toBeGreaterThanOrEqual(65);
    expect(['high_risk', 'critical_risk']).toContain(audit.verdict);
    expect(audit.redFlagCount).toBeGreaterThanOrEqual(5);
    expect(audit.protectiveMoves.length).toBe(5);
  });

  it('scores a diverse human-led creator channel as low demonetization risk', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UChuman00000000000000001',
      handle: '@CraftCreator',
      title: 'Alex Builds Things',
      description:
        'Deep engineering experiments, field tests, and honest critiques of modern hardware and software tools every week.',
      avatarUrl: 'https://example.com/a.jpg',
      bannerUrl: 'https://example.com/b.jpg',
      subscriberCount: 320_000,
      totalViews: 24_000_000,
      videoCount: 140,
      country: 'US',
      medianViewsLong: 110_000,
      medianViewsShort: null,
      medianVphLong: 900,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const titles = [
      'I Tested 7 Local LLMs on a $300 Mini PC',
      'Why Rust Compilers Feel So Slow vs Go',
      'How to Build a Solar NAS That Lasts 10 Years',
      '3 Mistakes That Broke My Home Server Setup',
      'Mac Mini M4 vs Custom Linux Rig: Honest Review?',
      'Inside a 1998 Data Center Recovery Mission',
      'Stop Buying Cheap NVMe Drives Before Reading This',
      '10 Years of Self-Hosting: What Actually Survived',
    ];
    const durations = [310, 520, 740, 980, 1260, 1650, 430, 890];

    const humanVideos: VideoRecord[] = titles.map((t, i) =>
      makeVideo(`hum0000000${i}`, t, durations[i]!, i * 5 + 1),
    );

    const openers = [
      'Honestly, I think half the benchmarks on YouTube miss the thermal bottleneck. Personally I tested three boards overnight.',
      'My take on Go versus Rust comes down to team velocity. Last week I tried porting our worker pool and noticed massive friction.',
      'I built a solar battery controller in my garage because I disagree with overpriced kits. Here is what actually melted first.',
      'I prefer boring reliable hardware. When I realized my RAID array failed, I spent four days rescuing blocks manually.',
    ];

    const transcripts: Array<{ videoId: string; transcript: TranscriptResult }> =
      openers.map((text, idx) => ({
        videoId: humanVideos[idx]!.id,
        transcript: {
          available: true,
          language: 'en',
          segments: [{ startMs: 0, endMs: 5000, text }],
          fullText: text,
        },
      }));

    const audit = evaluateDemonetizationRisk({
      channel,
      videos: humanVideos,
      thumbnailAnalysis: {
        avgSimilarity: 0.42,
        maxPairSimilarity: 0.56,
        highSimilarityPairsCount: 0,
        comparedCount: 28,
        sampledCount: 8,
      },
      transcripts,
      now,
    });

    expect(audit.signals.length).toBe(9);
    expect(audit.signals.every((s) => s.dataSource === 'automated')).toBe(true);
    const voiceSignal = audit.signals.find(
      (s) => s.id === 'ai_voice_human_presence',
    );
    expect(voiceSignal).toBeDefined();
    expect(voiceSignal?.evidence).not.toMatch(/self-check|quiz/i);
    expect(audit.overallRiskScore).toBeLessThan(30);
    expect(audit.verdict).toBe('low_risk');
    expect(audit.redFlagCount).toBe(0);
  });
});
