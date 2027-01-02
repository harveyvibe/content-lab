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
    expect(sameSummary.topSimilarPairs).toEqual([
      { videoAId: 'a', videoBId: 'b', similarity: 1 },
    ]);

    const diffSummary = computePairwiseThumbnailSimilarity([
      vecRedA,
      vecBlue,
      vecChecker,
    ]);
    expect(diffSummary.avgSimilarity).not.toBeNull();
    expect(diffSummary.avgSimilarity!).toBeLessThan(0.65);
    expect(diffSummary.highSimilarityPairsCount).toBe(0);
    expect(diffSummary.topSimilarPairs).toEqual([]);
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
    expect(voiceSignal?.name).toBe('Reused Content, YMYL & Synthetic Risk');
    expect(voiceSignal?.evidence).not.toMatch(/self-check|quiz/i);
    expect(audit.overallRiskScore).toBeLessThan(30);
    expect(audit.verdict).toBe('low_risk');
    expect(audit.redFlagCount).toBe(0);
  });

  it('does not falsely flag consistent-brand-color thumbnails or disciplined uniform runtimes as critical', () => {
    const w = 64;
    const h = 36;
    // Two thumbnails using the EXACT SAME dark-navy -> amber brand color palette
    // (nearly 100% identical color histogram), but completely different spatial compositions
    const makeBrandPaletteLayout = (layout: 'ltr_sweep' | 'rtl_sweep'): Uint8Array => {
      const buf = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4;
          const t = layout === 'ltr_sweep' ? x / (w - 1) : 1 - x / (w - 1);
          buf[idx] = Math.round(18 + t * 222);
          buf[idx + 1] = Math.round(30 + t * 150);
          buf[idx + 2] = Math.round(68 - t * 33);
          buf[idx + 3] = 255;
        }
      }
      return buf;
    };

    const layoutA = makeBrandPaletteLayout('ltr_sweep');
    const layoutB = makeBrandPaletteLayout('rtl_sweep');
    const brandSummary = computePairwiseThumbnailSimilarity([
      {
        videoId: 'b1',
        dhash: computeDHashFromRgba(layoutA, w, h),
        histogram: computeColorHistogramFromRgba(layoutA, w, h),
      },
      {
        videoId: 'b2',
        dhash: computeDHashFromRgba(layoutB, w, h),
        histogram: computeColorHistogramFromRgba(layoutB, w, h),
      },
    ]);
    // Structure-led weighting (0.72 dHash + 0.28 hist) keeps distinct layouts low despite identical brand palette
    expect(brandSummary.avgSimilarity).not.toBeNull();
    expect(brandSummary.avgSimilarity!).toBeLessThan(0.45);
    expect(brandSummary.highSimilarityPairsCount).toBe(0);

    // Disciplined runtime creator (every video ~10:00, CV < 0.03) with diverse titles & thumbnails
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCbrand00000000000000001',
      handle: '@TenMinEngineering',
      title: 'Ten Minute Engineering',
      description:
        'Tightly edited 10-minute systems engineering breakdowns, real production postmortems, and architecture reviews.',
      avatarUrl: 'https://example.com/av.jpg',
      bannerUrl: 'https://example.com/bn.jpg',
      subscriberCount: 210_000,
      totalViews: 15_000_000,
      videoCount: 80,
      country: 'US',
      medianViewsLong: 95_000,
      medianViewsShort: null,
      medianVphLong: 600,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const disciplinedTitles = [
      'Why PostgreSQL Vacuum Stalls Under Heavy Writes',
      'I Built a Custom DNS Resolver From Scratch',
      'Kafka vs NATS JetStream: Real Latency Benchmarks',
      '5 Mistakes That Broke Our Kubernetes Cluster',
      'How Cloudflare Stops Massive DDoS Floods',
      'Inside SQLite WAL Mode Lock Contention',
      'Stop Overusing Microservices for Small Teams',
      'Testing 4 Rust Async Runtimes Under Load',
    ];
    const disciplinedVideos = disciplinedTitles.map((t, i) =>
      makeVideo(`disc000000${i}`, t, 595 + (i % 3) * 5, i * 4 + 1),
    );

    const audit = evaluateDemonetizationRisk({
      channel,
      videos: disciplinedVideos,
      thumbnailAnalysis: {
        avgSimilarity: brandSummary.avgSimilarity,
        maxPairSimilarity: brandSummary.maxPairSimilarity,
        highSimilarityPairsCount: 0,
        comparedCount: 28,
        sampledCount: 8,
        topSimilarPairs: [],
      },
      transcripts: [
        {
          videoId: disciplinedVideos[0]!.id,
          transcript: {
            available: true,
            language: 'en',
            segments: [],
            fullText:
              'Honestly I think vacuum tuning is misunderstood. Personally I tested three write-heavy workloads on bare metal NVMe nodes and noticed checkpoints spiked latency.',
          },
        },
        {
          videoId: disciplinedVideos[1]!.id,
          transcript: {
            available: true,
            language: 'en',
            segments: [],
            fullText:
              'My take on building a DNS resolver is that UDP packet parsing teaches more than any textbook. In my experience socket timeouts expose hidden bugs fast.',
          },
        },
      ],
      now,
    });

    const durationSignal = audit.signals.find((s) => s.id === 'uniform_duration');
    expect(durationSignal).toBeDefined();
    expect(durationSignal!.riskScore).toBeLessThanOrEqual(42);
    expect(durationSignal!.status).not.toBe('high_risk');
    expect(audit.verdict).not.toBe('critical_risk');
    expect(audit.verdict).not.toBe('high_risk');
    expect(audit.overallRiskScore).toBeLessThan(35);
  });

  it('evaluates a Vietnamese creator fairly without English-only regex false positives', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCvn00000000000000000001',
      handle: '@MinhTechLab',
      title: 'Minh Tech Lab',
      description:
        'Đánh giá công nghệ thực tế, tự tay lắp ráp phần cứng và chia sẻ kinh nghiệm sử dụng máy tính lâu dài tại Việt Nam.',
      avatarUrl: 'https://example.com/vn-a.jpg',
      bannerUrl: 'https://example.com/vn-b.jpg',
      subscriberCount: 85_000,
      totalViews: 4_200_000,
      videoCount: 65,
      country: 'VN',
      medianViewsLong: 45_000,
      medianViewsShort: null,
      medianVphLong: 320,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const vnTitles = [
      'Mình đã thử dùng Mac Mini M4 làm việc suốt 30 ngày',
      'So sánh bàn phím cơ giá rẻ hay là chọn dòng cao cấp?',
      '5 sai lầm khi tự lắp PC tại nhà bạn nên tránh',
      'Hướng dẫn tối ưu Wi-Fi Mesh cho nhà nhiều tầng',
      'Tại sao ổ cứng SSD giá rẻ lại nhanh hỏng đến vậy?',
      'Giải mã cấu trúc tản nhiệt buồng hơi trên laptop gaming',
      'Đánh giá chi tiết màn hình 4K sau 6 tháng làm đồ họa',
      'Cách chọn micro thu âm chuẩn phòng thu cho người mới',
    ];
    const vnDurations = [320, 640, 880, 1120, 480, 1340, 760, 540];
    const vnVideos = vnTitles.map((t, i) =>
      makeVideo(`vnvid00000${i}`, t, vnDurations[i]!, i * 5 + 2),
    );

    const vnTranscripts: Array<{ videoId: string; transcript: TranscriptResult }> = [
      {
        videoId: vnVideos[0]!.id,
        transcript: {
          available: true,
          language: 'vi',
          segments: [],
          fullText:
            'Thật ra theo mình thấy chiếc máy này có điểm trừ rất rõ ở phần cổng kết nối. Mình đã thử dựng phim 4K liên tục ngoài trời và cảm nhận của mình là nhiệt độ ổn định hơn kỳ vọng rất nhiều.',
        },
      },
      {
        videoId: vnVideos[1]!.id,
        transcript: {
          available: true,
          language: 'vi',
          segments: [],
          fullText:
            'Cá nhân mình không đồng ý với quan điểm bàn phím đắt tiền luôn gõ sướng hơn. Kinh nghiệm của mình sau khi thử nghiệm năm mẫu khác nhau cho thấy switch và khung vỏ quyết định hầu hết trải nghiệm.',
        },
      },
    ];

    const audit = evaluateDemonetizationRisk({
      channel,
      videos: vnVideos,
      thumbnailAnalysis: {
        avgSimilarity: 0.46,
        maxPairSimilarity: 0.58,
        highSimilarityPairsCount: 0,
        comparedCount: 28,
        sampledCount: 8,
        topSimilarPairs: [],
      },
      transcripts: vnTranscripts,
      now,
    });

    const opinionSig = audit.signals.find((s) => s.id === 'lack_of_opinion');
    const formatSig = audit.signals.find((s) => s.id === 'low_format_diversity');
    expect(opinionSig?.status).toBe('safe');
    expect(formatSig?.status).toBe('safe');
    expect(audit.verdict).toBe('low_risk');
    expect(audit.overallRiskScore).toBeLessThan(30);
  });

  it('marks missing transcripts as dataQuality insufficient and excludes them from weighted score denominator', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCnotr000000000000000001',
      handle: '@SilentCraft',
      title: 'Silent Woodworking',
      description:
        'Quiet traditional Japanese joinery, hand-plane restorations, and bespoke furniture builds captured in workshop acoustics.',
      avatarUrl: 'https://example.com/a.jpg',
      bannerUrl: 'https://example.com/b.jpg',
      subscriberCount: 120_000,
      totalViews: 9_000_000,
      videoCount: 50,
      country: 'JP',
      medianViewsLong: 60_000,
      medianViewsShort: null,
      medianVphLong: 400,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const videos = [
      makeVideo('nt000000001', 'I Built a Cedar Tea Table With Zero Nails', 920, 4),
      makeVideo('nt000000002', 'How to Sharpen a 1950s Hand Plane Blade', 510, 10),
      makeVideo('nt000000003', 'Walnut vs Oak Joinery Strength Tested', 740, 17),
      makeVideo('nt000000004', '3 Mistakes Beginners Make Cutting Dovetails', 420, 24),
      makeVideo('nt000000005', 'Inside My Tiny Garage Woodshop Layout', 1180, 31),
      makeVideo('nt000000006', 'Why Traditional Mortise Joints Outlast Screws', 650, 38),
    ];

    const audit = evaluateDemonetizationRisk({
      channel,
      videos,
      thumbnailAnalysis: {
        avgSimilarity: 0.44,
        maxPairSimilarity: 0.55,
        highSimilarityPairsCount: 0,
        comparedCount: 15,
        sampledCount: 6,
        topSimilarPairs: [],
      },
      transcripts: [],
      now,
    });

    const scriptSig = audit.signals.find((s) => s.id === 'repetitive_scripts')!;
    const opinionSig = audit.signals.find((s) => s.id === 'lack_of_opinion')!;
    expect(scriptSig.dataQuality).toBe('insufficient');
    expect(scriptSig.status).toBe('safe');
    expect(scriptSig.riskScore).toBe(0);
    expect(opinionSig.dataQuality).toBe('insufficient');
    expect(opinionSig.status).toBe('safe');
    expect(opinionSig.riskScore).toBe(0);

    // Manually verify weighted average denominator excludes insufficient signals
    const scored = audit.signals.filter((s) => s.dataQuality !== 'insufficient');
    const expectedWeighted = Math.round(
      scored.reduce((s, sig) => s + sig.riskScore * sig.weight, 0) /
        scored.reduce((s, sig) => s + sig.weight, 0),
    );
    expect(audit.overallRiskScore).toBe(expectedWeighted);
  });

  it('computes accurate yppEligibility Tier 1 and Tier 2 progress with watch-time exclusions note', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCypp0000000000000000001',
      handle: '@GrowingCreator',
      title: 'Growing Creator Lab',
      description: 'Documenting indie game development and pixel art tutorials.',
      avatarUrl: null,
      bannerUrl: 'https://example.com/banner.jpg',
      subscriberCount: 750, // Meets Tier 1 (500), 75% toward Tier 2 (1,000)
      totalViews: 42_000,
      videoCount: 12,
      country: 'US',
      medianViewsLong: 3_500,
      medianViewsShort: null,
      medianVphLong: 35,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const videos = [
      makeVideo('ypp00000001', 'How I Built a Pixel RPG Engine', 680, 10),
      makeVideo('ypp00000002', 'Godot vs Unity for 2D Platformers', 820, 30),
      makeVideo('ypp00000003', '3 Lighting Tricks for Retro Games', 490, 60),
      makeVideo('ypp00000004', 'My First Devlog Retrospective', 550, 120), // Outside 90d!
    ];

    const audit = evaluateDemonetizationRisk({
      channel,
      videos,
      thumbnailAnalysis: {
        avgSimilarity: 0.48,
        maxPairSimilarity: 0.59,
        highSimilarityPairsCount: 0,
        comparedCount: 6,
        sampledCount: 4,
        topSimilarPairs: [],
      },
      transcripts: [],
      now,
    });

    expect(audit.yppEligibility).toBeDefined();
    const ypp = audit.yppEligibility!;
    expect(ypp.tier1.subscribersTarget).toBe(500);
    expect(ypp.tier1.subscribersPct).toBe(100);
    expect(ypp.tier1.uploadsLast90Days).toBe(3);
    expect(ypp.tier1.uploadsTarget90Days).toBe(3);
    expect(ypp.tier1.longFormWatchHoursTarget).toBe(3000);
    expect(ypp.tier1.shortsViewsTarget).toBe(3_000_000);
    expect(ypp.tier1.longFormWatchHours365d).toBeNull();
    expect(ypp.tier1.watchTimeSource).toBe('connect_youtube_required');
    expect(ypp.tier1.eligibleStatus).toBe('partial_unverified');

    expect(ypp.tier2.subscribersTarget).toBe(1000);
    expect(ypp.tier2.subscribersPct).toBe(75);
    expect(ypp.tier2.longFormWatchHoursTarget).toBe(4000);
    expect(ypp.tier2.shortsViewsTarget).toBe(10_000_000);
    expect(ypp.tier2.longFormWatchHours365d).toBeNull();
    expect(ypp.tier2.watchTimeSource).toBe('connect_youtube_required');
    expect(ypp.tier2.eligibleStatus).toBe('in_progress');

    expect(ypp.exclusionsNote).toMatch(/shorts feed/i);
    expect(ypp.exclusionsNote).toMatch(/private/i);
    expect(ypp.exclusionsNote).toMatch(/ad/i);
    expect(audit.disclaimer).toMatch(/July 2025/i);
  });

  it('attaches confidence coverage, Data API v3 topic/license evidence, adSuitabilitySummary, and transcriptOpeners', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCapi0000000000000000001',
      handle: null,
      title: 'Quick Crypto Updates',
      description: 'Daily crypto.',
      avatarUrl: null,
      bannerUrl: null,
      subscriberCount: 12_000,
      totalViews: 400_000,
      videoCount: 20,
      country: 'US',
      medianViewsLong: 5_000,
      medianViewsShort: null,
      medianVphLong: 50,
      topicCategories: ['Finance'],
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const videos: VideoRecord[] = Array.from({ length: 6 }, (_, i) => ({
      ...makeVideo(`api0000000${i}`, `Daily Market Recap ${i + 1}`, 480 + i * 60, i * 2),
      topicCategories: ['Finance', 'Investment'],
      ageRestricted: i === 0,
      license: i === 1 ? 'creativeCommon' : 'youtube',
    }));
    const transcripts: Array<{ videoId: string; transcript: TranscriptResult }> = [
      {
        videoId: videos[0]!.id,
        transcript: {
          available: true,
          language: 'en',
          segments: [{ startMs: 0, endMs: 4000, text: 'Here is our market recap for today.' }],
          fullText:
            'Here is our market recap for today with charts, macro bond yields, and concrete analysis across three major sectors.',
        },
      },
      {
        videoId: videos[1]!.id,
        transcript: {
          available: true,
          language: 'en',
          segments: [{ startMs: 0, endMs: 4000, text: 'Checking three macro indicators right now.' }],
          fullText:
            'Checking three macro indicators right now across treasury bonds, inflation trends, and earnings guidance updates.',
        },
      },
    ];

    const audit = evaluateDemonetizationRisk({
      channel,
      videos,
      thumbnailAnalysis: {
        avgSimilarity: 0.5,
        maxPairSimilarity: 0.62,
        highSimilarityPairsCount: 0,
        comparedCount: 15,
        sampledCount: 6,
        topSimilarPairs: [],
      },
      transcripts,
      now,
    });

    expect(audit.confidence).toBeDefined();
    expect(audit.confidence!.coveragePct).toBeGreaterThanOrEqual(60);
    expect(['medium', 'high']).toContain(audit.confidence!.level);
    expect(audit.adSuitabilitySummary).toBeDefined();
    expect(audit.adSuitabilitySummary!.yellowCount + audit.adSuitabilitySummary!.redCount).toBeGreaterThanOrEqual(1);
    expect(audit.transcriptOpeners?.length).toBe(2);
    const sig9 = audit.signals.find((s) => s.id === 'ai_voice_human_presence')!;
    expect(sig9.evidenceItems?.some((e) => e.label.includes('YouTube API'))).toBe(true);
    expect(sig9.evidenceItems?.some((e) => e.label.includes('API topic: Finance'))).toBe(true);
  });

  it('returns null shortsViews90d when undated Shorts exist alongside dated long-form videos', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCundatedshorts000000001',
      handle: '@ShortsUndated',
      title: 'Shorts Undated Channel',
      description: 'Mixed uploads',
      avatarUrl: 'https://example.com/a.jpg',
      bannerUrl: 'https://example.com/b.jpg',
      subscriberCount: 5_000,
      totalViews: 500_000,
      videoCount: 20,
      country: 'US',
      medianViewsLong: 10_000,
      medianViewsShort: 40_000,
      medianVphLong: 100,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const datedLong = makeVideo('longdated01', 'Complete Setup Guide', 720, 5);
    const undatedShort: VideoRecord = {
      ...makeVideo('shortund001', 'Quick Tip #shorts', 35, 1),
      isShort: true,
      publishedAt: null,
      publishedText: null,
      viewCount: 150_000,
    };

    const audit = evaluateDemonetizationRisk({
      channel,
      videos: [datedLong, undatedShort],
      thumbnailAnalysis: {
        avgSimilarity: null,
        maxPairSimilarity: null,
        highSimilarityPairsCount: 0,
        comparedCount: 0,
        sampledCount: 0,
        topSimilarPairs: [],
      },
      transcripts: [],
      now,
    });

    expect(audit.yppEligibility?.tier1.shortsViews90d).toBeNull();
    expect(audit.yppEligibility?.tier2.shortsViews90d).toBeNull();
    expect(audit.yppEligibility?.exclusionsNote).toMatch(/sampled lower bound/i);
  });

  it('ignores licensedContent=true flags and repeated boilerplate description footers', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCpartner000000000000001',
      handle: '@PartnerStudio',
      title: 'Partner Studio',
      description: 'Original weekly engineering interviews.',
      avatarUrl: 'https://example.com/a.jpg',
      bannerUrl: 'https://example.com/b.jpg',
      subscriberCount: 40_000,
      totalViews: 2_000_000,
      videoCount: 40,
      country: 'US',
      medianViewsLong: 35_000,
      medianViewsShort: null,
      medianVphLong: 250,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const videos: VideoRecord[] = Array.from({ length: 5 }, (_, i) => ({
      ...makeVideo(
        `partner000${i}`,
        `Engineering Deep Dive ${i + 1}: System Design`,
        520 + i * 35,
        i * 7 + 3,
      ),
      description: `Original discussion about distributed caching episode ${i + 1}.\nSubscribe to my clips channel for bonus moments.`,
      licensedContent: true,
      license: 'youtube',
    }));

    const audit = evaluateDemonetizationRisk({
      channel,
      videos,
      thumbnailAnalysis: {
        avgSimilarity: 0.2,
        maxPairSimilarity: 0.35,
        highSimilarityPairsCount: 0,
        comparedCount: 10,
        sampledCount: 5,
        topSimilarPairs: [],
      },
      transcripts: [],
      now,
    });

    const sig9 = audit.signals.find((s) => s.id === 'ai_voice_human_presence')!;
    expect(sig9.evidenceItems?.some((e) => e.label.includes('licensedContent'))).toBe(false);
    expect(sig9.evidenceItems?.some((e) => e.label.includes('clips'))).toBe(false);
    expect(sig9.evidence).not.toMatch(/policy\/license flag/i);
  });

  it('detects Vietnamese YMYL terms with Unicode boundaries and avoids healthy-cadence copy when dates are missing', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCvnymyl000000000000001',
      handle: '@CryptoVN',
      title: 'Kênh Tài Chính',
      description: 'Chia sẻ kiến thức đầu tư cá nhân.',
      avatarUrl: 'https://example.com/a.jpg',
      bannerUrl: 'https://example.com/b.jpg',
      subscriberCount: 12_000,
      totalViews: 400_000,
      videoCount: 20,
      country: 'VN',
      medianViewsLong: 15_000,
      medianViewsShort: null,
      medianVphLong: 100,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const videos: VideoRecord[] = [
      { ...makeVideo('vnymyl0001', 'Đầu tư tiền điện tử cho người mới', 600, 1), publishedAt: null, publishedText: null },
      { ...makeVideo('vnymyl0002', 'Phân tích tiền điện tử tháng này', 620, 2), publishedAt: null, publishedText: null },
      { ...makeVideo('vnymyl0003', 'Rủi ro chứng khoán dài hạn', 580, 3), publishedAt: null, publishedText: null },
    ];

    const audit = evaluateDemonetizationRisk({
      channel,
      videos,
      thumbnailAnalysis: {
        avgSimilarity: null,
        maxPairSimilarity: null,
        highSimilarityPairsCount: 0,
        comparedCount: 0,
        sampledCount: 0,
        topSimilarPairs: [],
      },
      transcripts: [],
      now,
    });

    const sig9 = audit.signals.find((s) => s.id === 'ai_voice_human_presence')!;
    expect(sig9.evidenceItems?.some((e) => e.label.includes('tiền ảo'))).toBe(true);
    const cadenceMove = audit.protectiveMoves.find((m) =>
      m.impactedSignals.includes('upload_velocity'),
    );
    expect(cadenceMove?.action).not.toMatch(/within a healthy creator range/i);
    expect(cadenceMove?.action).toMatch(/could not be measured/i);
  });

  it('excludes Shorts placeholder durations from monotony/diversity and marks undated YPP uploads partial_unverified', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const channel: ChannelSummary = {
      id: 'UCshortsv20000000000001',
      handle: '@ShortsDaily',
      title: 'Shorts Daily',
      description: 'Fast tutorials, comparisons, experiments, and breakdowns.',
      avatarUrl: 'https://example.com/a.jpg',
      bannerUrl: 'https://example.com/b.jpg',
      subscriberCount: 2_000,
      totalViews: 900_000,
      videoCount: 40,
      country: 'US',
      medianViewsLong: null,
      medianViewsShort: 45_000,
      medianVphLong: null,
      fetchedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const titles = [
      'How to Tune Espresso Grinders Fast',
      'iPhone vs Pixel Night Shot Test',
      'I Built a Tiny Desk Lamp in 1 Hour',
      '5 Mistakes Beginners Make With Soldering',
      'Inside Mechanical Keyboard Switches',
      'Why Solid State Batteries Matter Next Year',
    ];
    const shorts: VideoRecord[] = titles.map((t, i) => ({
      ...makeVideo(`shonly0000${i}`, t, 45, i + 1),
      isShort: true,
      durationSeconds: 45,
      publishedAt: null,
      publishedText: null,
    }));

    const audit = evaluateDemonetizationRisk({
      channel,
      videos: shorts,
      thumbnailAnalysis: {
        avgSimilarity: 0.25,
        maxPairSimilarity: 0.4,
        highSimilarityPairsCount: 0,
        comparedCount: 15,
        sampledCount: 6,
        topSimilarPairs: [],
      },
      transcripts: [],
      now,
    });

    const durSig = audit.signals.find((s) => s.id === 'uniform_duration')!;
    const divSig = audit.signals.find((s) => s.id === 'low_format_diversity')!;
    expect(durSig.dataQuality).toBe('insufficient');
    expect(durSig.riskScore).toBe(0);
    expect(divSig.riskScore).toBeLessThan(50);
    expect(audit.yppEligibility?.tier1.eligibleStatus).toBe('partial_unverified');
  });
});
