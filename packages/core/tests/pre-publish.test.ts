import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ChannelSummary,
  DemonetizationAuditResult,
  TranscriptResult,
  VideoRecord,
} from '../src/types.js';
import {
  compareTargetThumbnailAgainstPool,
  computeColorHistogramFromRgba,
  computeDHashFromRgba,
  ensureDbReady,
  evaluatePrePublishFlightCheck,
  getPublishedAuditReport,
  listPortfolioChannels,
  listPublishedAuditReports,
  publishAuditReport,
  recordPortfolioAuditSnapshot,
  removePortfolioChannel,
  resetDbForTesting,
  upsertPortfolioChannel,
} from '../src/index.js';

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
    channelId: 'UCprepub000000000000001',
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

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-prepub-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'prepub.db');
  resetDbForTesting();
  await ensureDbReady();
});

afterAll(async () => {
  resetDbForTesting();
  delete process.env.CONTENT_LAB_DB_PATH;
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('analytics/pre-publish & YPP Shield Pro persistence', () => {
  it('flags repetitive draft thumbnail, templated title, AI cliché script & daily cadence as hold_high_risk', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCslopPrePub00000000001',
      handle: '@DailySlop',
      title: 'Daily AI Facts',
      description: 'Facts daily',
      avatarUrl: null,
      bannerUrl: null,
      subscriberCount: 40_000,
      totalViews: 400_000,
      videoCount: 40,
      country: 'US',
      medianViewsLong: 10_000,
      medianViewsShort: null,
      medianVphLong: 90,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const recentVideos = Array.from({ length: 8 }, (_, i) =>
      makeVideo(
        `vidslop000${i}`,
        `Shocking Market Secret Nobody Told You Part ${i + 1}`,
        600 + (i % 2) * 8,
        i, // Daily cadence -> 7 videos within last 7 days
      ),
    );

    const redA = makeRgbaPattern(64, 36, 'solid_red');
    const draftVec = {
      videoId: 'draft',
      dhash: computeDHashFromRgba(redA, 64, 36),
      histogram: computeColorHistogramFromRgba(redA, 64, 36),
    };
    const poolVec = {
      videoId: 'vidslop0000',
      dhash: computeDHashFromRgba(redA, 64, 36),
      histogram: computeColorHistogramFromRgba(redA, 64, 36),
    };
    const thumbComp = compareTargetThumbnailAgainstPool(draftVec, [poolVec]);

    const boilerplate =
      "In today's video, let us dive right into this ever-evolving tapestry of secrets. It is not just a game-changer, embark on a journey to unlock the secrets without further ado. In conclusion, buckle up.";

    const recentTranscripts: Array<{
      videoId: string;
      transcript: TranscriptResult;
    }> = recentVideos.slice(0, 2).map((v) => ({
      videoId: v.id,
      transcript: {
        available: true,
        language: 'en',
        segments: [{ startMs: 0, endMs: 5000, text: boilerplate }],
        fullText: boilerplate,
      },
    }));

    const res = evaluatePrePublishFlightCheck({
      channel,
      recentVideos,
      recentTranscripts,
      draftTitle: 'Shocking Market Secret Nobody Told You Part 9',
      draftScript: boilerplate,
      draftDurationSeconds: 605,
      thumbnailComparison: thumbComp,
      now,
    });

    expect(res.verdict).toBe('hold_high_risk');
    expect(res.flightScore).toBeLessThan(45);
    expect(res.closestThumbnailMatch?.videoId).toBe('vidslop0000');
    expect(res.closestThumbnailMatch?.similarity).toBeGreaterThanOrEqual(0.95);
    expect(res.closestTitleMatch?.videoId).toBe('vidslop0000');
    expect(res.checks).toHaveLength(6);
  });

  it('clears a differentiated draft with fresh thumbnail, title, human stance & varied runtime', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UChumanPrePub0000000001',
      handle: '@CraftLab',
      title: 'Craft Lab',
      description: 'Original hardware builds and honest engineering tests.',
      avatarUrl: null,
      bannerUrl: null,
      subscriberCount: 180_000,
      totalViews: 12_000_000,
      videoCount: 85,
      country: 'US',
      medianViewsLong: 75_000,
      medianViewsShort: null,
      medianVphLong: 500,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const titles = [
      'Why Rust Compilers Feel Slow vs Go',
      'How I Built a Solar NAS in My Garage',
      '3 Mistakes That Ruined My Linux Home Server',
      'Mac Mini M4 Thermal Throttling Benchmark',
      'Inside a 1998 Tape Backup Recovery',
    ];
    const durations = [320, 680, 1140, 490, 1520];
    const recentVideos = titles.map((t, i) =>
      makeVideo(`vidhum000${i}`, t, durations[i]!, i * 5 + 3),
    );

    const blue = makeRgbaPattern(64, 36, 'gradient_blue');
    const checker = makeRgbaPattern(64, 36, 'checker_green');
    const thumbComp = compareTargetThumbnailAgainstPool(
      {
        videoId: 'draft',
        dhash: computeDHashFromRgba(blue, 64, 36),
        histogram: computeColorHistogramFromRgba(blue, 64, 36),
      },
      [
        {
          videoId: 'vidhum0000',
          dhash: computeDHashFromRgba(checker, 64, 36),
          histogram: computeColorHistogramFromRgba(checker, 64, 36),
        },
      ],
    );

    const res = evaluatePrePublishFlightCheck({
      channel,
      recentVideos,
      recentTranscripts: [
        {
          videoId: 'vidhum0000',
          transcript: {
            available: true,
            language: 'en',
            segments: [],
            fullText:
              'When I benchmarked five compiler toolchains last month, the bottleneck surprised our whole lab.',
          },
        },
      ],
      draftTitle: 'I Tested 6 Off-Grid Water Filters Through Freezing Nights',
      draftScript:
        'Honestly, I think almost every survival filter review cheats the cold weather test. Personally I tested six units outside at minus ten degrees and noticed two cracked within an hour.',
      draftDurationSeconds: 910,
      thumbnailComparison: thumbComp,
      now,
    });

    expect(res.verdict).toBe('clear_for_takeoff');
    expect(res.flightScore).toBeGreaterThanOrEqual(70);
    expect(res.checks.every((c) => c.status !== 'high_risk')).toBe(true);
  });

  it('persists shareable audit reports and portfolio risk deltas in SQLite', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCport00000000000000001',
      handle: '@AgencyChannel',
      title: 'Agency Channel',
      description: 'Channel bio',
      avatarUrl: 'https://example.com/avatar.jpg',
      bannerUrl: null,
      subscriberCount: 95_000,
      totalViews: 2_000_000,
      videoCount: 50,
      country: 'US',
      medianViewsLong: 22_000,
      medianViewsShort: null,
      medianVphLong: 180,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const audit: DemonetizationAuditResult = {
      channel,
      overallRiskScore: 62,
      verdict: 'high_risk',
      redFlagCount: 3,
      warningCount: 2,
      safeCount: 4,
      signals: [],
      protectiveMoves: [],
      sampledVideosCount: 20,
      sampledThumbnailsCount: 10,
      sampledTranscriptsCount: 4,
      thumbnailSimilarityAvg: 0.72,
      thumbnailSamples: [],
      disclaimer: 'Heuristic check.',
      aiDeepReview: null,
      auditedAt: now.toISOString(),
    };

    const published = await publishAuditReport(audit);
    expect(published.slug).toMatch(/^agencychannel-[a-f0-9]{6}$/);

    const fetched = await getPublishedAuditReport(published.slug);
    expect(fetched).not.toBeNull();
    expect(fetched?.overallRiskScore).toBe(62);
    expect(fetched?.audit.channel.title).toBe('Agency Channel');

    const listed = await listPublishedAuditReports();
    expect(listed.some((r) => r.slug === published.slug)).toBe(true);

    await upsertPortfolioChannel({
      name: 'Faceless Fleet',
      channelId: channel.id,
      channelHandle: channel.handle,
      channelTitle: channel.title,
      avatarUrl: channel.avatarUrl,
    });

    const firstSnap = await recordPortfolioAuditSnapshot({
      channel,
      overallRiskScore: 62,
      verdict: 'high_risk',
    });
    expect(firstSnap.lastRiskScore).toBe(62);
    expect(firstSnap.previousRiskScore).toBeNull();
    expect(firstSnap.riskDelta).toBeNull();

    const secondSnap = await recordPortfolioAuditSnapshot({
      channel,
      overallRiskScore: 44,
      verdict: 'moderate_risk',
    });
    expect(secondSnap.previousRiskScore).toBe(62);
    expect(secondSnap.lastRiskScore).toBe(44);
    expect(secondSnap.riskDelta).toBe(-18);

    const portfolio = await listPortfolioChannels();
    expect(portfolio).toHaveLength(1);
    expect(portfolio[0]?.riskDelta).toBe(-18);

    expect(await removePortfolioChannel(channel.id)).toBe(true);
    expect(await listPortfolioChannels()).toHaveLength(0);
  });

  it('excludes omitted optional thumbnail/script from Flight Score and flags first-15s Yellow-Dollar profanity', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCppv200000000000000001',
      handle: '@CleanTech',
      title: 'Clean Tech',
      description: 'Original hardware testing and deep engineering tutorials.',
      avatarUrl: null,
      bannerUrl: 'https://example.com/banner.jpg',
      subscriberCount: 50_000,
      totalViews: 1_500_000,
      videoCount: 40,
      country: 'US',
      medianViewsLong: 25_000,
      medianViewsShort: null,
      medianVphLong: 150,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const recentVideos = [
      makeVideo('pv1', 'Why PostgreSQL Vacuum Stalls', 420, 4),
      makeVideo('pv2', 'Testing Solar Panels in Winter', 860, 11),
      makeVideo('pv3', 'Linux Kernel Tuning Basics', 1200, 18),
      makeVideo('pv4', 'Inside NVMe Wear Leveling', 610, 25),
      makeVideo('pv5', 'Comparing 3 Budget Microphones', 540, 33),
    ];

    const titleOnly = evaluatePrePublishFlightCheck({
      channel,
      recentVideos,
      recentTranscripts: [],
      draftTitle: 'I Built a Quiet Home Rack That Uses Only 30 Watts',
      now,
    });
    const thumbCheck = titleOnly.checks.find((c) => c.id === 'thumbnail_similarity')!;
    const scriptCheck = titleOnly.checks.find((c) => c.id === 'script_originality')!;
    const titleAdCheck = titleOnly.checks.find((c) => c.id === 'ad_suitability')!;
    expect(thumbCheck.dataQuality).toBe('insufficient');
    expect(thumbCheck.riskScore).toBe(0);
    expect(scriptCheck.dataQuality).toBe('insufficient');
    expect(scriptCheck.riskScore).toBe(0);
    expect(titleAdCheck.dataQuality).toBe('insufficient');
    expect(titleAdCheck.riskScore).toBe(0);
    expect(titleOnly.checks).toHaveLength(6);
    expect(titleOnly.coverageSummary).toContain('3/6');
    expect(titleOnly.verdict).toBe('clear_for_takeoff');

    const profaneDraft = evaluatePrePublishFlightCheck({
      channel,
      recentVideos,
      recentTranscripts: [],
      draftTitle: 'My Honest Review of the New Mini Server',
      draftScript:
        'This fucking box arrived completely broken and I am going to tear it apart today with real tests.',
      now,
    });
    const adCheck = profaneDraft.checks.find((c) => c.id === 'ad_suitability')!;
    expect(adCheck.status).toBe('warning');
    expect(profaneDraft.adSuitability?.monetizationForecast).toBe('yellow_limited_ads');
    expect(profaneDraft.adSuitability?.flags[0]?.location).toBe('first_15s');

    const yellowLowPenalty = evaluatePrePublishFlightCheck({
      channel,
      recentVideos,
      recentTranscripts: [],
      draftTitle: 'Full Movie HD (No Commentary)',
      now,
    });
    const yCheck = yellowLowPenalty.checks.find((c) => c.id === 'ad_suitability')!;
    expect(yCheck.riskScore).toBe(30);
    expect(yCheck.status).toBe('warning');
    expect(yellowLowPenalty.adSuitability?.monetizationForecast).toBe('yellow_limited_ads');
    expect(yellowLowPenalty.verdict).not.toBe('clear_for_takeoff');
    expect(yellowLowPenalty.actionChecklist.join(' ')).not.toMatch(/Ready to publish/i);
  });
});
