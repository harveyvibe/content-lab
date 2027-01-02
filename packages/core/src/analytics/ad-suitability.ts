import { formatTimestampMs } from '../format.js';
import type {
  AdSuitabilityFlag,
  AdSuitabilityResult,
  TranscriptSegment,
} from '../types.js';

export interface EvaluateAdSuitabilityInput {
  title: string;
  description?: string | null;
  tags?: string[];
  transcriptSegments?: TranscriptSegment[];
  draftScript?: string | null;
  hasPaidSponsor?: boolean;
  hasPromoLinksOrCoupons?: boolean;
  madeForKids?: boolean | null;
  ageRestricted?: boolean | null;
  topicCategories?: string[];
}

const STRONG_PROFANITY_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'strong profanity', regex: /\b(?:fuck(?:ing|ed|er|s)?|motherfuck\w*|shit(?:ty|show|hole)?|bullshit|bitch(?:es|ing)?|asshole|cunt|dickhead)\b/i },
  { label: 'slur / severe profanity', regex: /\b(?:retard(?:ed)?|faggot|nigger)\b/i },
  {
    label: 'Vietnamese profanity',
    regex: /(?<![\p{L}\p{N}])(?:đụ|đéo|vãi lồn|cái lồn|con cặc|địt mẹ|chết tiệt|khốn nạn)(?![\p{L}\p{N}])/iu,
  },
];

const SENSITIVE_TOPIC_PATTERNS: Array<{
  label: string;
  severity: 'high' | 'medium';
  regex: RegExp;
  fix: string;
}> = [
  {
    label: 'self-harm / suicide',
    severity: 'high',
    regex: /(?<![\p{L}\p{N}])(?:suicide|kill yourself|self[- ]harm|cut myself|end my life|tự tử|tự hại)(?![\p{L}\p{N}])/iu,
    fix: 'Avoid graphic phrasing or direct instructions; frame strictly around support/prevention resources and neutral terminology.',
  },
  {
    label: 'graphic violence / gore',
    severity: 'high',
    regex: /(?<![\p{L}\p{N}])(?:gore|beheading|mass shooting|graphic violence|murdered brutally|dismember\w*|chặt đầu|xác chết|thảm sát)(?![\p{L}\p{N}])/iu,
    fix: 'Remove graphic descriptions from titles, thumbnails, and the first 30 seconds; use objective journalistic framing.',
  },
  {
    label: 'illicit drug promotion',
    severity: 'medium',
    regex: /(?<![\p{L}\p{N}])(?:how to buy cocaine|heroin trip|meth recipe|selling weed|overdose tutorial|mua ma túy|cách phê cần|cách phê thuốc|cách phê ma túy)(?![\p{L}\p{N}])/iu,
    fix: 'Reframe as educational harm-reduction or historical context without actionable acquisition or glamour cues.',
  },
  {
    label: 'adult / shock bait',
    severity: 'medium',
    regex: /(?<![\p{L}\p{N}])(?:porn|onlyfans leak|nude leak|nsfw uncensored|sex tape|khiêu dâm|lộ clip nóng)(?![\p{L}\p{N}])/iu,
    fix: 'Replace explicit keywords with neutral commentary phrasing so automated ad-suitability filters do not limit ads.',
  },
];

const EDUCATIONAL_CONTEXT_REGEX =
  /(?<![\p{L}\p{N}])(?:documentary|history|historical|explained|analysis|news report|journalism|safety|prevention|helpline|research|study|education(?:al)?|context|debunk(?:ed|ing)?|phân tích|lịch sử|tin tức|cảnh báo|nghiên cứu|giáo dục|an toàn)(?![\p{L}\p{N}])/iu;

const YMYL_GUARANTEE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'guaranteed financial return', regex: /(?<![\p{L}\p{N}])(?:guaranteed profit|100x crypto|risk[- ]free returns?|double your money|get rich overnight|passive income secret|cam kết lãi|lãi chắc chắn|x100 tài khoản|giàu sau một đêm)(?![\p{L}\p{N}])/iu },
  { label: 'miracle health cure', regex: /(?<![\p{L}\p{N}])(?:miracle cure|cure cancer|heal overnight|doctors hate this|100% cure|guaranteed weight loss|chữa khỏi ung thư|bài thuốc thần kỳ|trị dứt điểm 100%)(?![\p{L}\p{N}])/iu },
  { label: 'unverified legal loophole', regex: /(?<![\p{L}\p{N}])(?:illegal loophole|tax evasion trick|avoid all taxes legally guaranteed|trốn thuế hợp pháp)(?![\p{L}\p{N}])/iu },
];

const YMYL_TOPIC_CATEGORY_REGEX =
  /\b(?:finance|investment|cryptocurrency|health|medicine|politics|law|society)\b/i;

const SPONSOR_DISCLOSURE_REGEX =
  /(?<![\p{L}\p{N}])(?:sponsored(?:\s+by)?|paid promotion|paid partnership|partnered with|includes paid|affiliate links?|#ad|#sponsored|tài trợ|quảng cáo trả phí|tiếp thị liên kết)(?![\p{L}\p{N}])/iu;

const PROMO_LINK_OR_CODE_REGEX =
  /(?<![\p{L}\p{N}])(?:coupon|promo code|use code|discount code|mã giảm giá|nhập mã)(?![\p{L}\p{N}])/iu;

const COPYRIGHT_REUSED_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'full episode / movie upload', regex: /(?<![\p{L}\p{N}])(?:full movie|full episode|full match|full concert|trọn bộ phim|tập full)(?![\p{L}\p{N}])/iu },
  { label: 'untransformed reupload', regex: /(?<![\p{L}\p{N}])(?:reupload|re-upload|reup|re-up|no commentary|raw clips?|mirror upload)(?![\p{L}\p{N}])/iu },
  { label: 'compilation', regex: /(?<![\p{L}\p{N}])(?:tiktok compilation|shorts? compilation|viral clips compilation|tổng hợp clip)(?![\p{L}\p{N}])/iu },
];

const TRANSFORMATIVE_CUE_REGEX =
  /(?<![\p{L}\p{N}])(?:review|reaction|breakdown|analysis|commentary|explained|critique|essay|phân tích|bình luận|đánh giá)(?![\p{L}\p{N}])/iu;

function excerptAround(text: string, index: number, span = 110): string {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + span);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

export function evaluateAdSuitabilityRisk(
  input: EvaluateAdSuitabilityInput,
): AdSuitabilityResult {
  const title = (input.title || '').trim();
  const description = (input.description || '').trim();
  const tagsText = (input.tags ?? []).join(' ');
  const segments = input.transcriptSegments ?? [];
  const draftScript = (input.draftScript || '').trim();

  const hasTranscript = segments.length > 0;
  const hasScript = draftScript.length >= 20;
  const confidence: AdSuitabilityResult['confidence'] =
    hasTranscript || hasScript
      ? 'verified'
      : description.length >= 40
        ? 'partial'
        : 'metadata_only';

  const first15sText = hasTranscript
    ? segments
        .filter((s) => s.startMs <= 15_000)
        .map((s) => s.text)
        .join(' ')
    : hasScript
      ? draftScript.split(/\s+/).slice(0, 45).join(' ')
      : '';

  const bodyText = hasTranscript
    ? segments
        .filter((s) => s.startMs > 15_000)
        .map((s) => s.text)
        .join(' ')
    : hasScript
      ? draftScript.split(/\s+/).slice(45).join(' ')
      : '';

  const combinedContext = `${title} ${description} ${first15sText} ${bodyText.slice(0, 2000)}`;
  const hasEducationalContext = EDUCATIONAL_CONTEXT_REGEX.test(combinedContext);
  const transformativeContext = combinedContext.replace(
    /(?<![\p{L}\p{N}])no\s+commentary(?![\p{L}\p{N}])/giu,
    ' ',
  );
  const hasTransformativeContext = TRANSFORMATIVE_CUE_REGEX.test(
    transformativeContext,
  );
  const hasYmylTopicCategory = (input.topicCategories ?? []).some((cat) =>
    YMYL_TOPIC_CATEGORY_REGEX.test(cat),
  );

  const flags: AdSuitabilityFlag[] = [];
  let penalty = 0;

  // 1. Early profanity (title + critical first 15 seconds)
  for (const p of STRONG_PROFANITY_PATTERNS) {
    const titleMatch = p.regex.exec(title);
    if (titleMatch) {
      flags.push({
        category: 'early_profanity',
        severity: 'high',
        location: 'title',
        matchedPhrase: titleMatch[0],
        excerpt: excerptAround(title, titleMatch.index),
        fixSuggestion:
          'Remove or bleep/replace strong profanity in the title — YouTube routinely assigns Yellow Dollar (limited ads) to profane titles.',
      });
      penalty += 38;
      break;
    }
  }

  if (first15sText) {
    for (const p of STRONG_PROFANITY_PATTERNS) {
      const m = p.regex.exec(first15sText);
      if (m) {
        const matchedSeg = hasTranscript
          ? segments.find(
              (s) => s.startMs <= 15_000 && p.regex.test(s.text),
            )
          : undefined;
        flags.push({
          category: 'early_profanity',
          severity: 'high',
          location: 'first_15s',
          timestampLabel: matchedSeg
            ? formatTimestampMs(matchedSeg.startMs)
            : '0:00–0:15',
          matchedPhrase: m[0],
          excerpt: excerptAround(first15sText, m.index),
          fixSuggestion:
            'Cut or bleep profanity inside the opening 15 seconds. YouTube Advertiser-Friendly guidelines penalize early profanity far more heavily than later timestamps.',
        });
        penalty += 36;
        break;
      }
    }
  }

  // 2. Sensitive / controversial topics (with educational context dampener)
  const sensitiveTargets: Array<{
    text: string;
    location: AdSuitabilityFlag['location'];
  }> = [
    { text: title, location: 'title' },
    { text: first15sText, location: 'first_15s' },
    { text: `${description} ${tagsText}`, location: 'description' },
    { text: bodyText.slice(0, 6000), location: 'body' },
  ];

  const seenSensitiveLabels = new Set<string>();
  for (const p of SENSITIVE_TOPIC_PATTERNS) {
    for (const target of sensitiveTargets) {
      if (!target.text) continue;
      const m = p.regex.exec(target.text);
      if (m && !seenSensitiveLabels.has(p.label)) {
        seenSensitiveLabels.add(p.label);
        const dampenedSeverity: AdSuitabilityFlag['severity'] =
          hasEducationalContext && p.severity === 'high'
            ? 'medium'
            : hasEducationalContext
              ? 'low'
              : p.severity;
        const basePenalty = p.severity === 'high' ? 32 : 18;
        penalty += hasEducationalContext
          ? Math.round(basePenalty * 0.5)
          : basePenalty;
        flags.push({
          category: 'sensitive_topic',
          severity: dampenedSeverity,
          location: target.location,
          matchedPhrase: m[0],
          excerpt: excerptAround(target.text, m.index),
          fixSuggestion: hasEducationalContext
            ? `${p.fix} (Educational/news framing detected — severity dampened.)`
            : p.fix,
        });
        break;
      }
    }
  }

  // 3. YMYL guaranteed / miracle claims
  const claimSources: Array<{
    text: string;
    location: AdSuitabilityFlag['location'];
  }> = [
    { text: title, location: 'title' },
    { text: description, location: 'description' },
    { text: `${first15sText} ${bodyText.slice(0, 6000)}`, location: first15sText ? 'first_15s' : 'body' },
  ];
  for (const p of YMYL_GUARANTEE_PATTERNS) {
    let matched = false;
    for (const src of claimSources) {
      if (!src.text) continue;
      const m = p.regex.exec(src.text);
      if (m) {
        penalty += hasYmylTopicCategory ? 28 : 20;
        flags.push({
          category: 'ymyl_claim',
          severity: hasYmylTopicCategory ? 'high' : 'medium',
          location: src.location,
          matchedPhrase: m[0],
          excerpt: excerptAround(src.text, m.index),
          fixSuggestion:
            'Replace absolute or miracle promises with grounded, experience-based framing and add a clear disclaimer/source attribution.',
        });
        matched = true;
        break;
      }
    }
    if (matched) break;
  }

  // 4. Undisclosed sponsor / affiliate promotion
  const hasPromoSignal =
    Boolean(input.hasPaidSponsor) ||
    Boolean(input.hasPromoLinksOrCoupons) ||
    PROMO_LINK_OR_CODE_REGEX.test(description);
  const hasDisclosure = SPONSOR_DISCLOSURE_REGEX.test(
    `${description} ${first15sText} ${bodyText.slice(0, 4000)}`,
  );
  if (hasPromoSignal && !hasDisclosure) {
    penalty += 18;
    flags.push({
      category: 'sponsor_disclosure',
      severity: 'medium',
      location: 'description',
      matchedPhrase: input.hasPaidSponsor ? 'paid sponsor segment' : 'promo/coupon cue',
      excerpt: description.slice(0, 110) || 'Promo cue without sponsorship disclosure',
      fixSuggestion:
        'Enable YouTube’s "Includes paid promotion" checkbox and add a plain disclosure line (e.g. "Sponsored by..." or "Affiliate links below") at the top of the description.',
    });
  }

  // 5. Copyright / untransformed reused content cues (title only to avoid
  // false positives on description anti-piracy notices or "watch full episode" links)
  for (const p of COPYRIGHT_REUSED_PATTERNS) {
    const m = p.regex.exec(title);
    if (m) {
      const severity: AdSuitabilityFlag['severity'] = hasTransformativeContext
        ? 'low'
        : 'high';
      penalty += hasTransformativeContext ? 8 : 30;
      flags.push({
        category: 'copyright_reused',
        severity,
        location: 'title',
        matchedPhrase: m[0],
        excerpt: excerptAround(title, m.index),
        fixSuggestion: hasTransformativeContext
          ? 'Keep transformative narration front-and-center and verify third-party clip permissions/length.'
          : 'Avoid raw full episodes, reuploads, or clip compilations without original commentary/editing; add clear educational critique.',
      });
      break;
    }
  }

  // 6. Data API v3 Age-Restricted or Made-For-Kids flags
  if (input.ageRestricted === true) {
    penalty += 45;
    flags.push({
      category: 'age_or_kids',
      severity: 'high',
      location: 'metadata',
      matchedPhrase: 'ytAgeRestricted',
      excerpt: 'YouTube Data API reports this video is age-restricted (18+).',
      fixSuggestion:
        'Age-restricted videos see severely limited or zero ads. Edit out mature segments or appeal only if the restriction is mistaken.',
    });
  } else if (input.madeForKids === true) {
    penalty += 20;
    flags.push({
      category: 'age_or_kids',
      severity: 'medium',
      location: 'metadata',
      matchedPhrase: 'madeForKids',
      excerpt: 'Marked Made for Kids — personalized ads, comments, and memberships are disabled.',
      fixSuggestion:
        'If your audience is general/adult (e.g. hobbyists or parents), verify audience setting is "Not made for kids" in YouTube Studio.',
    });
  }

  const score = Math.round(Math.max(0, Math.min(100, 100 - penalty)));
  const highCount = flags.filter((f) => f.severity === 'high').length;
  const mediumCount = flags.filter((f) => f.severity === 'medium').length;

  let monetizationForecast: AdSuitabilityResult['monetizationForecast'] =
    'green_full_ads';
  if (score < 45 || highCount >= 2) {
    monetizationForecast = 'red_policy_hold';
  } else if (score < 78 || highCount >= 1 || mediumCount >= 2) {
    monetizationForecast = 'yellow_limited_ads';
  }

  const summary =
    flags.length === 0
      ? confidence === 'verified'
        ? 'No advertiser-friendly triggers detected across title, description, and opening script/transcript.'
        : 'No triggers found in available metadata. Supply script/captions for full first-15s verification.'
      : `Detected ${flags.length} ad-suitability flag(s) (${highCount} high, ${mediumCount} medium) — forecast: ${monetizationForecast.replace(/_/g, ' ')}.`;

  return {
    score,
    monetizationForecast,
    confidence,
    flags,
    summary,
  };
}
