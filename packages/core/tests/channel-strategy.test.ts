import { describe, expect, it } from 'vitest';
import type { EnrichedVideo, VideoRecord } from '../src/types.js';
import { buildChannelStrategyReport } from '../src/analytics/channel-strategy.js';
import { analyzeYouTubeStudioCsv } from '../src/analytics/studio-csv.js';
import {
  computeVideoOutlierMetrics,
  extractTitlePatterns,
  hasReliablePublishDate,
} from '../src/analytics/outlier.js';
import { scoreVideoPackagingSeo } from '../src/analytics/seo.js';
import { buildAiPromptForTask } from '../src/ai/prompts.js';

function makeEnriched(
  id: string,
  title: string,
  views: number,
  outlierScore: number,
  durationSeconds: number,
  daysAgo: number,
  isShort = false,
): EnrichedVideo {
  const now = new Date('2026-12-16T12:00:00.000Z');
  const video: VideoRecord = {
    id,
    channelId: 'UCstrat00000000000000001',
    title,
    description: 'Detailed walkthrough and links.',
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    publishedAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
    publishedText: `${daysAgo}d ago`,
    durationSeconds,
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
    channel: null,
    outlier: {
      outlierScore,
      baselineMedianViews: 20_000,
      baselineMedianVph: 150,
      ageHours: daysAgo * 24,
      viewsPerHour: Math.round(views / Math.max(1, daysAgo * 24)),
      viewsPerDay: Math.round(views / Math.max(1, daysAgo)),
      velocityRatio: outlierScore,
      logZScore: outlierScore > 1 ? 1.2 : -0.5,
      rankInLast10: 1,
      engagementRate: 4.5,
      confidence: 'high',
      tier: outlierScore >= 3 ? 'strong' : outlierScore >= 1.5 ? 'above_avg' : 'normal',
      sampleSize: 12,
      formatCompared: isShort ? 'short' : 'long',
      hasReliableDate: true,
    },
    titlePatterns: extractTitlePatterns(title),
    seoAudit: scoreVideoPackagingSeo(video),
  };
}

describe('analytics/channel-strategy', () => {
  it('detects accelerating momentum, duration sweet spot, and double-down vs stop-doing topic clusters', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const videos: EnrichedVideo[] = [
      // Newest 33% (3 videos): strong views -> accelerating momentum
      makeEnriched('v1', 'I Built a Local LLM Server on Mini PC', 95_000, 4.75, 900, 3),
      makeEnriched('v2', 'Local LLM Benchmarks on Cheap Hardware', 78_000, 3.9, 840, 8),
      makeEnriched('v3', 'Why Local LLM Agents Beat Cloud APIs', 64_000, 3.2, 960, 14),
      // Older 67% (6 videos): lower views, includes weak vlog cluster
      makeEnriched('v4', 'Home Office Desk Tour 2026', 11_000, 0.55, 420, 22),
      makeEnriched('v5', 'Minimalist Desk Tour and Cable Setup', 9_500, 0.48, 390, 29),
      makeEnriched('v6', 'Daily Studio Vlog Behind the Scenes', 8_200, 0.41, 310, 36),
      makeEnriched('v7', 'Rust vs Go Compiler Benchmarks', 24_000, 1.2, 780, 44),
      makeEnriched('v8', 'Docker Networking Explained Clearly', 22_000, 1.1, 660, 52),
      makeEnriched('v9', 'Weekly Studio Vlog Q&A Session', 7_800, 0.39, 290, 60),
      // Shorts for format comparison
      makeEnriched('s1', 'Quick Local LLM Tip', 32_000, 1.1, 40, 5, true),
      makeEnriched('s2', 'Terminal Shortcut Trick', 28_000, 0.95, 35, 12, true),
    ];

    const report = buildChannelStrategyReport(videos, now);

    expect(report.momentumStatus).toBe('accelerating');
    expect(report.momentumDeltaPct).not.toBeNull();
    expect(report.momentumDeltaPct!).toBeGreaterThan(20);
    expect(report.uploadsPerWeek).not.toBeNull();
    expect(report.uploadsPerWeek!).toBeGreaterThan(0.5);

    // 12-20m bucket (780-960s) holds the breakout winners
    expect(report.durationSweetSpot).not.toBeNull();
    expect(report.durationSweetSpot?.bucket).toBe('12_to_20m');
    expect(report.durationBreakdown).toHaveLength(4);

    // Double down on local llm, stop doing desk tour / studio vlog
    expect(
      report.doubleDownTopics.some((t) => t.topic.includes('local llm')),
    ).toBe(true);
    expect(
      report.stopDoingTopics.some(
        (t) => t.topic.includes('desk tour') || t.topic.includes('studio vlog'),
      ),
    ).toBe(true);

    expect(report.formatComparison.longCount).toBe(9);
    expect(report.formatComparison.shortCount).toBe(2);
    expect(report.executiveBullets.length).toBeGreaterThanOrEqual(3);
    expect(report.executiveBullets.length).toBeLessThanOrEqual(5);
  });

  it('returns insufficient_data momentum when fewer than 6 long-form videos exist', () => {
    const videos = [
      makeEnriched('v1', 'First Video', 10_000, 1.0, 600, 5),
      makeEnriched('v2', 'Second Video', 12_000, 1.2, 620, 12),
    ];
    const report = buildChannelStrategyReport(videos);
    expect(report.momentumStatus).toBe('insufficient_data');
    expect(report.momentumDeltaPct).toBeNull();
  });

  it('excludes fresh (<7d) uploads from momentum so steady channels are not flagged as declining', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const videos: EnrichedVideo[] = [
      // Fresh uploads still ramping up (must be excluded from momentum)
      makeEnriched('fresh1', 'Fresh Upload Hours Ago', 1_200, 0.06, 600, 0.2),
      makeEnriched('fresh2', 'Fresh Upload Yesterday', 4_500, 0.22, 600, 1),
      // 6 mature uploads with steady ~20k views
      makeEnriched('m1', 'Mature Steady Video 1', 20_500, 1.02, 600, 10),
      makeEnriched('m2', 'Mature Steady Video 2', 19_800, 0.99, 600, 17),
      makeEnriched('m3', 'Mature Steady Video 3', 20_200, 1.01, 600, 24),
      makeEnriched('m4', 'Mature Steady Video 4', 19_500, 0.98, 600, 31),
      makeEnriched('m5', 'Mature Steady Video 5', 20_100, 1.0, 600, 38),
      makeEnriched('m6', 'Mature Steady Video 6', 19_900, 0.99, 600, 45),
    ];
    const report = buildChannelStrategyReport(videos, now);
    expect(report.momentumStatus).toBe('stable');
    expect(Math.abs(report.momentumDeltaPct ?? 99)).toBeLessThan(10);
  });
});

describe('analytics/studio-csv', () => {
  it('parses RFC-4180 YouTube Studio CSV, skips Total row, and classifies packaging vs retention bottlenecks', () => {
    const csv = [
      '\uFEFFContent,Video title,Video publish time,Views,Watch time (hours),Subscribers,Impressions,Impressions click-through rate (%),Average view duration,Average percentage viewed (%)',
      'Total,,,285000,14200.5,3200,2400000,6.1,0:05:12,48.0',
      'vidWinner01,"How I Built a $300 Local AI Rig, Step by Step",Nov 10 2026,120000,7200.0,1650,900000,8.4,0:06:30,56.5',
      'vidPkgBot02,"Deep Dive: PostgreSQL Indexing Internals",Nov 18 2026,18000,1350.0,210,320000,3.1,0:07:10,61.2',
      'vidRetBot03,"SHOCKING GPU Price Leak You Won\'t Believe!",Nov 25 2026,42000,1100.0,180,410000,9.2,0:02:15,24.8',
      'vidNorm0004,"Linux Server Backup Guide",Dec 01 2026,35000,1950.0,420,380000,6.0,0:05:20,47.0',
      'vidWeak0005,"Random Channel Update",Dec 05 2026,4200,180.0,15,95000,2.4,0:02:05,28.0',
    ].join('\r\n');

    const analysis = analyzeYouTubeStudioCsv(csv);

    expect(analysis.rowCount).toBe(5); // Total row skipped!
    expect(analysis.medianCtrPct).toBe(6);
    expect(analysis.medianAvpPct).toBe(47);
    expect(analysis.totalImpressions).toBe(2_105_000);

    expect(analysis.packagingBottlenecks.map((r) => r.videoId)).toContain(
      'vidPkgBot02',
    );
    expect(analysis.packagingBottlenecks[0]?.diagnosis).toMatch(
      /title\/thumbnail/i,
    );

    expect(analysis.retentionBottlenecks.map((r) => r.videoId)).toContain(
      'vidRetBot03',
    );
    expect(analysis.retentionBottlenecks[0]?.diagnosis).toMatch(/hook/i);

    expect(analysis.breakoutWinners.map((r) => r.videoId)).toContain(
      'vidWinner01',
    );
    expect(
      analysis.rows.find((r) => r.videoId === 'vidWeak0005')?.quadrant,
    ).toBe('needs_rethink');

    // Quoted comma preserved cleanly
    expect(
      analysis.rows.find((r) => r.videoId === 'vidWinner01')?.title,
    ).toBe('How I Built a $300 Local AI Rig, Step by Step');
    expect(analysis.recommendations.length).toBeGreaterThanOrEqual(3);
    expect(analysis.recommendations.length).toBeLessThanOrEqual(5);
  });

  it('keeps CTR null and skips CTR quadrants when CTR column is missing', () => {
    const csv = [
      'Content,Video title,Views,Watch time (hours),Average percentage viewed (%)',
      'vidNoCtr001,Alpha Video,10000,500,52.0',
      'vidNoCtr002,Beta Video,6000,200,31.0',
    ].join('\n');

    const analysis = analyzeYouTubeStudioCsv(csv);
    expect(analysis.medianCtrPct).toBeNull();
    expect(analysis.rows.every((r) => r.ctrPct === null)).toBe(true);
    expect(analysis.rows.every((r) => r.quadrant === 'ctr_unavailable')).toBe(true);
    expect(analysis.breakoutWinners).toHaveLength(0);
    expect(analysis.retentionBottlenecks).toHaveLength(0);
    expect(analysis.packagingBottlenecks).toHaveLength(0);
    expect(analysis.recommendations[0]).toMatch(/click-through rate/i);
  });

  it('parses localized decimal-comma numbers in YouTube Studio CSV exports', () => {
    const csv = [
      'Nội dung,Tiêu đề video,Lượt xem,Thời gian xem (giờ),Số lượt hiển thị,Tỷ lệ nhấp của số lượt hiển thị (%),Tỷ lệ phần trăm đã xem trung bình (%)',
      'vidLoc00001,Video A,10.000,"1.234,5",50.000,"4,52","51,2"',
      'vidLoc00002,Video B,5.000,"420,25",25.000,"6,80","38,4"',
    ].join('\n');

    const analysis = analyzeYouTubeStudioCsv(csv);
    expect(analysis.rows[0]?.ctrPct).toBeCloseTo(4.52, 2);
    expect(analysis.rows[0]?.watchTimeHours).toBeCloseTo(1234.5, 1);
    expect(analysis.rows[0]?.avgViewPct).toBeCloseTo(51.2, 1);
    expect(analysis.rows[0]?.views).toBe(10000);
    expect(analysis.rows[1]?.ctrPct).toBeCloseTo(6.8, 2);
    expect(analysis.medianCtrPct).toBeCloseTo(5.66, 2);
  });

  it('classifies borderline below-median CTR with strong AVP as packaging_bottleneck and infers dot-decimal format from cells', () => {
    const borderlineCsv = [
      'Content,Video title,Views,Impressions,Impressions click-through rate (%),Average percentage viewed (%)',
      'vidBorder01,Borderline Packaging,50000,100000,4.8,70.0',
      'vidBorder02,Middle Video,30000,80000,5.0,40.0',
      'vidBorder03,Weak Retention High CTR,40000,90000,6.2,30.0',
    ].join('\n');
    const borderRes = analyzeYouTubeStudioCsv(borderlineCsv);
    expect(borderRes.medianCtrPct).toBe(5);
    expect(borderRes.rows.find((r) => r.videoId === 'vidBorder01')?.quadrant).toBe(
      'packaging_bottleneck',
    );
    expect(borderRes.rows.find((r) => r.videoId === 'vidBorder03')?.quadrant).toBe(
      'retention_bottleneck',
    );

    const localizedDotCsv = [
      'Nội dung,Tiêu đề video,Lượt xem,Thời gian xem (giờ),Số lượt hiển thị,Tỷ lệ nhấp của số lượt hiển thị (%),Tỷ lệ phần trăm đã xem trung bình (%)',
      'vidDot00001,Dot Video A,10000,12.345,50000,4.52,51.2',
      'vidDot00002,Dot Video B,8000,8.200,40000,5.10,44.0',
    ].join('\n');
    const dotRes = analyzeYouTubeStudioCsv(localizedDotCsv);
    expect(dotRes.rows[0]?.watchTimeHours).toBeCloseTo(12.35, 2);
    expect(dotRes.rows[0]?.ctrPct).toBeCloseTo(4.52, 2);

    const fourDecCsv = [
      'Nội dung,Tiêu đề video,Lượt xem,Thời gian xem (giờ),Số lượt hiển thị,Tỷ lệ nhấp của số lượt hiển thị (%),Tỷ lệ phần trăm đã xem trung bình (%)',
      'vidFour0001,Four Dec Video,1000,"12,3456",5000,"4,52","50,1"',
    ].join('\n');
    const fourDecRes = analyzeYouTubeStudioCsv(fourDecCsv);
    expect(fourDecRes.rows[0]?.watchTimeHours).toBeCloseTo(12.35, 2);
  });
});

describe('analytics/outlier undated fix, seo modernization & prompt extraIntel', () => {
  it('marks undated Shorts with hasReliableDate=false, confidence=low, and protects baselineMedianVph', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const mkShort = (
      id: string,
      views: number,
      daysAgo: number | null,
    ): VideoRecord => ({
      id,
      channelId: 'UCshort00000000000000001',
      title: `Short ${id}`,
      description: null,
      thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      publishedAt:
        daysAgo !== null
          ? new Date(now.getTime() - daysAgo * 86_400_000).toISOString()
          : null,
      publishedText: daysAgo !== null ? `${daysAgo} days ago` : null,
      durationSeconds: 35,
      isShort: true,
      viewCount: views,
      likeCount: null,
      commentCount: null,
      tags: [],
      source: 'innertube',
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const undatedTarget = mkShort('s_undated', 50_000, null);
    const datedPeers = [
      mkShort('s1', 24_000, 1), // 1000 VPH
      mkShort('s2', 48_000, 2), // 1000 VPH
      mkShort('s3', 72_000, 3), // 1000 VPH
      mkShort('s4', 96_000, 4), // 1000 VPH
      mkShort('s5', 120_000, 5), // 1000 VPH
      // Undated peers that would falsely drag VPH down to 30d fallback if included
      mkShort('s_u2', 10_000, null),
      mkShort('s_u3', 10_000, null),
      mkShort('s_u4', 10_000, null),
    ];

    expect(hasReliablePublishDate(undatedTarget, now)).toBe(false);
    expect(hasReliablePublishDate(datedPeers[0]!, now)).toBe(true);

    const metrics = computeVideoOutlierMetrics(
      undatedTarget,
      [undatedTarget, ...datedPeers],
      now,
    );
    expect(metrics.hasReliableDate).toBe(false);
    expect(metrics.confidence).toBe('low');
    // Dated peers all have ~1000 VPH so baselineMedianVph is ~1000, unskewed by undated peers
    expect(metrics.baselineMedianVph).toBeGreaterThan(900);
  });

  it('scores front-loaded mobile title hook instead of legacy tags in scoreVideoPackagingSeo', () => {
    const res = scoreVideoPackagingSeo({
      title: 'Why 90% of Home Servers Fail in Year One',
      description:
        'Download the checklist: https://example.com/checklist\n\n0:00 Intro\n2:15 Drives\n' +
        'a'.repeat(300),
      tags: [], // Even with 0 tags, modern packaging scores A!
      viewCount: 50_000,
      likeCount: 2_000,
      commentCount: 150,
    });

    expect(res.items.some((i) => i.id === 'front_loaded_hook' && i.passed)).toBe(
      true,
    );
    expect(res.items.some((i) => i.id === 'tags')).toBe(false);
    expect(res.items.reduce((s, i) => s + i.maxPoints, 0)).toBe(100);
    expect(res.score).toBeGreaterThanOrEqual(90);
    expect(res.grade).toBe('A');
  });

  it('injects heatmap peaks, audience comments, and channel top titles into buildAiPromptForTask', () => {
    const enriched = makeEnriched(
      'vid001',
      'I Built a Local LLM Server on Mini PC',
      95_000,
      4.75,
      900,
      3,
    );

    const built = buildAiPromptForTask(
      'packaging_remix',
      enriched,
      null,
      'Self-hosting',
      {
        heatmap: {
          videoId: 'vid001',
          available: true,
          markers: [],
          peaks: [
            {
              rank: 1,
              startMs: 120_000,
              endMs: 135_000,
              timestampLabel: '2:00',
              intensity: 0.96,
              transcriptExcerpt: 'Here is the exact thermal benchmark table.',
            },
          ],
          avgIntensity: 0.45,
          hookIntensity: 0.78,
        },
        comments: {
          videoId: 'vid001',
          available: true,
          totalSampled: 40,
          unansweredQuestions: [
            {
              id: 'c1',
              author: 'dev',
              text: 'Does this run Whisper + Llama 3 at the same time?',
              likeCount: 42,
              replyCount: 0,
              publishedText: '1d ago',
              isPinned: false,
              isHearted: false,
              isCreator: false,
            },
          ],
          painPointsAndRequests: [],
          objectionsAndDebates: [],
          ideaClusters: [],
          topComments: [],
        },
        channelTopTitles: ['Why Local LLM Agents Beat Cloud APIs'],
      },
    );

    expect(built.userPrompt).toContain('MOST REPLAYED HEATMAP PEAKS');
    expect(built.userPrompt).toContain('thermal benchmark table');
    expect(built.userPrompt).toContain('Does this run Whisper + Llama 3');
    expect(built.userPrompt).toContain('Why Local LLM Agents Beat Cloud APIs');
  });

  it('matches Vietnamese accented hook words using Unicode boundaries in SEO scoring', () => {
    const res = scoreVideoPackagingSeo({
      title: 'Đừng mua iPhone lúc này nếu bạn chưa biết điều này',
      description: 'Chi tiết so sánh và trải nghiệm thực tế.',
      tags: [],
      viewCount: 10_000,
      likeCount: 400,
      commentCount: 30,
    });
    expect(res.items.find((i) => i.id === 'title_hook')?.passed).toBe(true);
    expect(res.items.find((i) => i.id === 'front_loaded_hook')?.passed).toBe(true);
  });
});
