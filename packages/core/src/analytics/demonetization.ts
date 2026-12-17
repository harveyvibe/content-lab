import type {
  ChannelSummary,
  DemonetizationAiReview,
  DemonetizationAuditResult,
  DemonetizationProtectiveMove,
  DemonetizationSignalId,
  DemonetizationSignalResult,
  DemonetizationVerdict,
  RiskLevel,
  TranscriptResult,
  VideoRecord,
} from '../types.js';
import { sortVideosNewestFirst } from './outlier.js';
import type { ThumbnailSimilaritySummary } from './thumbnail-similarity.js';

export interface EvaluateDemonetizationInput {
  channel: ChannelSummary;
  videos: VideoRecord[];
  thumbnailAnalysis: ThumbnailSimilaritySummary;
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
];

export const DEMONETIZATION_OPINION_MARKERS = [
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
  'theo tôi',
  'mình nghĩ',
  'cá nhân mình',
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

function classifyTitleArchetype(title: string): string {
  const t = title.toLowerCase();
  if (/^\d+|top \d+|\b\d+ (?:ways|tips|mistakes|reasons|things|facts)\b/.test(t)) {
    return 'listicle';
  }
  if (/\b(?:vs\.?|versus|compared)\b/.test(t)) return 'comparison';
  if (/\b(?:how to|tutorial|guide|step by step|hướng dẫn|cách)\b/.test(t)) {
    return 'howto';
  }
  if (/\b(?:i tried|i built|i tested|i spent|my |tôi đã)\b/.test(t)) {
    return 'experiment';
  }
  if (/\b(?:why|secret|truth|exposed|stop|mistake|ended|dead)\b|\?/.test(t)) {
    return 'commentary';
  }
  return 'narrative';
}

function durationBucket(seconds: number): string {
  if (seconds <= 61) return 'short';
  if (seconds < 360) return 'brief';
  if (seconds < 900) return 'mid';
  return 'deep';
}

function buildProtectiveMoves(
  signals: DemonetizationSignalResult[],
): DemonetizationProtectiveMove[] {
  const signalMap = new Map(signals.map((s) => [s.id, s]));
  const moves: Array<DemonetizationProtectiveMove & { score: number }> = [
    {
      priority: 1,
      title: 'Break Visual & Thumbnail Templates',
      action:
        'Vary thumbnail layouts, color palettes, focal subjects, and typography across consecutive uploads instead of reusing one static template or background.',
      impactedSignals: ['repetitive_thumbnails', 'low_format_diversity'],
      score:
        (signalMap.get('repetitive_thumbnails')?.riskScore ?? 0) * 1.2 +
        (signalMap.get('low_format_diversity')?.riskScore ?? 0) * 0.4,
    },
    {
      priority: 2,
      title: 'Inject Strong Personal Opinions & Community Voices',
      action:
        'Stop one-shotting generic AI scripts. Synthesize real debates from Reddit/forums/comments, take an explicit stance, and vary your opening hook structures.',
      impactedSignals: ['lack_of_opinion', 'repetitive_scripts'],
      score:
        (signalMap.get('lack_of_opinion')?.riskScore ?? 0) +
        (signalMap.get('repetitive_scripts')?.riskScore ?? 0),
    },
    {
      priority: 3,
      title: 'Run 5–10 Distinct Formats & Varied Runtimes',
      action:
        'Rotate between breakdowns, comparisons, case studies, experiments, and news commentary with different title frameworks and natural video lengths (avoid identical runtimes).',
      impactedSignals: [
        'low_format_diversity',
        'repetitive_titles',
        'uniform_duration',
      ],
      score:
        (signalMap.get('low_format_diversity')?.riskScore ?? 0) +
        (signalMap.get('repetitive_titles')?.riskScore ?? 0) * 0.8 +
        (signalMap.get('uniform_duration')?.riskScore ?? 0) * 0.7,
    },
    {
      priority: 4,
      title: 'Add a Human Touch & Recognizable Channel Persona',
      action:
        'Include a 15-second human cameo/host segment, build a distinct character/mascot brand, and replace default stock AI voices with human voiceover or custom-edited pacing without synthetic pauses.',
      impactedSignals: ['ai_voice_human_presence', 'weak_brand_identity'],
      score:
        (signalMap.get('ai_voice_human_presence')?.riskScore ?? 0) +
        (signalMap.get('weak_brand_identity')?.riskScore ?? 0),
    },
    {
      priority: 5,
      title: 'Shift From Factory Volume to 1–3 Quality Uploads/Week',
      action:
        'Avoid posting 5–7+ long-form videos weekly with automated pipelines. Aim for 1–3 higher-craft uploads/week where each video brings fresh editing and original angles.',
      impactedSignals: ['upload_velocity'],
      score: signalMap.get('upload_velocity')?.riskScore ?? 0,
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

  const signals: DemonetizationSignalResult[] = [];

  // 1. Repetitive Thumbnails (weight 18)
  {
    const sim = input.thumbnailAnalysis.avgSimilarity;
    let score = 30;
    let metric = 'Unavailable';
    let evidence = 'Could not decode enough recent thumbnails.';

    if (sim !== null) {
      const pct = Math.round(sim * 100);
      metric = `${pct}% visual similarity`;
      if (sim >= 0.78) {
        score = 88;
      } else if (sim >= 0.67) {
        score = 55;
      } else {
        score = Math.max(8, (sim - 0.35) * 90);
      }
      evidence = `Analyzed ${input.thumbnailAnalysis.sampledCount} thumbnails across ${input.thumbnailAnalysis.comparedCount} pairs: avg similarity ${pct}%, high-similarity pairs: ${input.thumbnailAnalysis.highSimilarityPairsCount}.`;
    }

    const finalScore = clampScore(score);
    signals.push({
      id: 'repetitive_thumbnails',
      name: 'Repetitive Thumbnails',
      status: statusFromScore(finalScore),
      riskScore: finalScore,
      weight: 18,
      metricValue: metric,
      evidence,
      recommendation:
        'Vary focal subjects, color contrast, fonts, and visual composition across consecutive uploads so thumbnails do not read as an automated template.',
      dataSource: 'automated',
    });
  }

  // 2. Repetitive Title Formulas (weight 14)
  {
    const titles = analysisPool.slice(0, 20).map((v) => v.title);
    const tokenSets = titles.map((t) => new Set(tokenizeTitle(t)));

    let jaccardSum = 0;
    let jaccardPairs = 0;
    for (let i = 0; i < tokenSets.length; i += 1) {
      for (let j = i + 1; j < tokenSets.length; j += 1) {
        jaccardSum += jaccardSimilarity(tokenSets[i]!, tokenSets[j]!);
        jaccardPairs += 1;
      }
    }
    const avgJaccard = jaccardPairs > 0 ? jaccardSum / jaccardPairs : 0;

    const keywordCounts = new Map<string, number>();
    const prefixCounts = new Map<string, number>();
    for (const title of titles) {
      const words = tokenizeTitle(title);
      const unique = new Set(words);
      for (const w of unique) {
        keywordCounts.set(w, (keywordCounts.get(w) ?? 0) + 1);
      }
      if (words.length >= 2) {
        const prefix = `${words[0]} ${words[1]}`;
        prefixCounts.set(prefix, (prefixCounts.get(prefix) ?? 0) + 1);
      }
    }

    const topKeywordCount = Math.max(0, ...keywordCounts.values());
    const topPrefixCount = Math.max(0, ...prefixCounts.values());
    const keywordDomRatio =
      titles.length > 0 ? topKeywordCount / titles.length : 0;
    const prefixDomRatio =
      titles.length > 0 ? topPrefixCount / titles.length : 0;

    let rawTitleScore =
      avgJaccard * 140 + keywordDomRatio * 45 + prefixDomRatio * 45;
    if (keywordDomRatio >= 0.7 && avgJaccard >= 0.28) {
      rawTitleScore = Math.max(rawTitleScore, 78);
    }
    const finalScore = clampScore(rawTitleScore);

    signals.push({
      id: 'repetitive_titles',
      name: 'Repetitive Title Formulas',
      status: statusFromScore(finalScore),
      riskScore: finalScore,
      weight: 14,
      metricValue: `${Math.round(avgJaccard * 100)}% overlap · ${Math.round(keywordDomRatio * 100)}% keyword lock`,
      evidence: `Across ${titles.length} recent titles, average word overlap is ${Math.round(avgJaccard * 100)}% and top keyword appears in ${topKeywordCount}/${titles.length} titles.`,
      recommendation:
        'Rotate between multiple title archetypes (question, comparison, experiment, contrarian take) instead of repeating the same lead phrase or keyword formula.',
      dataSource: 'automated',
    });
  }

  // 3. Uniform Video Length (weight 10)
  {
    const durations = analysisPool
      .map((v) => v.durationSeconds)
      .filter((d) => d > 0);
    let finalScore = 25;
    let metric = 'Insufficient duration data';
    let evidence = 'Fewer than 4 videos with known duration.';

    if (durations.length >= 4) {
      const mean =
        durations.reduce((s, d) => s + d, 0) / durations.length;
      const variance =
        durations.reduce((s, d) => s + (d - mean) ** 2, 0) / durations.length;
      const std = Math.sqrt(variance);
      const cv = mean > 0 ? std / mean : 0;

      metric = `CV ${(cv * 100).toFixed(0)}% (avg ${Math.round(mean / 60)}m)`;
      if (cv < 0.13) {
        finalScore = 88;
      } else if (cv < 0.24) {
        finalScore = 52;
      } else {
        finalScore = Math.max(8, 32 - (cv - 0.24) * 55);
      }
      const minMin = Math.round(Math.min(...durations) / 60);
      const maxMin = Math.round(Math.max(...durations) / 60);
      evidence = `Durations across ${durations.length} uploads span ${minMin}m–${maxMin}m (Coefficient of Variation: ${(cv * 100).toFixed(1)}%).`;
    }

    const clamped = clampScore(finalScore);
    signals.push({
      id: 'uniform_duration',
      name: 'Uniform Video Length',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 10,
      metricValue: metric,
      evidence,
      recommendation:
        'Let topic depth dictate runtime naturally—mix tighter 6–9 minute edits with deeper 15–25 minute breakdowns instead of locking every video to one length.',
      dataSource: 'automated',
    });
  }

  // 4. Upload Velocity / Factory Cadence (weight 10)
  {
    const dated = analysisPool
      .map((v) => (v.publishedAt ? Date.parse(v.publishedAt) : Number.NaN))
      .filter((ts) => !Number.isNaN(ts))
      .sort((a, b) => b - a);

    let finalScore = 20;
    let metric = 'Date spread unavailable';
    let evidence = 'Insufficient upload timestamps to calculate weekly pace.';

    if (dated.length >= 4) {
      const newest = dated[0]!;
      const oldest = dated[dated.length - 1]!;
      const spanWeeks = Math.max(
        1,
        (Math.max(newest, now.getTime()) - oldest) / (7 * 86_400_000),
      );
      const uploadsPerWeek = dated.length / spanWeeks;
      metric = `${uploadsPerWeek.toFixed(1)} uploads/week`;

      if (uploadsPerWeek >= 5.5) {
        finalScore = 90;
      } else if (uploadsPerWeek >= 3.6) {
        finalScore = 54;
      } else {
        finalScore = Math.max(10, uploadsPerWeek * 9);
      }
      evidence = `${dated.length} videos published over ~${spanWeeks.toFixed(1)} weeks (${uploadsPerWeek.toFixed(1)}/week). Safe long-form cadence is typically 1–3/week.`;
    }

    const clamped = clampScore(finalScore);
    signals.push({
      id: 'upload_velocity',
      name: 'Upload Velocity / Factory Cadence',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 10,
      metricValue: metric,
      evidence,
      recommendation:
        'Avoid daily automated uploads (5–7+/week). Focus on 1–3 higher-craft uploads per week so each video delivers distinct quality.',
      dataSource: 'automated',
    });
  }

  // 5. Repetitive Scripts & Opening Hooks (weight 14)
  {
    const availableTranscripts = input.transcripts.filter(
      (t) => t.transcript.available && t.transcript.fullText.length > 80,
    );

    let autoScore = 30;
    let metric = 'No transcripts sampled';
    let evidence =
      'No public captions sampled; script similarity estimated conservatively.';

    if (availableTranscripts.length >= 2) {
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
      for (let i = 0; i < openerSets.length; i += 1) {
        for (let j = i + 1; j < openerSets.length; j += 1) {
          simSum += jaccardSimilarity(openerSets[i]!, openerSets[j]!);
          pairs += 1;
        }
      }
      const avgOpenerSim = pairs > 0 ? simSum / pairs : 0;

      let boilerplateHits = 0;
      for (const item of availableTranscripts) {
        const lower = item.transcript.fullText.slice(0, 1200).toLowerCase();
        if (BOILERPLATE_OPENERS.some((phrase) => lower.includes(phrase))) {
          boilerplateHits += 1;
        }
      }
      const boilerRatio = boilerplateHits / availableTranscripts.length;

      autoScore = avgOpenerSim * 150 + boilerRatio * 35;
      if (avgOpenerSim >= 0.45) autoScore = Math.max(autoScore, 80);
      metric = `${Math.round(avgOpenerSim * 100)}% opener overlap`;
      evidence = `Sampled ${availableTranscripts.length} transcripts: opening-50-word overlap is ${Math.round(avgOpenerSim * 100)}% with ${boilerplateHits} boilerplate intros.`;
    }

    const clamped = clampScore(autoScore);
    signals.push({
      id: 'repetitive_scripts',
      name: 'Repetitive Scripts & Opening Hooks',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 14,
      metricValue: metric,
      evidence,
      recommendation:
        'Vary your opening hooks and narrative frameworks across videos instead of reusing identical intro templates or one-shot AI prompts.',
      dataSource: 'automated',
    });
  }

  // 6. Lack of Author Opinion / AI Cliché Tone (weight 12)
  {
    const availableTranscripts = input.transcripts.filter(
      (t) => t.transcript.available && t.transcript.fullText.length > 80,
    );

    let score = 35;
    let metric = 'No transcripts sampled';
    let evidence = 'Transcripts unavailable to measure opinion/stance cues.';

    if (availableTranscripts.length >= 1) {
      let opinionHits = 0;
      let clicheHits = 0;
      for (const item of availableTranscripts) {
        const lower = item.transcript.fullText.toLowerCase();
        for (const m of OPINION_MARKERS) {
          if (lower.includes(m)) opinionHits += 1;
        }
        for (const c of AI_CLICHES) {
          if (lower.includes(c)) clicheHits += 1;
        }
      }
      const avgOpinion = opinionHits / availableTranscripts.length;
      const avgCliche = clicheHits / availableTranscripts.length;

      score = 62 - Math.min(48, avgOpinion * 18) + Math.min(35, avgCliche * 20);
      metric = `${avgOpinion.toFixed(1)} opinion cues · ${avgCliche.toFixed(1)} AI clichés/vid`;
      evidence = `Across ${availableTranscripts.length} transcripts, detected ${opinionHits} first-person opinion markers and ${clicheHits} generic AI phrasing clichés.`;
    }

    const clamped = clampScore(score);
    signals.push({
      id: 'lack_of_opinion',
      name: 'Lack of Author Opinion / AI Tone',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 12,
      metricValue: metric,
      evidence,
      recommendation:
        'Anchor scripts around a distinct point of view, community debates (Reddit/comments), and specific critiques rather than neutral Wikipedia-style summaries.',
      dataSource: 'automated',
    });
  }

  // 7. Low Format Diversity (weight 8)
  {
    const buckets = new Set<string>();
    const archetypes = new Set<string>();
    for (const v of analysisPool) {
      const arch = classifyTitleArchetype(v.title);
      const dur = durationBucket(v.durationSeconds);
      archetypes.add(arch);
      buckets.add(`${arch}:${dur}`);
    }

    let score = 20;
    if (buckets.size <= 2) {
      score = 85;
    } else if (buckets.size === 3) {
      score = 52;
    } else if (buckets.size === 4) {
      score = 28;
    } else {
      score = 12;
    }

    const clamped = clampScore(score);
    signals.push({
      id: 'low_format_diversity',
      name: 'Low Format Diversity',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 8,
      metricValue: `${buckets.size} format buckets (${archetypes.size} archetypes)`,
      evidence: `Observed ${buckets.size} unique title-archetype × runtime combinations across ${analysisPool.length} uploads (safe target: 5+ distinct formats).`,
      recommendation:
        'Expand into 5–10 recurring formats (case studies, comparisons, reactions, deep dives, tutorials) so the channel is not flagged as single-template mass output.',
      dataSource: 'automated',
    });
  }

  // 8. Weak Brand Identity (weight 7)
  {
    let risk = 15;
    const issues: string[] = [];
    if (!input.channel.handle) {
      risk += 18;
      issues.push('no @handle');
    }
    if (!input.channel.description || input.channel.description.trim().length < 60) {
      risk += 22;
      issues.push('thin/empty channel bio');
    }
    if (!input.channel.bannerUrl) {
      risk += 15;
      issues.push('no channel banner');
    }
    if (
      /\b(?:top 10|daily facts|ai news|shorts hub|clips|facts daily|motivation daily)\b/i.test(
        input.channel.title,
      )
    ) {
      risk += 25;
      issues.push('generic keyword-stuffed channel name');
    }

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
    });
  }

  // 9. Stock AI Voice & Zero Human Presence (weight 7)
  {
    const opinionRisk =
      signals.find((s) => s.id === 'lack_of_opinion')?.riskScore ?? 35;
    const brandRisk =
      signals.find((s) => s.id === 'weak_brand_identity')?.riskScore ?? 30;
    const clamped = clampScore(opinionRisk * 0.55 + brandRisk * 0.45);
    signals.push({
      id: 'ai_voice_human_presence',
      name: 'Stock AI Voice & Human Presence',
      status: statusFromScore(clamped),
      riskScore: clamped,
      weight: 7,
      metricValue: 'Public estimate',
      evidence: `Inferred from public script tone risk (${opinionRisk}/100) and channel brand identity risk (${brandRisk}/100).`,
      recommendation:
        'Use a real human voice (or custom voice with synthetic silence pauses trimmed) and include brief human cameos or a consistent on-screen character.',
      dataSource: 'automated',
    });
  }

  // Aggregate weighted overall risk score
  const totalWeight = signals.reduce((sum, s) => sum + s.weight, 0);
  const weightedSum = signals.reduce((sum, s) => sum + s.riskScore * s.weight, 0);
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

  const protectiveMoves = buildProtectiveMoves(signals);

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
    sampledTranscriptsCount: input.transcripts.filter(
      (t) => t.transcript.available,
    ).length,
    thumbnailSimilarityAvg: input.thumbnailAnalysis.avgSimilarity,
    thumbnailSamples: analysisPool.slice(0, 10).map((v) => ({
      videoId: v.id,
      title: v.title,
      thumbnailUrl: v.thumbnailUrl,
    })),
    disclaimer:
      'Heuristic risk analysis based on public YouTube Partner Program repetitive/inauthentic content signals — not an official YouTube decision.',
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
