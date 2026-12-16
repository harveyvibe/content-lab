import type {
  ChannelSummary,
  PrePublishCheckItem,
  PrePublishFlightResult,
  PrePublishVerdict,
  TranscriptResult,
  VideoRecord,
} from '../types.js';
import {
  clampRiskScore,
  computeJaccardSimilarity,
  DEMONETIZATION_AI_CLICHES,
  DEMONETIZATION_BOILERPLATE_OPENERS,
  DEMONETIZATION_OPINION_MARKERS,
  riskStatusFromScore,
  tokenizeContentWords,
} from './demonetization.js';
import { sortVideosNewestFirst } from './outlier.js';

export interface EvaluatePrePublishInput {
  channel: ChannelSummary;
  recentVideos: VideoRecord[];
  recentTranscripts: Array<{ videoId: string; transcript: TranscriptResult }>;
  draftTitle: string;
  draftScript?: string;
  draftDurationSeconds?: number;
  thumbnailComparison?: {
    avgSimilarity: number | null;
    maxSimilarity: number | null;
    closestVideoId: string | null;
  } | null;
  now?: Date;
}

/**
 * Evaluate a draft video (title, optional thumbnail, script, and duration)
 * against a channel's recent upload baseline before publishing to avoid
 * YouTube Partner Program repetitive/inauthentic content flags.
 */
export function evaluatePrePublishFlightCheck(
  input: EvaluatePrePublishInput,
): PrePublishFlightResult {
  const now = input.now ?? new Date();
  const sorted = sortVideosNewestFirst(input.recentVideos);
  const longVideos = sorted.filter((v) => !v.isShort);
  const pool = (longVideos.length >= 4 ? longVideos : sorted).slice(0, 20);
  const checks: PrePublishCheckItem[] = [];
  const checklist: string[] = [];

  // 1. Thumbnail Visual Similarity (weight 28)
  let closestThumbnailMatch: PrePublishFlightResult['closestThumbnailMatch'] =
    null;
  {
    const comp = input.thumbnailComparison;
    let score = 25;
    let metric = 'Draft thumbnail not provided';
    let evidence =
      'Supply a draft thumbnail URL or JPEG base64 to verify visual differentiation against your recent 10 uploads.';
    let recommendation =
      'Upload or link your draft thumbnail before publishing so visual overlap can be checked against your last 10 videos.';

    if (comp && comp.maxSimilarity !== null) {
      const maxPct = Math.round(comp.maxSimilarity * 100);
      const avgPct =
        comp.avgSimilarity !== null ? Math.round(comp.avgSimilarity * 100) : maxPct;
      metric = `${maxPct}% peak · ${avgPct}% avg match`;

      if (comp.maxSimilarity >= 0.78) {
        score = 88;
      } else if (comp.maxSimilarity >= 0.67) {
        score = 54;
      } else {
        score = Math.max(8, (comp.maxSimilarity - 0.32) * 95);
      }

      const matched = pool.find((v) => v.id === comp.closestVideoId);
      if (matched) {
        closestThumbnailMatch = {
          videoId: matched.id,
          title: matched.title,
          thumbnailUrl: matched.thumbnailUrl,
          similarity: comp.maxSimilarity,
        };
      }

      evidence = matched
        ? `Closest match is "${matched.title}" at ${maxPct}% visual similarity (avg ${avgPct}% across recent thumbnails).`
        : `Compared against recent channel thumbnails: peak similarity ${maxPct}%, average ${avgPct}%.`;
      recommendation =
        score >= 65
          ? 'Redesign the focal composition, background color palette, and text placement so this thumbnail clearly breaks away from recent uploads.'
          : score >= 35
            ? 'Shift background hue or subject framing slightly to create stronger feed separation from your closest previous upload.'
            : 'Visual composition is cleanly differentiated from recent channel thumbnails.';
    }

    const finalScore = clampRiskScore(score);
    if (finalScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'thumbnail_similarity',
      name: 'Draft Thumbnail Differentiation',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 28,
      metricValue: metric,
      evidence,
      recommendation,
    });
  }

  // 2. Title Repetition & Truncation (weight 22)
  let closestTitleMatch: PrePublishFlightResult['closestTitleMatch'] = null;
  {
    const draftTokens = new Set(tokenizeContentWords(input.draftTitle));
    const draftWords = tokenizeContentWords(input.draftTitle);
    const draftPrefix =
      draftWords.length >= 2 ? `${draftWords[0]} ${draftWords[1]}` : '';

    let maxSim = 0;
    let simSum = 0;
    let prefixHits = 0;

    for (const v of pool) {
      const tokens = new Set(tokenizeContentWords(v.title));
      const sim = computeJaccardSimilarity(draftTokens, tokens);
      simSum += sim;
      if (sim > maxSim) {
        maxSim = sim;
        closestTitleMatch = {
          videoId: v.id,
          title: v.title,
          similarity: Math.round(sim * 1000) / 1000,
        };
      }
      if (draftPrefix) {
        const vWords = tokenizeContentWords(v.title);
        if (vWords.length >= 2 && `${vWords[0]} ${vWords[1]}` === draftPrefix) {
          prefixHits += 1;
        }
      }
    }

    const avgSim = pool.length > 0 ? simSum / pool.length : 0;
    const isLongTruncated = input.draftTitle.trim().length > 72;
    let rawScore = maxSim * 95 + avgSim * 65 + Math.min(25, prefixHits * 10);
    if (isLongTruncated) rawScore += 8;
    if (maxSim >= 0.65) rawScore = Math.max(rawScore, 78);

    const finalScore = clampRiskScore(rawScore);
    const metric = `${Math.round(maxSim * 100)}% peak · ${Math.round(avgSim * 100)}% avg overlap`;
    const evidence = closestTitleMatch
      ? `Closest recent title: "${closestTitleMatch.title}" (${Math.round(maxSim * 100)}% word overlap, ${prefixHits} matching 2-word openers).`
      : 'No recent channel titles to compare against.';
    const recommendation =
      finalScore >= 65
        ? 'Rewrite the title using a fresh curiosity archetype (experiment, contrarian take, or case study) instead of echoing an earlier upload.'
        : finalScore >= 35
          ? 'Swap the opening 2–3 words so your feed hook does not read like a recurring template.'
          : 'Title phrasing is distinct from your recent channel catalog.';

    if (finalScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'title_repetition',
      name: 'Title Originality vs Recent Catalog',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 22,
      metricValue: metric,
      evidence,
      recommendation,
    });
  }

  // 3. Script Originality, AI Clichés & Human Opinion (weight 22)
  {
    const script = (input.draftScript ?? '').trim();
    let score = 25;
    let metric = 'Draft script not provided';
    let evidence =
      'Paste your intro or full script to audit for AI clichés, boilerplate openers, and overlap with prior videos.';
    let recommendation =
      'Paste at least the first 100 words of your draft script to verify hook uniqueness and opinion density.';

    if (script.length >= 30) {
      const lower = script.toLowerCase();
      const openerTokens = new Set(
        script
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 50),
      );

      let maxOpenerOverlap = 0;
      const availableTr = input.recentTranscripts.filter(
        (t) => t.transcript.available && t.transcript.fullText.length > 60,
      );
      for (const item of availableTr) {
        const words = item.transcript.fullText
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 50);
        const sim = computeJaccardSimilarity(openerTokens, new Set(words));
        if (sim > maxOpenerOverlap) maxOpenerOverlap = sim;
      }

      const boilerplateCount = DEMONETIZATION_BOILERPLATE_OPENERS.filter((p) =>
        lower.slice(0, 1200).includes(p),
      ).length;
      const clicheCount = DEMONETIZATION_AI_CLICHES.filter((c) =>
        lower.includes(c),
      ).length;
      const opinionCount = DEMONETIZATION_OPINION_MARKERS.filter((m) =>
        lower.includes(m),
      ).length;

      score =
        42 +
        maxOpenerOverlap * 80 +
        boilerplateCount * 22 +
        clicheCount * 16 -
        Math.min(34, opinionCount * 12);

      if (clicheCount >= 2 && opinionCount === 0) {
        score = Math.max(score, 76);
      }

      metric = `${opinionCount} opinion cues · ${clicheCount} AI clichés`;
      evidence = `Detected ${opinionCount} first-person opinion markers, ${clicheCount} generic AI clichés, ${boilerplateCount} boilerplate intros, and ${Math.round(maxOpenerOverlap * 100)}% opener overlap with prior uploads.`;
      recommendation =
        score >= 65
          ? 'Strip generic AI filler phrases and boilerplate openers; open with a direct personal thesis, lived observation, or specific critique in the first 15 seconds.'
          : score >= 35
            ? 'Add stronger first-person framing ("I tested", "in my experience") and concrete evidence in the intro.'
            : 'Script voice sounds human-authored with clear perspective and distinct opening hook.';
    }

    const finalScore = clampRiskScore(score);
    if (finalScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'script_originality',
      name: 'Script Originality & Human Stance',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 22,
      metricValue: metric,
      evidence,
      recommendation,
    });
  }

  // 4. Duration Monotony Check (weight 14)
  {
    const recentDurations = pool
      .map((v) => v.durationSeconds)
      .filter((d) => d > 0);
    const combined =
      input.draftDurationSeconds && input.draftDurationSeconds > 0
        ? [...recentDurations, input.draftDurationSeconds]
        : recentDurations;

    let score = 20;
    let metric = 'Insufficient runtime history';
    let evidence = 'Fewer than 4 historical durations available.';
    let recommendation =
      'Let topic complexity shape video duration naturally instead of forcing fixed lengths.';

    if (combined.length >= 4) {
      const mean = combined.reduce((s, d) => s + d, 0) / combined.length;
      const variance =
        combined.reduce((s, d) => s + (d - mean) ** 2, 0) / combined.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;

      metric = `CV ${(cv * 100).toFixed(0)}%${input.draftDurationSeconds ? ` (draft ${Math.round(input.draftDurationSeconds / 60)}m)` : ''}`;
      if (cv < 0.13) {
        score = 84;
        recommendation =
          'Your catalog runtimes are tightly clustered; adjust this edit by +/- 35% (tighter cut or deeper chapter) to avoid automated template pacing.';
      } else if (cv < 0.24) {
        score = 48;
        recommendation =
          'Runtime spread is somewhat narrow; consider expanding or tightening pacing so consecutive videos vary noticeably.';
      } else {
        score = Math.max(8, 30 - (cv - 0.24) * 50);
        recommendation =
          'Planned video length preserves healthy runtime variety across the channel.';
      }
      evidence = `Combined Coefficient of Variation across ${combined.length} uploads is ${(cv * 100).toFixed(1)}% (healthy target: > 24%).`;
    }

    const finalScore = clampRiskScore(score);
    if (finalScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'duration_monotony',
      name: 'Runtime Diversity Check',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 14,
      metricValue: metric,
      evidence,
      recommendation,
    });
  }

  // 5. Trailing 7-Day Upload Cadence (weight 14)
  {
    const nowMs = now.getTime();
    const sevenDaysAgo = nowMs - 7 * 86_400_000;
    const recentWeekCount = pool.filter((v) => {
      if (!v.publishedAt) return false;
      const ts = Date.parse(v.publishedAt);
      return !Number.isNaN(ts) && ts >= sevenDaysAgo && ts <= nowMs;
    }).length;

    const projectedWeekCount = recentWeekCount + 1;
    let score = Math.max(10, projectedWeekCount * 11);
    if (projectedWeekCount >= 6) {
      score = 88;
    } else if (projectedWeekCount >= 4) {
      score = 54;
    }

    const finalScore = clampRiskScore(score);
    const metric = `${projectedWeekCount} uploads in 7d (incl. draft)`;
    const evidence = `${recentWeekCount} uploads detected in the past 7 days; publishing this draft puts weekly velocity at ${projectedWeekCount} uploads/week.`;
    const recommendation =
      finalScore >= 65
        ? 'Pause automated daily uploads and space releases to 1–3 higher-craft videos/week to stay clear of mass-production flags.'
        : finalScore >= 35
          ? 'Cadence is elevated this week; ensure this upload brings distinct research or creative framing.'
          : 'Publishing cadence is within a safe human-craft range (1–3 uploads/week).';

    if (finalScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'upload_cadence',
      name: 'Publishing Velocity Guard',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 14,
      metricValue: metric,
      evidence,
      recommendation,
    });
  }

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const weightedRisk = checks.reduce((sum, c) => sum + c.riskScore * c.weight, 0);
  const riskScore = clampRiskScore(totalWeight > 0 ? weightedRisk / totalWeight : 0);
  const flightScore = clampRiskScore(100 - riskScore);
  const redFlags = checks.filter((c) => c.status === 'high_risk').length;

  let verdict: PrePublishVerdict = 'caution_revise';
  if (flightScore >= 70 && redFlags === 0) {
    verdict = 'clear_for_takeoff';
  } else if (flightScore < 45 || redFlags >= 2) {
    verdict = 'hold_high_risk';
  }

  return {
    channel: input.channel,
    draftTitle: input.draftTitle,
    flightScore,
    riskScore,
    verdict,
    closestThumbnailMatch,
    closestTitleMatch,
    checks,
    actionChecklist:
      checklist.length > 0
        ? checklist
        : ['Packaging and cadence look well-differentiated. Ready to publish.'],
    comparedVideosCount: pool.length,
    checkedAt: now.toISOString(),
  };
}
