import type {
  ChannelSummary,
  PrePublishCheckItem,
  PrePublishFlightResult,
  PrePublishVerdict,
  TranscriptResult,
  VideoRecord,
} from '../types.js';
import { evaluateAdSuitabilityRisk } from './ad-suitability.js';
import {
  clampRiskScore,
  computeJaccardSimilarity,
  DEMONETIZATION_AI_CLICHES,
  DEMONETIZATION_BOILERPLATE_OPENERS,
  DEMONETIZATION_OPINION_MARKERS,
  detectChannelProfile,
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

function extractBigrams(words: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < words.length - 1; i += 1) {
    out.add(`${words[i]} ${words[i + 1]}`);
  }
  return out;
}

/**
 * Evaluate a draft video (title, optional thumbnail, script, and duration)
 * against a channel's recent upload baseline before publishing (v2):
 * - Excludes omitted optional inputs from the weighted risk denominator
 * - Checks bigram + niche-anchor title originality
 * - Evaluates Advertiser-Friendly ("Yellow Dollar") & first-15s triggers
 * - Calibrates runtime monotony and cadence to channel profile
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

  // 1. Thumbnail Visual Similarity (weight 24)
  let closestThumbnailMatch: PrePublishFlightResult['closestThumbnailMatch'] =
    null;
  let thumbRiskScore = 0;
  let thumbDataQuality: 'verified' | 'partial' | 'insufficient' = 'insufficient';
  {
    const comp = input.thumbnailComparison;
    let metric = 'Not provided (excluded)';
    let evidence =
      'No draft thumbnail supplied — excluded from weighted Flight Score so missing optional inputs do not distort risk.';
    let recommendation =
      'Upload or link your draft thumbnail before publishing to verify visual separation against your last 10 videos.';

    if (comp && comp.maxSimilarity !== null) {
      thumbDataQuality = pool.length >= 5 ? 'verified' : 'partial';
      const maxPct = Math.round(comp.maxSimilarity * 100);
      const avgPct =
        comp.avgSimilarity !== null ? Math.round(comp.avgSimilarity * 100) : maxPct;
      metric = `${maxPct}% peak · ${avgPct}% avg match`;

      if (comp.maxSimilarity >= 0.78) {
        thumbRiskScore = 88;
      } else if (comp.maxSimilarity >= 0.67) {
        thumbRiskScore = 54;
      } else {
        thumbRiskScore = Math.max(8, (comp.maxSimilarity - 0.32) * 95);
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
        ? `Closest match is "${matched.title}" at ${maxPct}% structural similarity (avg ${avgPct}% across recent thumbnails).`
        : `Compared against recent channel thumbnails: peak similarity ${maxPct}%, average ${avgPct}%.`;
      recommendation =
        thumbRiskScore >= 65
          ? 'Redesign the focal composition, background color palette, and text placement so this thumbnail clearly breaks away from recent uploads.'
          : thumbRiskScore >= 35
            ? 'Shift background hue or subject framing slightly to create stronger feed separation from your closest previous upload.'
            : 'Visual composition is cleanly differentiated from recent channel thumbnails.';
    }

    const finalScore = clampRiskScore(thumbRiskScore);
    thumbRiskScore = finalScore;
    if (thumbDataQuality !== 'insufficient' && finalScore >= 35) {
      checklist.push(recommendation);
    }
    checks.push({
      id: 'thumbnail_similarity',
      name: 'Draft Thumbnail Differentiation',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 24,
      metricValue: metric,
      evidence,
      recommendation,
      dataQuality: thumbDataQuality,
    });
  }

  // 2. Title Repetition & Bigram Formula Check (weight 20)
  let closestTitleMatch: PrePublishFlightResult['closestTitleMatch'] = null;
  let titleRiskScore = 0;
  {
    const draftWords = tokenizeContentWords(input.draftTitle);
    const catalogWordCounts = new Map<string, number>();
    for (const v of pool) {
      for (const w of new Set(tokenizeContentWords(v.title))) {
        catalogWordCounts.set(w, (catalogWordCounts.get(w) ?? 0) + 1);
      }
    }
    const topAnchorEntry = [...catalogWordCounts.entries()].sort(
      (a, b) => b[1] - a[1],
    )[0];
    const nicheAnchor =
      topAnchorEntry && topAnchorEntry[1] >= Math.max(3, pool.length * 0.4)
        ? topAnchorEntry[0]
        : null;

    const stripAnchor = (words: string[]) =>
      nicheAnchor && words.length > 2
        ? words.filter((w) => w !== nicheAnchor)
        : words;

    const draftFiltered = stripAnchor(draftWords);
    const draftTokens = new Set(draftFiltered);
    const draftBigrams = extractBigrams(draftWords);
    const draftPrefix =
      draftWords.length >= 2 ? `${draftWords[0]} ${draftWords[1]}` : '';

    let maxCombined = 0;
    let simSum = 0;
    let prefixHits = 0;

    for (const v of pool) {
      const vWords = tokenizeContentWords(v.title);
      const tokSim = computeJaccardSimilarity(
        draftTokens,
        new Set(stripAnchor(vWords)),
      );
      const biSim = computeJaccardSimilarity(
        draftBigrams,
        extractBigrams(vWords),
      );
      const combinedSim = 0.55 * tokSim + 0.45 * biSim;
      simSum += combinedSim;
      if (combinedSim > maxCombined) {
        maxCombined = combinedSim;
        closestTitleMatch = {
          videoId: v.id,
          title: v.title,
          similarity: Math.round(combinedSim * 1000) / 1000,
        };
      }
      if (draftPrefix && vWords.length >= 2 && `${vWords[0]} ${vWords[1]}` === draftPrefix) {
        prefixHits += 1;
      }
    }

    const avgSim = pool.length > 0 ? simSum / pool.length : 0;
    const isLongTruncated = input.draftTitle.trim().length > 72;
    let rawScore = maxCombined * 105 + avgSim * 70 + Math.min(24, prefixHits * 9);
    if (isLongTruncated) rawScore += 8;
    if (maxCombined >= 0.6) rawScore = Math.max(rawScore, 78);

    titleRiskScore = clampRiskScore(rawScore);
    const metric = `${Math.round(maxCombined * 100)}% peak · ${Math.round(avgSim * 100)}% avg match`;
    const evidence = closestTitleMatch
      ? `Closest recent title: "${closestTitleMatch.title}" (${Math.round(maxCombined * 100)}% unigram+bigram match, ${prefixHits} matching 2-word openers${nicheAnchor ? `; single niche anchor "${nicheAnchor}" excluded` : ''}).`
      : 'No recent channel titles to compare against.';
    const recommendation =
      titleRiskScore >= 65
        ? 'Rewrite the title using a fresh curiosity archetype (experiment, contrarian take, or case study) instead of echoing an earlier upload.'
        : titleRiskScore >= 35
          ? 'Swap the opening 2–3 words so your feed hook does not read like a recurring template.'
          : 'Title phrasing is distinct from your recent channel catalog.';

    if (titleRiskScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'title_repetition',
      name: 'Title Originality vs Recent Catalog',
      status: riskStatusFromScore(titleRiskScore),
      riskScore: titleRiskScore,
      weight: 20,
      metricValue: metric,
      evidence,
      recommendation,
      dataQuality: pool.length >= 4 ? 'verified' : 'partial',
    });
  }

  // 3. Script Originality, AI Clichés & Human Opinion (weight 20)
  {
    const script = (input.draftScript ?? '').trim();
    let score = 0;
    let dataQuality: 'verified' | 'partial' | 'insufficient' = 'insufficient';
    let metric = 'Not provided (excluded)';
    let evidence =
      'No draft script supplied — excluded from weighted Flight Score so missing optional inputs do not distort risk.';
    let recommendation =
      'Paste at least the first 100 words of your draft script to verify hook uniqueness, opinion density, and opening ad safety.';

    if (script.length >= 30) {
      dataQuality = input.recentTranscripts.some((t) => t.transcript.available)
        ? 'verified'
        : 'partial';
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
    if (dataQuality !== 'insufficient' && finalScore >= 35) {
      checklist.push(recommendation);
    }
    checks.push({
      id: 'script_originality',
      name: 'Script Originality & Human Stance',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 20,
      metricValue: metric,
      evidence,
      recommendation,
      dataQuality,
    });
  }

  // 4. Advertiser-Friendly & Policy Trigger Check (weight 16)
  const adSuitability = evaluateAdSuitabilityRisk({
    title: input.draftTitle,
    draftScript: input.draftScript,
    madeForKids: input.channel.madeForKids,
    topicCategories: input.channel.topicCategories,
  });
  {
    const hasScript = Boolean(
      input.draftScript && input.draftScript.trim().length >= 20,
    );
    const adRiskScore = clampRiskScore(100 - adSuitability.score);
    const adUnmeasuredTitleOnly = !hasScript && adRiskScore === 0;
    const adMetric = adUnmeasuredTitleOnly
      ? 'Title only (no script provided)'
      : adSuitability.monetizationForecast === 'green_full_ads'
        ? 'Green (Full Ads)'
        : adSuitability.monetizationForecast === 'yellow_limited_ads'
          ? 'Yellow (Limited Ads Risk)'
          : 'Red (Policy Hold Risk)';
    const firstFix = adUnmeasuredTitleOnly
      ? 'Add a draft script or opening 15 seconds to run the full Advertiser-Friendly scan.'
      : adSuitability.flags[0]?.fixSuggestion ??
        'Title and opening script appear clear of major Advertiser-Friendly triggers.';

    if (!adUnmeasuredTitleOnly && (adRiskScore >= 35 || adSuitability.monetizationForecast !== 'green_full_ads')) {
      checklist.push(firstFix);
    }

    const adStatus =
      adSuitability.monetizationForecast === 'red_policy_hold'
        ? 'high_risk'
        : adSuitability.monetizationForecast === 'yellow_limited_ads'
          ? adRiskScore >= 65
            ? 'high_risk'
            : 'warning'
          : riskStatusFromScore(adRiskScore);

    checks.push({
      id: 'ad_suitability',
      name: 'Advertiser-Friendly & First-15s Check',
      status: adStatus,
      riskScore: adRiskScore,
      weight: hasScript ? 16 : 8,
      metricValue: adMetric,
      evidence: adSuitability.summary,
      recommendation: firstFix,
      dataQuality: hasScript
        ? 'verified'
        : adUnmeasuredTitleOnly
          ? 'insufficient'
          : 'partial',
    });
  }

  const hasPackagingRepetition =
    (thumbRiskScore >= 55 && thumbDataQuality !== 'insufficient') ||
    titleRiskScore >= 55;

  // 5. Duration Monotony Check (weight 10) — profile-aware
  let durationCv: number | null = null;
  {
    const recentDurations = pool
      .map((v) => v.durationSeconds)
      .filter((d) => d > 0);
    const combined =
      input.draftDurationSeconds && input.draftDurationSeconds > 0
        ? [...recentDurations, input.draftDurationSeconds]
        : recentDurations;

    let score = 0;
    let dataQuality: 'verified' | 'partial' | 'insufficient' = 'insufficient';
    let metric = 'Insufficient runtime history';
    let evidence = 'Fewer than 4 historical durations available.';
    let recommendation =
      'Let topic complexity shape video duration naturally instead of forcing fixed lengths.';

    if (combined.length >= 4) {
      dataQuality = combined.length >= 8 ? 'verified' : 'partial';
      const mean = combined.reduce((s, d) => s + d, 0) / combined.length;
      const variance =
        combined.reduce((s, d) => s + (d - mean) ** 2, 0) / combined.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
      durationCv = cv;

      metric = `CV ${(cv * 100).toFixed(0)}%${input.draftDurationSeconds ? ` (draft ${Math.round(input.draftDurationSeconds / 60)}m)` : ''}`;
      if (cv < 0.13) {
        score = hasPackagingRepetition ? 84 : 40;
        recommendation = hasPackagingRepetition
          ? 'Tight runtimes paired with repetitive packaging resemble automated factory pacing — adjust this edit by +/- 35%.'
          : 'Disciplined target runtime is acceptable while titles and thumbnails remain diverse; occasionally vary pacing.';
      } else if (cv < 0.24) {
        score = hasPackagingRepetition ? 48 : 26;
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
    if (dataQuality !== 'insufficient' && finalScore >= 35) {
      checklist.push(recommendation);
    }
    checks.push({
      id: 'duration_monotony',
      name: 'Runtime Diversity Check',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 10,
      metricValue: metric,
      evidence,
      recommendation,
      dataQuality,
    });
  }

  // 6. Trailing 7-Day Upload Cadence (weight 10) — profile-aware
  {
    const nowMs = now.getTime();
    const sevenDaysAgo = nowMs - 7 * 86_400_000;
    const recentWeekCount = pool.filter((v) => {
      if (!v.publishedAt) return false;
      const ts = Date.parse(v.publishedAt);
      return !Number.isNaN(ts) && ts >= sevenDaysAgo && ts <= nowMs;
    }).length;

    const projectedWeekCount = recentWeekCount + 1;
    const channelProfile = detectChannelProfile(
      input.channel,
      sorted,
      pool,
      recentWeekCount,
      hasPackagingRepetition,
    );
    const shortGenericFactory =
      durationCv !== null &&
      durationCv < 0.14 &&
      (!input.channel.description || input.channel.description.trim().length < 50);

    let score = Math.max(10, projectedWeekCount * 10);
    if (projectedWeekCount >= 6) {
      score =
        hasPackagingRepetition || shortGenericFactory
          ? 88
          : channelProfile === 'daily_news_or_gaming'
            ? 38
            : 44;
    } else if (projectedWeekCount >= 4) {
      score = hasPackagingRepetition ? 54 : 30;
    }

    const finalScore = clampRiskScore(score);
    const metric = `${projectedWeekCount} uploads in 7d (incl. draft)`;
    const evidence = `${recentWeekCount} uploads detected in the past 7 days; publishing this draft puts weekly velocity at ${projectedWeekCount} uploads/week (${channelProfile.replace(/_/g, ' ')} profile).`;
    const recommendation =
      finalScore >= 65
        ? 'Pause automated daily uploads and space releases to 1–3 higher-craft videos/week to stay clear of mass-production flags.'
        : finalScore >= 35
          ? 'Cadence is elevated this week; ensure this upload brings distinct research, commentary, and fresh packaging.'
          : 'Publishing cadence is within a safe human-craft range.';

    if (finalScore >= 35) checklist.push(recommendation);
    checks.push({
      id: 'upload_cadence',
      name: 'Publishing Velocity Guard',
      status: riskStatusFromScore(finalScore),
      riskScore: finalScore,
      weight: 10,
      metricValue: metric,
      evidence,
      recommendation,
      dataQuality: pool.some((v) => v.publishedAt) ? 'verified' : 'partial',
    });
  }

  // Exclude insufficient-data optional checks from weighted risk denominator!
  const scoredChecks = checks.filter((c) => c.dataQuality !== 'insufficient');
  const totalWeight = scoredChecks.reduce((sum, c) => sum + c.weight, 0);
  const weightedRisk = scoredChecks.reduce(
    (sum, c) => sum + c.riskScore * c.weight,
    0,
  );
  const riskScore = clampRiskScore(
    totalWeight > 0 ? weightedRisk / totalWeight : 0,
  );
  const flightScore = clampRiskScore(100 - riskScore);
  const redFlags = scoredChecks.filter((c) => c.status === 'high_risk').length;

  let verdict: PrePublishVerdict = 'caution_revise';
  if (
    flightScore < 45 ||
    redFlags >= 2 ||
    adSuitability.monetizationForecast === 'red_policy_hold'
  ) {
    verdict = 'hold_high_risk';
  } else if (
    flightScore >= 70 &&
    redFlags === 0 &&
    adSuitability.monetizationForecast === 'green_full_ads'
  ) {
    verdict = 'clear_for_takeoff';
  }

  const coverageSummary = `${scoredChecks.length}/${checks.length} checks scored (omitted optional inputs excluded from score).`;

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
        : ['Packaging, ad-suitability, and cadence look well-differentiated. Ready to publish.'],
    comparedVideosCount: pool.length,
    adSuitability,
    coverageSummary,
    checkedAt: now.toISOString(),
  };
}
