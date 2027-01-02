import type {
  AdSuitabilityFlag,
  ChannelSummary,
  DemonetizationAdSuitabilitySummary,
  DemonetizationAiReview,
  DemonetizationAuditResult,
  DemonetizationConfidenceSummary,
  DemonetizationProtectiveMove,
  DemonetizationSignalEvidenceItem,
  DemonetizationSignalResult,
  DemonetizationTranscriptOpener,
  DemonetizationVerdict,
  RiskLevel,
  SimilarThumbnailPair,
  TranscriptResult,
  VideoRecord,
  YppEligibilityStatus,
  YppEligibilityTierProgress,
} from '../types.js';
import { evaluateAdSuitabilityRisk } from './ad-suitability.js';
import { sortVideosNewestFirst } from './outlier.js';
import type { ThumbnailSimilaritySummary } from './thumbnail-similarity.js';

export interface EvaluateDemonetizationInput {
  channel: ChannelSummary;
  videos: VideoRecord[];
  thumbnailAnalysis: Omit<ThumbnailSimilaritySummary, 'topSimilarPairs'> & {
    topSimilarPairs?: ThumbnailSimilaritySummary['topSimilarPairs'];
  };
  transcripts: Array<{ videoId: string; transcript: TranscriptResult }>;
  now?: Date;
}

const TITLE_STOPWORDS = new Set([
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
  'it',
  'you',
  'your',
  'my',
  'i',
  'we',
  'how',
  'why',
  'what',
  'when',
  'new',
  'video',
  'của',
  'và',
  'là',
  'cho',
  'với',
  'trong',
  'một',
  'những',
  'các',
  'như',
  'thế',
  'nào',
  'để',
  'từ',
  'về',
  'khi',
  'el',
  'la',
  'los',
  'las',
  'de',
  'del',
  'en',
  'para',
  'por',
  'con',
  'que',
  'le',
  'les',
  'des',
  'du',
  'pour',
  'dans',
  'avec',
  'der',
  'die',
  'das',
  'und',
  'mit',
  'für',
  'von',
]);

export const DEMONETIZATION_BOILERPLATE_OPENERS = [
  "in today's video",
  'without further ado',
  'welcome back to',
  'before we get started',
  'make sure to subscribe',
  'have you ever wondered',
  'in this video we will',
  'let us dive right in',
  "let's dive right in",
  'trong video hôm nay',
  'chào mừng các bạn đã quay trở lại',
  'đừng quên nhấn đăng ký',
  'en el video de hoy',
  "dans la vidéo d'aujourd'hui",
  'im heutigen video',
];

export const DEMONETIZATION_OPINION_MARKERS = [
  // English
  'i think',
  'in my opinion',
  'honestly',
  'personally',
  'my take',
  'i tested',
  'i tried',
  'i disagree',
  'i prefer',
  'i noticed',
  'i realized',
  'i believe',
  'actually think',
  'the problem is',
  'hot take',
  'in my experience',
  'i built',
  'i found',
  'what surprised me',
  'i recommend',
  // Vietnamese
  'theo tôi',
  'mình nghĩ',
  'cá nhân mình',
  'theo mình',
  'thật ra',
  'thực sự thì',
  'mình đã thử',
  'tôi đã thử',
  'mình thấy',
  'theo quan điểm',
  'kinh nghiệm của mình',
  'mình không đồng ý',
  'điểm trừ',
  'đánh giá của mình',
  'cảm nhận của mình',
  // Spanish
  'creo que',
  'en mi opinión',
  'honestamente',
  'personalmente',
  'probé',
  'mi experiencia',
  'no estoy de acuerdo',
  'el problema es',
  'me di cuenta',
  // French
  'je pense',
  'à mon avis',
  'honnêtement',
  'personnellement',
  "j'ai testé",
  "j'ai essayé",
  'mon expérience',
  'je trouve que',
  "le problème c'est",
  // German
  'ich denke',
  'meiner meinung nach',
  'ehrlich gesagt',
  'persönlich',
  'ich habe getestet',
  'ich finde',
  'meine erfahrung',
  'das problem ist',
];

export const DEMONETIZATION_AI_CLICHES = [
  'delve into',
  'ever-evolving',
  'tapestry',
  'in conclusion',
  'game-changer',
  "it's not just",
  'it is not just',
  'embark on a journey',
  'testament to',
  'buckle up',
  'foster innovation',
  'realm of',
  'unlock the secrets',
];

const REUSED_COMPILATION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'compilation', regex: /\bcompilation\b/i },
  { label: 'clips', regex: /\b(?:podcast clips|twitch clips|viral clips|stream clips|clip channel)\b/i },
  { label: 'best moments', regex: /\b(?:best moments|funniest moments|top moments)\b/i },
  { label: 'shorts compilation', regex: /\bshorts?\s+compilation\b/i },
  { label: 'reupload', regex: /\b(?:reupload|re-upload|reup|re-up)\b/i },
  { label: 'reddit stories', regex: /\b(?:reddit stories|askreddit|aita stories)\b/i },
  { label: 'tiktok compilation', regex: /\b(?:tiktok compilation|tiktoks that)\b/i },
  { label: 'tổng hợp', regex: /(?<![\p{L}\p{N}])tổng hợp(?![\p{L}\p{N}])/iu },
  { label: 'cắt ghép', regex: /(?<![\p{L}\p{N}])cắt ghép(?![\p{L}\p{N}])/iu },
];

const YMYL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'crypto', regex: /\b(?:crypto|bitcoin|altcoin|memecoin|web3 trading)\b/i },
  { label: 'stocks/investing', regex: /\b(?:stocks?|investing|trading signals?|get rich|passive income secret)\b/i },
  { label: 'medical/health cure', regex: /\b(?:medical|health cure|miracle cure|cancer cure|detox cure|heal overnight)\b/i },
  { label: 'legal advice', regex: /\b(?:legal advice|lawsuit loophole|sue them)\b/i },
  { label: 'politics', regex: /\b(?:politics|political|election|trump|biden|senate|white house|congress)\b/i },
  { label: 'chứng khoán', regex: /(?<![\p{L}\p{N}])chứng khoán(?![\p{L}\p{N}])/iu },
  { label: 'tiền ảo', regex: /(?<![\p{L}\p{N}])(?:tiền ảo|tiền điện tử)(?![\p{L}\p{N}])/iu },
  { label: 'chữa bệnh', regex: /(?<![\p{L}\p{N}])(?:chữa bệnh|bài thuốc|trị bệnh)(?![\p{L}\p{N}])/iu },
];

const SYNTHETIC_CUE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'text-to-speech / TTS', regex: /\b(?:text to speech|text-to-speech|tts voice|ai voice|elevenlabs|synthetic voice)\b/i },
  { label: 'AI-generated disclosure', regex: /\b(?:made with ai|ai generated|ai-generated|generated by ai|auto-generated|faceless automation)\b/i },
  { label: 'giọng đọc AI', regex: /(?<![\p{L}\p{N}])(?:giọng đọc ai|tạo bằng ai)(?![\p{L}\p{N}])/iu },
];

export function clampRiskScore(n: number): number {
  return Math.round(Math.max(0, Math.min(100, n)));
}

export function riskStatusFromScore(riskScore: number): RiskLevel {
  if (riskScore >= 65) return 'high_risk';
  if (riskScore >= 35) return 'warning';
  return 'safe';
}

export function tokenizeContentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !TITLE_STOPWORDS.has(w));
}

export function computeJaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

const BOILERPLATE_OPENERS = DEMONETIZATION_BOILERPLATE_OPENERS;
const OPINION_MARKERS = DEMONETIZATION_OPINION_MARKERS;
const AI_CLICHES = DEMONETIZATION_AI_CLICHES;
const clampScore = clampRiskScore;
const statusFromScore = riskStatusFromScore;
const tokenizeTitle = tokenizeContentWords;
const jaccardSimilarity = computeJaccardSimilarity;

function extractBigrams(words: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < words.length - 1; i += 1) {
    bigrams.add(`${words[i]} ${words[i + 1]}`);
  }
  return bigrams;
}

function classifyTitleArchetype(title: string): string {
  const t = title.toLowerCase();
  if (
    /^\d+|top \d+|(?<![\p{L}\p{N}])\d+\s*(?:ways|tips|mistakes|reasons|things|facts|steps|rules|tools|cách|mẹo|sai lầm|lý do|điều|bước|bí quyết|loại|thứ)(?![\p{L}\p{N}])/iu.test(
      t,
    )
  ) {
    return 'listicle';
  }
  if (
    /(?<![\p{L}\p{N}])(?:vs\.?|versus|compared|so sánh|đối đầu|hay là|nên chọn)(?![\p{L}\p{N}])/iu.test(
      t,
    )
  ) {
    return 'comparison';
  }
  if (
    /(?<![\p{L}\p{N}])(?:how to|tutorial|guide|step by step|walkthrough|hướng dẫn|cách làm|cách|tự làm|bí quyết|mẹo|làm sao|cómo|comment|wie man)(?![\p{L}\p{N}])/iu.test(
      t,
    )
  ) {
    return 'howto';
  }
  if (
    /(?<![\p{L}\p{N}])(?:i tried|i built|i tested|i spent|i survived|i quit|my |tôi đã|mình đã|thử thách|trải nghiệm|đập hộp|trên tay|review|đánh giá|probé|j'ai testé)(?![\p{L}\p{N}])/iu.test(
      t,
    )
  ) {
    return 'experiment';
  }
  if (
    /(?<![\p{L}\p{N}])(?:inside|behind|history of|breakdown|explained|case study|giải mã|phân tích|câu chuyện|hành trình|bên trong|lịch sử)(?![\p{L}\p{N}])/iu.test(
      t,
    )
  ) {
    return 'case_study';
  }
  if (
    /(?<![\p{L}\p{N}])(?:why|secret|truth|exposed|stop|mistake|ended|dead|tại sao|vì sao|sự thật|bóc phốt|đừng|sai lầm|cảnh báo|ngừng|bí mật|por qué|pourquoi|warum)(?![\p{L}\p{N}])|[?？]/iu.test(
      t,
    )
  ) {
    return 'commentary';
  }
  if (/[:—|]/.test(title) && /\d+/.test(title)) {
    return 'structured_hook';
  }
  return 'narrative';
}

function durationBucket(seconds: number): string {
  if (seconds <= 61) return 'short';
  if (seconds < 360) return 'brief';
  if (seconds < 900) return 'mid';
  return 'deep';
}

function computeLexicalMetrics(text: string): {
  typeTokenRatio: number;
  sentenceLengthCv: number;
  isLikelyNonEnglish: boolean;
} {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 250);
  const uniqueCount = new Set(words).size;
  const typeTokenRatio = words.length > 0 ? uniqueCount / words.length : 0;

  const sentences = text
    .split(/[.!?…\n]+/)
    .map((s) => s.trim().split(/\s+/).filter(Boolean).length)
    .filter((len) => len >= 3);
  let sentenceLengthCv = 0;
  if (sentences.length >= 3) {
    const mean = sentences.reduce((a, b) => a + b, 0) / sentences.length;
    const variance =
      sentences.reduce((a, b) => a + (b - mean) ** 2, 0) / sentences.length;
    sentenceLengthCv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  }

  const nonAsciiChars = (text.match(/[^\x00-\x7F]/g) ?? []).length;
  const isLikelyNonEnglish =
    text.length > 0 && nonAsciiChars / text.length >= 0.04;

  return { typeTokenRatio, sentenceLengthCv, isLikelyNonEnglish };
}

export function detectChannelProfile(
  channel: ChannelSummary,
  allVideos: VideoRecord[],
  analysisPool: VideoRecord[],
  uploadsPerWeek: number | null,
  hasPackagingRepetition: boolean,
): string {
  const shortCount = allVideos.filter((v) => v.isShort).length;
  const shortRatio = allVideos.length > 0 ? shortCount / allVideos.length : 0;
  if (shortRatio >= 0.65) {
    return 'shorts_focused';
  }

  const seriesMatches = analysisPool.filter((v) =>
    /\b(?:part|pt\.?|ep\.?|episode|tập|phần|day|season)\s*#?\d+\b|#\d+\b/i.test(
      v.title,
    ),
  ).length;
  const seriesRatio =
    analysisPool.length > 0 ? seriesMatches / analysisPool.length : 0;

  const combinedMeta = `${channel.title} ${channel.description ?? ''} ${analysisPool
    .slice(0, 8)
    .map((v) => v.title)
    .join(' ')}`;
  const hasNewsOrGamingCues =
    /\b(?:news|daily|gaming|gameplay|walkthrough|playthrough|stream|vod|recap|highlights|tin tức|game|minecraft|valorant|fifa|esports)\b/i.test(
      combinedMeta,
    );

  if (
    uploadsPerWeek !== null &&
    uploadsPerWeek >= 3.8 &&
    (!hasPackagingRepetition || hasNewsOrGamingCues)
  ) {
    return 'daily_news_or_gaming';
  }

  if (seriesRatio >= 0.35) {
    return 'series_format';
  }

  return 'standard_longform';
}

function computeYppEligibility(
  channel: ChannelSummary,
  videos: VideoRecord[],
  now: Date,
): YppEligibilityStatus {
  const subs = channel.subscriberCount;
  const ninetyDaysAgoMs = now.getTime() - 90 * 86_400_000;
  const nowMs = now.getTime();

  let uploadsLast90Days = 0;
  let datedCount = 0;
  let undatedCount = 0;
  let datedShortsViews90d = 0;
  let datedShortsCount90d = 0;
  let hasUndatedShorts = false;

  for (const v of videos) {
    const parsedTs = v.publishedAt ? Date.parse(v.publishedAt) : Number.NaN;
    if (Number.isNaN(parsedTs)) {
      undatedCount += 1;
      if (v.isShort) hasUndatedShorts = true;
      continue;
    }
    datedCount += 1;
    if (parsedTs >= ninetyDaysAgoMs && parsedTs <= nowMs + 86_400_000) {
      uploadsLast90Days += 1;
      if (v.isShort) {
        datedShortsViews90d += Math.max(0, v.viewCount);
        datedShortsCount90d += 1;
      }
    }
  }

  const shortsViews90d =
    datedShortsCount90d > 0
      ? datedShortsViews90d
      : hasUndatedShorts
        ? null
        : datedCount > 0
          ? 0
          : null;

  const makeTier = (
    tier: YppEligibilityTierProgress['tier'],
    label: string,
    subscribersTarget: number,
    uploadsTarget90Days: number,
    longFormWatchHoursTarget: number,
    shortsViewsTarget: number,
  ): YppEligibilityTierProgress => {
    const subscribersPct =
      subs !== null
        ? Math.min(100, Math.round((subs / subscribersTarget) * 100))
        : 0;
    const meetsSubs = subs !== null && subs >= subscribersTarget;
    const meetsUploads =
      uploadsTarget90Days <= 0 || uploadsLast90Days >= uploadsTarget90Days;
    const uploadsUnverified =
      undatedCount > 0 &&
      uploadsTarget90Days > 0 &&
      uploadsLast90Days < uploadsTarget90Days;
    const meetsShorts =
      shortsViews90d !== null && shortsViews90d >= shortsViewsTarget;

    let eligibleStatus: YppEligibilityTierProgress['eligibleStatus'] =
      'in_progress';
    if (meetsSubs && meetsUploads && meetsShorts) {
      eligibleStatus = 'eligible';
    } else if (meetsSubs && (meetsUploads || uploadsUnverified)) {
      eligibleStatus = 'partial_unverified';
    }

    return {
      tier,
      label,
      subscribersCurrent: subs,
      subscribersTarget,
      subscribersPct,
      uploadsLast90Days,
      uploadsTarget90Days,
      longFormWatchHours365d: null,
      longFormWatchHoursTarget,
      shortsViews90d,
      shortsViewsTarget,
      watchTimeSource: 'connect_youtube_required',
      eligibleStatus,
    };
  };

  return {
    tier1: makeTier(
      'tier1_fan_funding',
      'Tier 1 — Fan Funding & Shopping',
      500,
      3,
      3_000,
      3_000_000,
    ),
    tier2: makeTier(
      'tier2_ad_revenue',
      'Tier 2 — Watch Page & Shorts Ad Revenue',
      1_000,
      0,
      4_000,
      10_000_000,
    ),
    exclusionsNote:
      'Valid public watch hours exclude Shorts feed views, private/unlisted/deleted videos, paid ad campaigns (Google Ads), unarchived livestreams, and Stories. Public 90-day upload counts and Shorts views reflect sampled lower bounds from fetched uploads (especially when uploads lack publish dates) — connect YouTube Analytics or check YouTube Studio Earn for exact 365-day watch hours, upload count, and Shorts views.',
    policyFrameworkNote:
      'Assessed alongside YouTube Partner Program (YPP) Monetization Policies, including the July 2025 Inauthentic Content & Reused Content enforcement update.',
  };
}

function buildProtectiveMoves(
  signals: DemonetizationSignalResult[],
  context: {
    detectedProfile: string;
    topThumbPair?: SimilarThumbnailPair;
    topTitlePair?: DemonetizationSignalEvidenceItem;
    policyEvidence?: DemonetizationSignalEvidenceItem;
  },
): DemonetizationProtectiveMove[] {
  const signalMap = new Map(signals.map((s) => [s.id, s]));
  const thumbSig = signalMap.get('repetitive_thumbnails');
  const titleSig = signalMap.get('repetitive_titles');
  const durSig = signalMap.get('uniform_duration');
  const velSig = signalMap.get('upload_velocity');
  const scriptSig = signalMap.get('repetitive_scripts');
  const opinionSig = signalMap.get('lack_of_opinion');
  const formatSig = signalMap.get('low_format_diversity');
  const brandSig = signalMap.get('weak_brand_identity');
  const policySig = signalMap.get('ai_voice_human_presence');

  const moves: Array<DemonetizationProtectiveMove & { score: number }> = [
    {
      priority: 1,
      title: 'Break Visual & Thumbnail Structural Templates',
      action:
        thumbSig && thumbSig.riskScore >= 50 && context.topThumbPair
          ? `Your thumbnails averaged ${thumbSig.metricValue} — notably ${Math.round(context.topThumbPair.similarity * 100)}% overlap between "${context.topThumbPair.videoATitle.slice(0, 48)}" and "${context.topThumbPair.videoBTitle.slice(0, 48)}". Change composition layout, focal subjects, and text placement across consecutive uploads while keeping your brand palette.`
          : thumbSig?.dataQuality === 'insufficient'
            ? 'Thumbnail visual sampling was unavailable; manually review your last 10 uploads in grid view to verify distinct layouts and focal subjects.'
            : `Thumbnails are currently differentiated (${thumbSig?.metricValue ?? 'healthy'}). Keep varying subject framing and composition as you scale formats.`,
      impactedSignals: ['repetitive_thumbnails', 'low_format_diversity'],
      score:
        (thumbSig?.riskScore ?? 0) * 1.2 + (formatSig?.riskScore ?? 0) * 0.4,
    },
    {
      priority: 2,
      title: 'Inject Original Perspective & Distinct Opening Hooks',
      action:
        (opinionSig?.riskScore ?? 0) >= 50 || (scriptSig?.riskScore ?? 0) >= 50
          ? `Transcript audit flagged ${scriptSig?.metricValue ?? 'script repetition'} and ${opinionSig?.metricValue ?? 'low stance density'}. Replace boilerplate openers with a direct personal thesis, lived test results, or community debate in the first 20 seconds.`
          : opinionSig?.dataQuality === 'insufficient'
            ? 'Public captions were unavailable to score scripts. Enable accurate captions/subtitles and open each video with a distinct human point of view so reviewers immediately see original commentary.'
            : `Script voice looks authentic (${opinionSig?.metricValue ?? 'strong stance'}). Continue anchoring intros around original experiments, critiques, and unique hooks.`,
      impactedSignals: ['lack_of_opinion', 'repetitive_scripts'],
      score: (opinionSig?.riskScore ?? 0) + (scriptSig?.riskScore ?? 0),
    },
    {
      priority: 3,
      title: 'Diversify Title Frameworks, Formats & Pacing',
      action:
        (titleSig?.riskScore ?? 0) >= 50 && context.topTitlePair
          ? `Detected repetitive title structure (${titleSig?.metricValue}) including ${context.topTitlePair.detail}. Rotate across 5+ distinct archetypes (experiments, comparisons, breakdowns, critiques, tutorials) instead of repeating the same lead prefix or numbered-part chain.`
          : `For your ${context.detectedProfile.replace(/_/g, ' ')} profile (${formatSig?.metricValue ?? 'formats'}, ${durSig?.metricValue ?? 'runtime'}), keep rotating distinct angles and let topic depth guide runtime naturally.`,
      impactedSignals: [
        'low_format_diversity',
        'repetitive_titles',
        'uniform_duration',
      ],
      score:
        (formatSig?.riskScore ?? 0) +
        (titleSig?.riskScore ?? 0) * 0.85 +
        (durSig?.riskScore ?? 0) * 0.65,
    },
    {
      priority: 4,
      title: 'Strengthen Author Credibility, YMYL & Reused-Content Compliance',
      action:
        (policySig?.riskScore ?? 0) >= 45 && context.policyEvidence
          ? `Policy risk signal triggered (${policySig?.metricValue}): ${context.policyEvidence.detail}. Under YouTube's July 2025 Inauthentic Content & Reused Content rules, add clear author attribution, transformative narration/editing, and proper AI disclosure when synthetic media is used.`
          : (brandSig?.riskScore ?? 0) >= 45
            ? `Brand identity showed gaps (${brandSig?.evidence}). Add a custom @handle, detailed editorial bio, channel banner, and recognizable host/brand identity to build reviewer trust.`
            : 'Maintain strong author transparency, transformative commentary on any third-party clips, and accurate Altered/Synthetic Content disclosure whenever applicable.',
      impactedSignals: ['ai_voice_human_presence', 'weak_brand_identity'],
      score: (policySig?.riskScore ?? 0) + (brandSig?.riskScore ?? 0),
    },
    {
      priority: 5,
      title: 'Match Publishing Cadence to Sustainable Original Craft',
      action:
        velSig?.dataQuality === 'insufficient'
          ? 'Upload cadence could not be measured because fewer than 4 recent uploads had publish dates. Aim for a sustainable 1–3 high-craft uploads/week schedule.'
          : (velSig?.riskScore ?? 0) >= 65
            ? `Cadence (${velSig?.metricValue}) paired with repetitive packaging resembles automated mass production. Dial back to 1–3 higher-craft uploads/week where every video has distinct research, editing, and packaging.`
            : context.detectedProfile === 'daily_news_or_gaming'
              ? `High upload pace (${velSig?.metricValue ?? 'frequent'}) is acceptable for original news/gaming coverage as long as each upload brings fresh commentary, distinct titles, and non-templated thumbnails.`
              : `Current publishing cadence (${velSig?.metricValue ?? 'sustainable'}) is within a healthy creator range—prioritize depth and viewer satisfaction over volume.`,
      impactedSignals: ['upload_velocity'],
      score: velSig?.riskScore ?? 0,
    },
  ];

  return moves
    .sort((a, b) => b.score - a.score)
    .map((m, idx) => ({
      priority: idx + 1,
      title: m.title,
      action: m.action,
      impactedSignals: m.impactedSignals,
    }));
}

export function evaluateDemonetizationRisk(
  input: EvaluateDemonetizationInput,
): DemonetizationAuditResult {
  const now = input.now ?? new Date();
  const sorted = sortVideosNewestFirst(input.videos);
  const longVideos = sorted.filter((v) => !v.isShort);
  const analysisPool = (longVideos.length >= 4 ? longVideos : sorted).slice(
    0,
    25,
  );
  const videoById = new Map(input.videos.map((v) => [v.id, v]));

  const signals: DemonetizationSignalResult[] = [];

  // 1. Repetitive Thumbnails (weight 18)
  const similarThumbnailPairs: SimilarThumbnailPair[] = (
    input.thumbnailAnalysis.topSimilarPairs ?? []
  )
    .slice(0, 5)
    .map((pair) => {
      const vidA = videoById.get(pair.videoAId);
      const vidB = videoById.get(pair.videoBId);
      return {
        videoAId: pair.videoAId,
        videoATitle: vidA?.title ?? pair.videoAId,
        videoAThumbnailUrl:
          vidA?.thumbnailUrl ??
          `https://i.ytimg.com/vi/${pair.videoAId}/hqdefault.jpg`,
        videoBId: pair.videoBId,
        videoBTitle: vidB?.title ?? pair.videoBId,
        videoBThumbnailUrl:
          vidB?.thumbnailUrl ??
          `https://i.ytimg.com/vi/${pair.videoBId}/hqdefault.jpg`,
        similarity: pair.similarity,
      };
    });

  let thumbRiskScore = 0;
  let thumbDataQuality: 'verified' | 'partial' | 'insufficient' = 'insufficient';
  {
    const sim = input.thumbnailAnalysis.avgSimilarity;
    const sampled = input.thumbnailAnalysis.sampledCount;

    if (sampled < 2 || sim === null) {
      thumbDataQuality = 'insufficient';
      thumbRiskScore = 0;
      signals.push({
        id: 'repetitive_thumbnails',
        name: 'Repetitive Thumbnails',
        status: 'safe',
        riskScore: 0,
        weight: 18,
        metricValue: 'Insufficient thumbnails',
        evidence:
          'Fewer than 2 recent thumbnails could be decoded; excluded from weighted risk score.',
        recommendation:
          'Ensure public thumbnails are accessible and vary layout/focal subjects across consecutive uploads.',
        dataSource: 'automated',
        dataQuality: 'insufficient',
        evidenceItems: [],
      });
    } else {
      thumbDataQuality = sampled >= 6 ? 'verified' : 'partial';
      const pct = Math.round(sim * 100);
      let score: number;
      if (sim >= 0.78) {
        score = Math.min(96, 86 + (sim - 0.78) * 60);
      } else if (sim >= 0.68) {
        score = 50 + ((sim - 0.68) / 0.1) * 20;
      } else {
        score = Math.max(8, (sim - 0.35) * 85);
      }

      thumbRiskScore = clampScore(score);
      const evidenceItems: DemonetizationSignalEvidenceItem[] =
        similarThumbnailPairs.map((pair) => ({
          label: `${Math.round(pair.similarity * 100)}% visual overlap`,
          detail: `"${pair.videoATitle}" ↔ "${pair.videoBTitle}"`,
          videoIds: [pair.videoAId, pair.videoBId],
        }));

      signals.push({
        id: 'repetitive_thumbnails',
        name: 'Repetitive Thumbnails',
        status: statusFromScore(thumbRiskScore),
        riskScore: thumbRiskScore,
        weight: 18,
        metricValue: `${pct}% structural similarity`,
        evidence: `Analyzed ${sampled} thumbnails across ${input.thumbnailAnalysis.comparedCount} pairs (structure-weighted dHash + color): avg similarity ${pct}%, high-similarity pairs (>=78%): ${input.thumbnailAnalysis.highSimilarityPairsCount}.`,
        recommendation:
          'Vary focal subjects, layout structure, and visual composition across consecutive uploads so thumbnails do not read as an automated template (consistent brand colors alone are safe).',
        dataSource: 'automated',
        dataQuality: thumbDataQuality,
        evidenceItems,
      });
    }
  }

  // 2. Repetitive Title Formulas (weight 14)
  let titleRiskScore = 0;
  let avgTitleJaccard = 0;
  let topTitleCollisionItem: DemonetizationSignalEvidenceItem | undefined;
  {
    const titleVideos = analysisPool.slice(0, 20);
    const tokenizedList = titleVideos.map((v) => ({
      video: v,
      words: tokenizeTitle(v.title),
    }));
    const tokenSets = tokenizedList.map((item) => new Set(item.words));
    const bigramSets = tokenizedList.map((item) => extractBigrams(item.words));

    if (titleVideos.length < 3) {
      signals.push({
        id: 'repetitive_titles',
        name: 'Repetitive Title Formulas',
        status: 'safe',
        riskScore: 0,
        weight: 14,
        metricValue: 'Insufficient titles',
        evidence:
          'Fewer than 3 titles available to evaluate formula repetition; excluded from weighted risk score.',
        recommendation:
          'Publish varied title archetypes as your catalog grows.',
        dataSource: 'automated',
        dataQuality: 'insufficient',
        evidenceItems: [],
      });
    } else {
      let jaccardSum = 0;
      let bigramSum = 0;
      let pairs = 0;
      const collidingPairs: Array<{
        videoA: VideoRecord;
        videoB: VideoRecord;
        score: number;
      }> = [];

      for (let i = 0; i < tokenSets.length; i += 1) {
        for (let j = i + 1; j < tokenSets.length; j += 1) {
          const tokSim = jaccardSimilarity(tokenSets[i]!, tokenSets[j]!);
          const biSim = jaccardSimilarity(bigramSets[i]!, bigramSets[j]!);
          jaccardSum += tokSim;
          bigramSum += biSim;
          pairs += 1;
          const pairScore = 0.55 * tokSim + 0.45 * biSim;
          if (pairScore >= 0.32) {
            collidingPairs.push({
              videoA: titleVideos[i]!,
              videoB: titleVideos[j]!,
              score: pairScore,
            });
          }
        }
      }

      avgTitleJaccard = pairs > 0 ? jaccardSum / pairs : 0;
      const avgBigramJaccard = pairs > 0 ? bigramSum / pairs : 0;

      // Separate healthy top-1 niche anchor noun from structural template repetition
      const keywordCounts = new Map<string, number>();
      const prefix2Counts = new Map<string, number>();
      const prefix3Counts = new Map<string, number>();
      let partChainCount = 0;

      for (const item of tokenizedList) {
        const unique = new Set(item.words);
        for (const w of unique) {
          keywordCounts.set(w, (keywordCounts.get(w) ?? 0) + 1);
        }
        if (item.words.length >= 2) {
          const p2 = `${item.words[0]} ${item.words[1]}`;
          prefix2Counts.set(p2, (prefix2Counts.get(p2) ?? 0) + 1);
        }
        if (item.words.length >= 3) {
          const p3 = `${item.words[0]} ${item.words[1]} ${item.words[2]}`;
          prefix3Counts.set(p3, (prefix3Counts.get(p3) ?? 0) + 1);
        }
        if (
          /\b(?:part|pt\.?|ep\.?|episode|tập|phần)\s*#?\d+\b/i.test(
            item.video.title,
          )
        ) {
          partChainCount += 1;
        }
      }

      const sortedKeywords = [...keywordCounts.entries()].sort(
        (a, b) => b[1] - a[1],
      );
      const nicheAnchorWord = sortedKeywords[0]?.[0] ?? null;
      const topPrefix2Entry = [...prefix2Counts.entries()].sort(
        (a, b) => b[1] - a[1],
      )[0];
      const topPrefix3Entry = [...prefix3Counts.entries()].sort(
        (a, b) => b[1] - a[1],
      )[0];

      const prefix2DomRatio =
        (topPrefix2Entry?.[1] ?? 0) / titleVideos.length;
      const prefix3DomRatio =
        (topPrefix3Entry?.[1] ?? 0) / titleVideos.length;
      const partChainRatio = partChainCount / titleVideos.length;

      let rawTitleScore =
        avgTitleJaccard * 95 +
        avgBigramJaccard * 115 +
        prefix2DomRatio * 48 +
        prefix3DomRatio * 45 +
        (partChainRatio >= 0.4 && prefix2DomRatio >= 0.35 ? 25 : 0);

      if (prefix2DomRatio >= 0.5 && avgBigramJaccard >= 0.25) {
        rawTitleScore = Math.max(rawTitleScore, 78);
      }
      if (avgTitleJaccard >= 0.45 && avgBigramJaccard >= 0.3) {
        rawTitleScore = Math.max(rawTitleScore, 80);
      }

      titleRiskScore = clampScore(rawTitleScore);

      const topCollisions = collidingPairs
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
      const evidenceItems: DemonetizationSignalEvidenceItem[] =
        topCollisions.map((c) => ({
          label: `${Math.round(c.score * 100)}% template match`,
          detail: `"${c.videoA.title}" ↔ "${c.videoB.title}"`,
          videoIds: [c.videoA.id, c.videoB.id],
        }));

      if (topPrefix2Entry && topPrefix2Entry[1] >= 3) {
        evidenceItems.push({
          label: 'Repeated opening phrase',
          detail: `Prefix "${topPrefix2Entry[0]}..." appears in ${topPrefix2Entry[1]}/${titleVideos.length} titles`,
        });
      }
      if (partChainCount >= 4) {
        evidenceItems.push({
          label: 'Numbered part chain',
          detail: `${partChainCount}/${titleVideos.length} titles use sequential Part/Episode numbering`,
        });
      }
      topTitleCollisionItem = evidenceItems[0];

      signals.push({
        id: 'repetitive_titles',
        name: 'Repetitive Title Formulas',
        status: statusFromScore(titleRiskScore),
        riskScore: titleRiskScore,
        weight: 14,
        metricValue: `${Math.round(avgBigramJaccard * 100)}% phrase overlap · ${Math.round(prefix2DomRatio * 100)}% prefix lock`,
        evidence: `Across ${titleVideos.length} recent titles, structural phrase (bigram) overlap is ${Math.round(avgBigramJaccard * 100)}% and top 2-word prefix repeats in ${topPrefix2Entry?.[1] ?? 0}/${titleVideos.length} titles${nicheAnchorWord ? ` (healthy single niche anchor "${nicheAnchorWord}" separated from template scoring)` : ''}.`,
        recommendation:
          'Rotate between multiple title archetypes (question, comparison, experiment, contrarian take) instead of repeating the same lead phrase or numbered-part template.',
        dataSource: 'automated',
        dataQuality: titleVideos.length >= 8 ? 'verified' : 'partial',
        evidenceItems,
      });
    }
  }

  const hasPackagingRepetition =
    (thumbRiskScore >= 55 && thumbDataQuality !== 'insufficient') ||
    titleRiskScore >= 55;

  // 3. Uniform Video Length (weight 10) — exclude Shorts since InnerTube assigns a 45s placeholder
  let durationCv: number | null = null;
  {
    const isShortsOnlyPool =
      analysisPool.length > 0 && analysisPool.every((v) => v.isShort);
    const timedVideos = analysisPool.filter(
      (v) => !v.isShort && v.durationSeconds > 0,
    );
    const durations = timedVideos.map((v) => v.durationSeconds);

    if (durations.length < 4) {
      signals.push({
        id: 'uniform_duration',
        name: 'Uniform Video Length',
        status: 'safe',
        riskScore: 0,
        weight: 10,
        metricValue: isShortsOnlyPool
          ? 'Shorts catalog (duration N/A)'
          : 'Insufficient duration data',
        evidence: isShortsOnlyPool
          ? 'Shorts-only catalog — InnerTube Shorts durations are placeholders and Shorts are inherently short-form; excluded from weighted risk score.'
          : 'Fewer than 4 long-form videos with known duration; excluded from weighted risk score.',
        recommendation:
          'Let topic depth dictate video length naturally across uploads.',
        dataSource: 'automated',
        dataQuality: 'insufficient',
        evidenceItems: [],
      });
    } else {
      const mean = durations.reduce((s, d) => s + d, 0) / durations.length;
      const variance =
        durations.reduce((s, d) => s + (d - mean) ** 2, 0) / durations.length;
      const std = Math.sqrt(variance);
      const cv = mean > 0 ? std / mean : 0;
      durationCv = cv;

      let finalScore: number;
      let nuanceNote = '';
      if (cv < 0.14) {
        if (hasPackagingRepetition) {
          finalScore = 84;
          nuanceNote =
            ' Tight runtime monotony coincides with repetitive titles/thumbnails, elevating mass-production risk.';
        } else {
          finalScore = 40;
          nuanceNote =
            ' Tightly disciplined runtime on its own is capped at caution because titles and thumbnails remain diverse.';
        }
      } else if (cv < 0.24) {
        finalScore = hasPackagingRepetition ? 52 : 28;
      } else {
        finalScore = Math.max(8, 28 - (cv - 0.24) * 50);
      }

      const clamped = clampScore(finalScore);
      const minMin = Math.round(Math.min(...durations) / 60);
      const maxMin = Math.round(Math.max(...durations) / 60);
      const sortedByDur = [...timedVideos].sort(
        (a, b) => a.durationSeconds - b.durationSeconds,
      );
      const shortest = sortedByDur[0]!;
      const longest = sortedByDur[sortedByDur.length - 1]!;
      const evidenceItems: DemonetizationSignalEvidenceItem[] =
        cv < 0.24
          ? [
              {
                label: 'Narrow runtime spread',
                detail: `Shortest: "${shortest.title}" (${Math.round(shortest.durationSeconds / 60)}m) · Longest: "${longest.title}" (${Math.round(longest.durationSeconds / 60)}m)`,
                videoIds: [shortest.id, longest.id],
              },
            ]
          : [];

      signals.push({
        id: 'uniform_duration',
        name: 'Uniform Video Length',
        status: statusFromScore(clamped),
        riskScore: clamped,
        weight: 10,
        metricValue: `CV ${(cv * 100).toFixed(0)}% (avg ${Math.round(mean / 60)}m)`,
        evidence: `Durations across ${durations.length} uploads span ${minMin}m–${maxMin}m (Coefficient of Variation: ${(cv * 100).toFixed(1)}%).${nuanceNote}`,
        recommendation:
          cv < 0.14 && !hasPackagingRepetition
            ? 'Disciplined target runtimes are fine when content is original; occasionally mix in shorter or deeper-dive formats to reinforce natural editorial variety.'
            : 'Let topic depth dictate runtime naturally—mix tighter 6–9 minute edits with deeper 15–25 minute breakdowns instead of locking every video to one length.',
        dataSource: 'automated',
        dataQuality: durations.length >= 8 ? 'verified' : 'partial',
        evidenceItems,
      });
    }
  }

  // 4. Upload Velocity / Factory Cadence (weight 10)
  let computedUploadsPerWeek: number | null = null;
  {
    const dated = analysisPool
      .map((v) => (v.publishedAt ? Date.parse(v.publishedAt) : Number.NaN))
      .filter((ts) => !Number.isNaN(ts))
      .sort((a, b) => b - a);

    if (dated.length < 4) {
      signals.push({
        id: 'upload_velocity',
        name: 'Upload Velocity / Factory Cadence',
        status: 'safe',
        riskScore: 0,
        weight: 10,
        metricValue: 'Date spread unavailable',
        evidence:
          'Insufficient upload timestamps to calculate weekly pace; excluded from weighted risk score.',
        recommendation:
          'Maintain a sustainable publishing cadence where every upload delivers fresh editorial value.',
        dataSource: 'automated',
        dataQuality: 'insufficient',
        evidenceItems: [],
      });
    } else {
      const newest = dated[0]!;
      const oldest = dated[dated.length - 1]!;
      const spanWeeks = Math.max(
        1,
        (Math.max(newest, now.getTime()) - oldest) / (7 * 86_400_000),
      );
      const uploadsPerWeek = dated.length / spanWeeks;
      computedUploadsPerWeek = uploadsPerWeek;

      const shortGenericFactory =
        durationCv !== null &&
        durationCv < 0.14 &&
        (!input.channel.description || input.channel.description.trim().length < 50);

      let finalScore: number;
      let cadenceNote = '';
      if (uploadsPerWeek >= 5.5) {
        if (hasPackagingRepetition || shortGenericFactory) {
          finalScore = 88;
          cadenceNote =
            ' Daily-plus velocity combined with templated packaging strongly resembles automated factory output.';
        } else {
          finalScore = 44;
          cadenceNote =
            ' Capped at moderate caution because titles & thumbnails remain diverse — high-cadence news, gaming, and daily commentary channels remain YPP-safe when original.';
        }
      } else if (uploadsPerWeek >= 3.6) {
        finalScore = hasPackagingRepetition ? 56 : 30;
      } else {
        finalScore = Math.max(10, uploadsPerWeek * 9);
      }

      const clamped = clampScore(finalScore);
      signals.push({
        id: 'upload_velocity',
        name: 'Upload Velocity / Factory Cadence',
        status: statusFromScore(clamped),
        riskScore: clamped,
        weight: 10,
        metricValue: `${uploadsPerWeek.toFixed(1)} uploads/week`,
        evidence: `${dated.length} videos published over ~${spanWeeks.toFixed(1)} weeks (${uploadsPerWeek.toFixed(1)}/week).${cadenceNote}`,
        recommendation:
          uploadsPerWeek >= 5.5 && !hasPackagingRepetition
            ? 'Daily news, gaming, or commentary cadence is safe if each upload offers distinct original reporting or gameplay — avoid reusing intro scripts or thumbnail templates.'
            : 'Avoid daily automated uploads (5–7+/week) paired with templated packaging. Focus on 1–3 higher-craft uploads per week so each video delivers distinct quality.',
        dataSource: 'automated',
        dataQuality: dated.length >= 8 ? 'verified' : 'partial',
        evidenceItems: [],
      });
    }
  }

  const detectedChannelProfile = detectChannelProfile(
    input.channel,
    sorted,
    analysisPool,
    computedUploadsPerWeek,
    hasPackagingRepetition,
  );

  // 5. Repetitive Scripts & Opening Hooks (weight 14)
  const availableTranscripts = input.transcripts.filter(
    (t) => t.transcript.available && t.transcript.fullText.length > 80,
  );

  {
    if (availableTranscripts.length < 2) {
      signals.push({
        id: 'repetitive_scripts',
        name: 'Repetitive Scripts & Opening Hooks',
        status: 'safe',
        riskScore: 0,
        weight: 14,
        metricValue: 'Insufficient transcripts',
        evidence:
          'Fewer than 2 public transcripts available; excluded from weighted risk score so missing captions never penalize your channel.',
        recommendation:
          'Vary your opening hooks and narrative structures across videos, and publish clean captions so script originality can be verified.',
        dataSource: 'automated',
        dataQuality: 'insufficient',
        evidenceItems: [],
      });
    } else {
      const openerSets = availableTranscripts.map((t) => {
        const words = t.transcript.fullText
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 50);
        return new Set(words);
      });

      let simSum = 0;
      let pairs = 0;
      const scriptEvidence: DemonetizationSignalEvidenceItem[] = [];
      for (let i = 0; i < openerSets.length; i += 1) {
        for (let j = i + 1; j < openerSets.length; j += 1) {
          const sim = jaccardSimilarity(openerSets[i]!, openerSets[j]!);
          simSum += sim;
          pairs += 1;
          if (sim >= 0.4 && scriptEvidence.length < 3) {
            const vA = videoById.get(availableTranscripts[i]!.videoId);
            const vB = videoById.get(availableTranscripts[j]!.videoId);
            scriptEvidence.push({
              label: `${Math.round(sim * 100)}% opener overlap`,
              detail: `"${vA?.title ?? availableTranscripts[i]!.videoId}" ↔ "${vB?.title ?? availableTranscripts[j]!.videoId}"`,
              videoIds: [
                availableTranscripts[i]!.videoId,
                availableTranscripts[j]!.videoId,
              ],
            });
          }
        }
      }
      const avgOpenerSim = pairs > 0 ? simSum / pairs : 0;

      let boilerplateHits = 0;
      for (const item of availableTranscripts) {
        const lower = item.transcript.fullText.slice(0, 1200).toLowerCase();
        const matchedPhrase = BOILERPLATE_OPENERS.find((phrase) =>
          lower.includes(phrase),
        );
        if (matchedPhrase) {
          boilerplateHits += 1;
          if (scriptEvidence.length < 5) {
            const vid = videoById.get(item.videoId);
            scriptEvidence.push({
              label: 'Boilerplate opener',
              detail: `"${vid?.title ?? item.videoId}" opens with "${matchedPhrase}"`,
              videoIds: [item.videoId],
            });
          }
        }
      }
      const boilerRatio = boilerplateHits / availableTranscripts.length;

      let autoScore = avgOpenerSim * 150 + boilerRatio * 35;
      if (avgOpenerSim >= 0.45) autoScore = Math.max(autoScore, 80);

      const clamped = clampScore(autoScore);
      signals.push({
        id: 'repetitive_scripts',
        name: 'Repetitive Scripts & Opening Hooks',
        status: statusFromScore(clamped),
        riskScore: clamped,
        weight: 14,
        metricValue: `${Math.round(avgOpenerSim * 100)}% opener overlap`,
        evidence: `Sampled ${availableTranscripts.length} transcripts: opening-50-word overlap is ${Math.round(avgOpenerSim * 100)}% with ${boilerplateHits} boilerplate intros.`,
        recommendation:
          'Vary your opening hooks and narrative frameworks across videos instead of reusing identical intro templates or one-shot AI prompts.',
        dataSource: 'automated',
        dataQuality: availableTranscripts.length >= 4 ? 'verified' : 'partial',
        evidenceItems: scriptEvidence,
      });
    }
  }

  // 6. Lack of Author Opinion / AI Cliché Tone (weight 12)
  let totalTranscriptCliches = 0;
  const clicheVideoMatches: Array<{ videoId: string; title: string; count: number }> = [];
  {
    if (availableTranscripts.length < 1) {
      signals.push({
        id: 'lack_of_opinion',
        name: 'Lack of Author Opinion / AI Tone',
        status: 'safe',
        riskScore: 0,
        weight: 12,
        metricValue: 'No transcripts available',
        evidence:
          'No public transcripts available to measure opinion stance or phrasing diversity; excluded from weighted risk score.',
        recommendation:
          'Anchor scripts around a distinct point of view, personal tests, and concrete critiques rather than neutral summaries.',
        dataSource: 'automated',
        dataQuality: 'insufficient',
        evidenceItems: [],
      });
    } else {
      let opinionHits = 0;
      let clicheHits = 0;
      let ttrSum = 0;
      let sentenceCvSum = 0;
      let nonEnglishCount = 0;
      const opinionEvidence: DemonetizationSignalEvidenceItem[] = [];

      for (const item of availableTranscripts) {
        const lower = item.transcript.fullText.toLowerCase();
        for (const m of OPINION_MARKERS) {
          if (lower.includes(m)) opinionHits += 1;
        }
        let videoCliches = 0;
        const matchedCliches: string[] = [];
        for (const c of AI_CLICHES) {
          if (lower.includes(c)) {
            clicheHits += 1;
            videoCliches += 1;
            matchedCliches.push(c);
          }
        }
        if (videoCliches > 0) {
          const vid = videoById.get(item.videoId);
          clicheVideoMatches.push({
            videoId: item.videoId,
            title: vid?.title ?? item.videoId,
            count: videoCliches,
          });
          if (opinionEvidence.length < 4) {
            opinionEvidence.push({
              label: `${videoCliches} AI cliché${videoCliches > 1 ? 's' : ''}`,
              detail: `"${vid?.title ?? item.videoId}": ${matchedCliches.slice(0, 3).join(', ')}`,
              videoIds: [item.videoId],
            });
          }
        }

        const lex = computeLexicalMetrics(item.transcript.fullText);
        ttrSum += lex.typeTokenRatio;
        sentenceCvSum += lex.sentenceLengthCv;
        const lang = (item.transcript.language ?? '').toLowerCase();
        if (lex.isLikelyNonEnglish || (lang && !lang.startsWith('en'))) {
          nonEnglishCount += 1;
        }
      }

      totalTranscriptCliches = clicheHits;
      const avgOpinion = opinionHits / availableTranscripts.length;
      const avgCliche = clicheHits / availableTranscripts.length;
      const avgTtr = ttrSum / availableTranscripts.length;
      const avgSentenceCv = sentenceCvSum / availableTranscripts.length;
      const mostlyNonEnglish = nonEnglishCount >= availableTranscripts.length / 2;

      // Natural lexical diversity & varied sentence rhythm credit (protects non-English & analytical creators)
      const lexicalCredit =
        avgCliche === 0
          ? Math.min(
              mostlyNonEnglish ? 28 : 16,
              Math.max(0, (avgTtr - 0.42) * 55) +
                Math.min(8, avgSentenceCv * 15),
            )
          : 0;

      const rawScore =
        60 -
        Math.min(46, avgOpinion * 18) -
        lexicalCredit +
        Math.min(40, avgCliche * 20);

      const clamped = clampScore(rawScore);
      signals.push({
        id: 'lack_of_opinion',
        name: 'Lack of Author Opinion / AI Tone',
        status: statusFromScore(clamped),
        riskScore: clamped,
        weight: 12,
        metricValue: `${avgOpinion.toFixed(1)} stance cues · ${Math.round(avgTtr * 100)}% lexical diversity`,
        evidence: `Across ${availableTranscripts.length} transcripts, detected ${opinionHits} multilingual stance/opinion markers, ${clicheHits} AI cliché phrases, and ${Math.round(avgTtr * 100)}% unique-word lexical diversity.`,
        recommendation:
          'Anchor scripts around a distinct point of view, community debates (Reddit/comments), and specific critiques rather than neutral Wikipedia-style summaries.',
        dataSource: 'automated',
        dataQuality: availableTranscripts.length >= 4 ? 'verified' : 'partial',
        evidenceItems: opinionEvidence,
      });
    }
  }

  // 7. Low Format Diversity (weight 8)
  {
    const isShortsOnlyPool =
      analysisPool.length > 0 && analysisPool.every((v) => v.isShort);
    const buckets = new Set<string>();
    const archetypes = new Set<string>();
    const allTitleTokens: string[] = [];

    for (const v of analysisPool) {
      const arch = classifyTitleArchetype(v.title);
      archetypes.add(arch);
      if (isShortsOnlyPool) {
        buckets.add(arch);
      } else {
        const dur = durationBucket(v.durationSeconds);
        buckets.add(`${arch}:${dur}`);
      }
      allTitleTokens.push(...tokenizeTitle(v.title));
    }

    const uniqueTitleTokens = new Set(allTitleTokens).size;
    const titleLexicalDiversity =
      allTitleTokens.length > 0 ? uniqueTitleTokens / allTitleTokens.length : 0;

    let score = 20;
    if (isShortsOnlyPool) {
      if (archetypes.size <= 1) {
        score = 72;
      } else if (archetypes.size === 2) {
        score = 42;
      } else if (archetypes.size === 3) {
        score = 24;
      } else {
        score = 12;
      }
    } else if (buckets.size <= 2) {
      score = 84;
    } else if (buckets.size === 3) {
      score = 50;
    } else if (buckets.size === 4) {
      score = 28;
    } else {
      score = 12;
    }

    // Protect non-English or essay channels whose titles cover genuinely diverse topics even if regex archetypes collapse
    if (
      analysisPool.length >= 5 &&
      titleLexicalDiversity >= 0.62 &&
      avgTitleJaccard < 0.16 &&
      score > 30
    ) {
      score = Math.min(score, titleLexicalDiversity >= 0.7 ? 24 : 34);
    }

    const clamped = clampScore(score);
    signals.push({
      id: 'low_format_diversity',
      name: 'Low Format Diversity',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 8,
      metricValue: isShortsOnlyPool
        ? `${archetypes.size} Shorts archetypes · ${Math.round(titleLexicalDiversity * 100)}% topic variety`
        : `${buckets.size} format buckets · ${Math.round(titleLexicalDiversity * 100)}% topic variety`,
      evidence: isShortsOnlyPool
        ? `Observed ${archetypes.size} unique title archetypes across ${analysisPool.length} Shorts (duration buckets omitted because Shorts durations are placeholders) with ${Math.round(titleLexicalDiversity * 100)}% unique title vocabulary.`
        : `Observed ${buckets.size} unique title-archetype × runtime combinations (${archetypes.size} archetypes) with ${Math.round(titleLexicalDiversity * 100)}% unique title vocabulary across ${analysisPool.length} uploads.`,
      recommendation:
        'Expand into 5–10 recurring formats (case studies, comparisons, experiments, deep dives, tutorials) so the channel is not flagged as single-template mass output.',
      dataSource: 'automated',
      dataQuality: analysisPool.length >= 6 ? 'verified' : 'partial',
      evidenceItems: [],
    });
  }

  // 8. Weak Brand Identity (weight 7)
  let brandWeaknessCount = 0;
  {
    let risk = 15;
    const issues: string[] = [];
    if (!input.channel.handle) {
      risk += 18;
      issues.push('no @handle');
    }
    if (
      !input.channel.description ||
      input.channel.description.trim().length < 60
    ) {
      risk += 22;
      issues.push('thin/empty channel bio');
    }
    if (!input.channel.bannerUrl) {
      risk += 15;
      issues.push('no channel banner');
    }
    if (
      /\b(?:top 10|daily facts|ai news|shorts hub|clips|facts daily|motivation daily|tổng hợp|tin tức 24h)\b/i.test(
        input.channel.title,
      )
    ) {
      risk += 25;
      issues.push('generic keyword-stuffed channel name');
    }

    brandWeaknessCount = issues.length;
    const clamped = clampScore(risk);
    signals.push({
      id: 'weak_brand_identity',
      name: 'Weak Brand / Persona Identity',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 7,
      metricValue:
        issues.length === 0 ? 'Strong brand signals' : `${issues.length} gaps`,
      evidence:
        issues.length === 0
          ? 'Channel shows custom handle, rich bio, banner branding, and distinct identity.'
          : `Detected brand weaknesses: ${issues.join(', ')}.`,
      recommendation:
        'Build a recognizable host persona, character/mascot, custom channel banner, and clear editorial voice in your channel description.',
      dataSource: 'automated',
      dataQuality: 'verified',
      evidenceItems: issues.map((issue) => ({
        label: 'Brand gap',
        detail: issue,
      })),
    });
  }

  // 9. Reused Content, YMYL & Synthetic Risk (weight 7) — Empirical metadata, Data API v3 & transcript scoring
  let topPolicyEvidenceItem: DemonetizationSignalEvidenceItem | undefined;
  {
    const reusedHits: Array<{ video: VideoRecord; cue: string }> = [];
    const ymylHits: Array<{ video: VideoRecord; cue: string }> = [];
    const syntheticHits: Array<{ video: VideoRecord; cue: string }> = [];
    const dataApiHits: Array<{ video: VideoRecord; cue: string }> = [];
    const apiYmylRegex =
      /\b(?:finance|investment|investing|cryptocurrency|bitcoin|health|medicine|politics|law|legal|government)\b/i;

    const videosWithDesc = analysisPool.filter((v) =>
      Boolean(v.description?.trim()),
    );
    const boilerplateLines = new Set<string>();
    if (videosWithDesc.length >= 3) {
      const lineFreq = new Map<string, number>();
      for (const v of videosWithDesc) {
        const seenInVideo = new Set<string>();
        for (const rawLine of (v.description ?? '').split(/\r?\n/)) {
          const norm = rawLine.trim().toLowerCase().replace(/\s+/g, ' ');
          if (norm.length >= 8 && !seenInVideo.has(norm)) {
            seenInVideo.add(norm);
            lineFreq.set(norm, (lineFreq.get(norm) ?? 0) + 1);
          }
        }
      }
      const threshold = Math.ceil(videosWithDesc.length * 0.6);
      for (const [line, count] of lineFreq.entries()) {
        if (count >= threshold) {
          boilerplateLines.add(line);
        }
      }
    }

    for (const v of analysisPool) {
      const cleanedDesc = (v.description ?? '')
        .split(/\r?\n/)
        .filter((rawLine) => {
          const norm = rawLine.trim().toLowerCase().replace(/\s+/g, ' ');
          return !boilerplateLines.has(norm);
        })
        .join('\n');
      const text = `${v.title} ${cleanedDesc}`;
      for (const p of REUSED_COMPILATION_PATTERNS) {
        if (p.regex.test(text)) {
          reusedHits.push({ video: v, cue: p.label });
          break;
        }
      }
      let videoYmylCue: string | null = null;
      for (const p of YMYL_PATTERNS) {
        if (p.regex.test(text)) {
          videoYmylCue = p.label;
          break;
        }
      }
      if (!videoYmylCue && Array.isArray(v.topicCategories)) {
        const matchedCat = v.topicCategories.find((cat) => apiYmylRegex.test(cat));
        if (matchedCat) videoYmylCue = `API topic: ${matchedCat}`;
      }
      if (videoYmylCue) {
        ymylHits.push({ video: v, cue: videoYmylCue });
      }
      for (const p of SYNTHETIC_CUE_PATTERNS) {
        if (p.regex.test(text)) {
          syntheticHits.push({ video: v, cue: p.label });
          break;
        }
      }
      if (v.ageRestricted === true) {
        dataApiHits.push({ video: v, cue: 'Age-restricted (18+)' });
      } else if (v.madeForKids === true) {
        dataApiHits.push({ video: v, cue: 'Made for Kids (reduced RPM)' });
      }
      if (v.license === 'creativeCommon') {
        dataApiHits.push({ video: v, cue: 'Creative Commons license' });
      }
    }

    const channelText = `${input.channel.title} ${input.channel.description ?? ''}`;
    const channelReusedCue = REUSED_COMPILATION_PATTERNS.find((p) =>
      p.regex.test(channelText),
    );
    const channelYmylCue =
      YMYL_PATTERNS.find((p) => p.regex.test(channelText)) ??
      (input.channel.topicCategories?.some((c) => apiYmylRegex.test(c))
        ? { label: 'Data API YMYL channel topic', regex: apiYmylRegex }
        : undefined);
    const channelSyntheticCue = SYNTHETIC_CUE_PATTERNS.find((p) =>
      p.regex.test(channelText),
    );
    const hasAgeRestrictedApi = dataApiHits.some((h) => h.cue.startsWith('Age-restricted'));
    const hasMadeForKidsApi =
      input.channel.madeForKids === true ||
      dataApiHits.some((h) => h.cue.startsWith('Made for Kids'));
    const hasCcApi = dataApiHits.some((h) => h.cue.startsWith('Creative Commons'));

    const lowAuthorTransparency = brandWeaknessCount >= 2;
    const poolSize = Math.max(1, analysisPool.length);
    const reusedRatio = reusedHits.length / poolSize;
    const ymylRatio = ymylHits.length / poolSize;
    const syntheticRatio = syntheticHits.length / poolSize;

    // Empirical risk composition (zero circular math from Signal #6 / #8 scores!)
    let empiricalRisk = 10;

    // Reused/compilation risk
    if (reusedHits.length > 0 || channelReusedCue) {
      empiricalRisk += Math.min(
        48,
        reusedRatio * 65 + (channelReusedCue ? 18 : 0) + (reusedHits.length >= 2 ? 12 : 6),
      );
    }

    // YMYL sensitive topic risk (amplified when author/brand transparency is weak per July 2025 policy)
    if (ymylHits.length > 0 || channelYmylCue) {
      const ymylBase =
        ymylRatio * 42 + (channelYmylCue ? 12 : 0) + (ymylHits.length >= 3 ? 10 : 4);
      empiricalRisk += lowAuthorTransparency
        ? Math.min(44, ymylBase * 1.15)
        : Math.min(18, ymylBase * 0.45);
    }

    // Synthetic / TTS / AI cliché boilerplate risk
    const avgClichesPerTranscript =
      availableTranscripts.length > 0
        ? totalTranscriptCliches / availableTranscripts.length
        : 0;
    if (syntheticHits.length > 0 || channelSyntheticCue) {
      empiricalRisk += Math.min(
        35,
        syntheticRatio * 55 + (channelSyntheticCue ? 15 : 0) + 10,
      );
    }
    if (avgClichesPerTranscript >= 2) {
      empiricalRisk += Math.min(34, avgClichesPerTranscript * 8);
    }

    if (hasAgeRestrictedApi) empiricalRisk += 22;
    if (hasMadeForKidsApi) empiricalRisk += 10;
    if (hasCcApi) empiricalRisk += 10;

    const clamped = clampScore(empiricalRisk);
    const evidenceItems: DemonetizationSignalEvidenceItem[] = [];

    for (const hit of reusedHits.slice(0, 3)) {
      evidenceItems.push({
        label: `Reused/compilation cue (${hit.cue})`,
        detail: `"${hit.video.title}"`,
        videoIds: [hit.video.id],
      });
    }
    for (const hit of ymylHits.slice(0, 3)) {
      evidenceItems.push({
        label: `YMYL topic (${hit.cue})${lowAuthorTransparency ? ' + low author transparency' : ''}`,
        detail: `"${hit.video.title}"`,
        videoIds: [hit.video.id],
      });
    }
    for (const hit of syntheticHits.slice(0, 2)) {
      evidenceItems.push({
        label: `Synthetic/TTS cue (${hit.cue})`,
        detail: `"${hit.video.title}"`,
        videoIds: [hit.video.id],
      });
    }
    for (const hit of dataApiHits.slice(0, 3)) {
      evidenceItems.push({
        label: `YouTube API (${hit.cue})`,
        detail: `"${hit.video.title}"`,
        videoIds: [hit.video.id],
      });
    }
    for (const match of clicheVideoMatches
      .filter((m) => m.count >= 2)
      .slice(0, 2)) {
      evidenceItems.push({
        label: `Synthetic boilerplate (${match.count} AI clichés)`,
        detail: `"${match.title}"`,
        videoIds: [match.videoId],
      });
    }

    topPolicyEvidenceItem = evidenceItems[0];

    const summaryParts: string[] = [];
    if (reusedHits.length > 0 || channelReusedCue) {
      summaryParts.push(`${reusedHits.length} reused/compilation cue(s)`);
    }
    if (ymylHits.length > 0 || channelYmylCue) {
      summaryParts.push(
        `${ymylHits.length} YMYL video(s)${lowAuthorTransparency ? ' with weak author transparency' : ''}`,
      );
    }
    if (
      syntheticHits.length > 0 ||
      channelSyntheticCue ||
      avgClichesPerTranscript >= 2
    ) {
      summaryParts.push(
        `${syntheticHits.length} synthetic metadata cue(s) & ${totalTranscriptCliches} transcript AI clichés`,
      );
    }
    if (dataApiHits.length > 0) {
      summaryParts.push(`${dataApiHits.length} Data API policy/license flag(s)`);
    }

    signals.push({
      id: 'ai_voice_human_presence',
      name: 'Reused Content, YMYL & Synthetic Risk',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 7,
      metricValue:
        summaryParts.length === 0
          ? 'No policy red-flag cues'
          : `${reusedHits.length} reused · ${ymylHits.length} YMYL · ${syntheticHits.length + clicheVideoMatches.filter((m) => m.count >= 2).length} synthetic`,
      evidence:
        summaryParts.length === 0
          ? `Scanned ${analysisPool.length} uploads and channel metadata: no compilation/reupload, low-transparency YMYL, or synthetic TTS boilerplate cues detected.`
          : `Empirical scan across ${analysisPool.length} uploads detected ${summaryParts.join('; ')}.`,
      recommendation:
        'Ensure third-party footage has transformative commentary, pair any finance/health/politics (YMYL) content with verifiable author credentials, and apply YouTube\'s Altered/Synthetic Content disclosure when needed.',
      dataSource: 'automated',
      dataQuality:
        availableTranscripts.length >= 1 ||
        analysisPool.some((v) => v.topicCategories?.length)
          ? 'verified'
          : 'partial',
      evidenceItems,
    });
  }

  // Aggregate weighted overall risk score — EXCLUDE insufficient-data signals from denominator!
  const scoredSignals = signals.filter((s) => s.dataQuality !== 'insufficient');
  const totalWeight = scoredSignals.reduce((sum, s) => sum + s.weight, 0);
  const weightedSum = scoredSignals.reduce(
    (sum, s) => sum + s.riskScore * s.weight,
    0,
  );
  const overallRiskScore = clampScore(
    totalWeight > 0 ? weightedSum / totalWeight : 0,
  );

  const redFlagCount = signals.filter((s) => s.status === 'high_risk').length;
  const warningCount = signals.filter((s) => s.status === 'warning').length;
  const safeCount = signals.filter((s) => s.status === 'safe').length;

  let verdict: DemonetizationVerdict = 'low_risk';
  if (overallRiskScore >= 70 || redFlagCount >= 5) {
    verdict = 'critical_risk';
  } else if (overallRiskScore >= 50 || redFlagCount >= 3) {
    verdict = 'high_risk';
  } else if (overallRiskScore >= 30 || redFlagCount >= 1) {
    verdict = 'moderate_risk';
  }

  const yppEligibility = computeYppEligibility(input.channel, input.videos, now);
  const protectiveMoves = buildProtectiveMoves(signals, {
    detectedProfile: detectedChannelProfile,
    topThumbPair: similarThumbnailPairs[0],
    topTitlePair: topTitleCollisionItem,
    policyEvidence: topPolicyEvidenceItem,
  });

  // Compute Advertiser-Friendly ("Yellow Dollar") summary across sampled uploads
  const transcriptByVideoId = new Map(
    input.transcripts.map((t) => [t.videoId, t.transcript]),
  );
  let greenCount = 0;
  let yellowCount = 0;
  let redCount = 0;
  const collectedFlags: AdSuitabilityFlag[] = [];
  for (const v of analysisPool.slice(0, 12)) {
    const tr = transcriptByVideoId.get(v.id);
    const ad = evaluateAdSuitabilityRisk({
      title: v.title,
      description: v.description,
      tags: v.tags,
      transcriptSegments: tr?.available ? tr.segments : undefined,
      madeForKids: v.madeForKids,
      ageRestricted: v.ageRestricted,
      topicCategories: v.topicCategories,
    });
    if (ad.monetizationForecast === 'green_full_ads') greenCount += 1;
    else if (ad.monetizationForecast === 'yellow_limited_ads') yellowCount += 1;
    else redCount += 1;
    for (const f of ad.flags) {
      if (collectedFlags.length < 6) collectedFlags.push(f);
    }
  }
  const adSuitabilitySummary: DemonetizationAdSuitabilitySummary = {
    greenCount,
    yellowCount,
    redCount,
    topFlags: collectedFlags,
  };

  // Compute Audit Confidence & Coverage summary
  const verifiedSignals = signals.filter(
    (s) => (s.dataQuality ?? 'verified') === 'verified',
  ).length;
  const partialSignals = signals.filter(
    (s) => s.dataQuality === 'partial',
  ).length;
  const insufficientSignals = signals.filter(
    (s) => s.dataQuality === 'insufficient',
  ).length;
  const coveragePct = Math.round(
    ((verifiedSignals + partialSignals * 0.5) / Math.max(1, signals.length)) *
      100,
  );
  const confidenceLevel: DemonetizationConfidenceSummary['level'] =
    coveragePct >= 78 && insufficientSignals <= 1
      ? 'high'
      : coveragePct >= 50
        ? 'medium'
        : 'low';
  const confidenceNotes: string[] = [];
  if (availableTranscripts.length < 2) {
    confidenceNotes.push(
      'Public captions were unavailable on most sampled videos — script checks excluded from score.',
    );
  }
  if (input.thumbnailAnalysis.sampledCount < 4) {
    confidenceNotes.push(
      'Limited thumbnail sampling — visual overlap confidence reduced.',
    );
  }
  if (!analysisPool.some((v) => v.topicCategories?.length)) {
    confidenceNotes.push(
      'Add a YouTube Data API v3 key to enable official topicCategories, madeForKids, and age-restriction flags.',
    );
  }
  const confidence: DemonetizationConfidenceSummary = {
    level: confidenceLevel,
    verifiedSignals,
    partialSignals,
    insufficientSignals,
    coveragePct,
    notes: confidenceNotes,
  };

  const transcriptOpeners: DemonetizationTranscriptOpener[] =
    availableTranscripts.slice(0, 4).map((t) => ({
      videoId: t.videoId,
      title: videoById.get(t.videoId)?.title ?? t.videoId,
      opener: t.transcript.fullText.slice(0, 320),
    }));

  return {
    channel: input.channel,
    overallRiskScore,
    verdict,
    redFlagCount,
    warningCount,
    safeCount,
    signals,
    protectiveMoves,
    sampledVideosCount: analysisPool.length,
    sampledThumbnailsCount: input.thumbnailAnalysis.sampledCount,
    sampledTranscriptsCount: availableTranscripts.length,
    thumbnailSimilarityAvg: input.thumbnailAnalysis.avgSimilarity,
    thumbnailSamples: analysisPool.slice(0, 10).map((v) => ({
      videoId: v.id,
      title: v.title,
      thumbnailUrl: v.thumbnailUrl,
    })),
    similarThumbnailPairs,
    yppEligibility,
    detectedChannelProfile,
    confidence,
    adSuitabilitySummary,
    transcriptOpeners,
    disclaimer:
      "Heuristic risk analysis based on public YouTube Partner Program (YPP) signals aligned with YouTube's July 2025 Inauthentic Content and Reused Content policies — not an official YouTube monetization decision.",
    aiDeepReview: null,
    auditedAt: now.toISOString(),
  };
}

export function attachDemonetizationAiReview(
  audit: DemonetizationAuditResult,
  aiDeepReview: DemonetizationAiReview,
): DemonetizationAuditResult {
  return {
    ...audit,
    aiDeepReview,
  };
}
