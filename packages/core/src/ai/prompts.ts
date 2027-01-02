import type {
  AiAnalysisRecord,
  AiTaskType,
  CommentMiningResult,
  DemonetizationAuditResult,
  EnrichedVideo,
  TranscriptResult,
  VideoHeatmapResult,
} from '../types.js';
import { formatCompactNumber, formatDuration, formatMultiplier } from '../format.js';

export interface BuiltPrompt {
  systemPrompt: string;
  userPrompt: string;
  needsImage: boolean;
}

export interface AiPromptExtraIntel {
  heatmap?: VideoHeatmapResult | null;
  comments?: CommentMiningResult | null;
  channelTopTitles?: string[];
}

function formatExtraIntelBlock(extraIntel?: AiPromptExtraIntel): string {
  if (!extraIntel) return '';
  const sections: string[] = [];

  if (extraIntel.heatmap?.available && extraIntel.heatmap.peaks.length > 0) {
    const peaksLines = extraIntel.heatmap.peaks
      .slice(0, 4)
      .map(
        (p) =>
          `  - Peak #${p.rank} @ ${p.timestampLabel} (intensity ${(p.intensity * 100).toFixed(0)}%): "${p.transcriptExcerpt.slice(0, 160)}"`,
      )
      .join('\n');
    sections.push(
      `MOST REPLAYED HEATMAP PEAKS (hook intensity: ${extraIntel.heatmap.hookIntensity !== null ? `${Math.round(extraIntel.heatmap.hookIntensity * 100)}%` : 'n/a'}):\n${peaksLines}`,
    );
  }

  if (extraIntel.comments?.available) {
    const questions = extraIntel.comments.unansweredQuestions
      .slice(0, 4)
      .map((c) => `  - Q (${c.likeCount} likes): "${c.text.slice(0, 140)}"`)
      .join('\n');
    const painPoints = extraIntel.comments.painPointsAndRequests
      .slice(0, 4)
      .map((c) => `  - Request (${c.likeCount} likes): "${c.text.slice(0, 140)}"`)
      .join('\n');
    const clusters = extraIntel.comments.ideaClusters
      .slice(0, 3)
      .map((cl) => `  - Cluster "${cl.topic}" (${cl.mentions} mentions): ${cl.suggestedAngle}`)
      .join('\n');

    const commentParts = [questions, painPoints, clusters].filter(Boolean);
    if (commentParts.length > 0) {
      sections.push(
        `AUDIENCE COMMENT SIGNALS (${extraIntel.comments.totalSampled} sampled):\n${commentParts.join('\n')}`,
      );
    }
  }

  if (extraIntel.channelTopTitles && extraIntel.channelTopTitles.length > 0) {
    const topLines = extraIntel.channelTopTitles
      .slice(0, 8)
      .map((t, idx) => `  ${idx + 1}. ${t}`)
      .join('\n');
    sections.push(`CHANNEL RECENT TOP-PERFORMING TITLES:\n${topLines}`);
  }

  if (sections.length === 0) return '';
  return `\nADDITIONAL AUDIENCE & CHANNEL INTEL:\n${sections.join('\n\n')}\n`;
}

export function buildAiPromptForTask(
  task: AiTaskType,
  enriched: EnrichedVideo,
  transcript?: TranscriptResult | null,
  userNiche?: string,
  extraIntel?: AiPromptExtraIntel,
): BuiltPrompt {
  const { video, channel, outlier, seoAudit } = enriched;
  const transcriptExcerpt = transcript?.available
    ? transcript.fullText.slice(0, 7500)
    : 'Transcript unavailable for this video.';

  const contextBlock = [
    `Video Title: "${video.title}"`,
    `Video ID: ${video.id}`,
    `Channel: ${channel?.title || video.channelTitle || 'Unknown'} (${channel?.handle || ''})`,
    `Channel Subscribers: ${formatCompactNumber(channel?.subscriberCount)}`,
    `Views: ${video.viewCount.toLocaleString('en-US')} (${formatCompactNumber(video.viewCount)})`,
    `Channel Trimmed Median (${outlier.formatCompared}): ${outlier.baselineMedianViews.toLocaleString('en-US')}`,
    `Outlier Multiplier: ${formatMultiplier(outlier.outlierScore)} (${outlier.tier})`,
    `Views Per Hour (VPH): ${outlier.viewsPerHour} vs Channel Median VPH ${outlier.baselineMedianVph} (${outlier.velocityRatio}x velocity)`,
    `Rank in Last 10 Uploads: ${outlier.rankInLast10 ? `${outlier.rankInLast10} of 10` : 'Outside last 10'}`,
    `Duration: ${formatDuration(video.durationSeconds)} (${video.isShort ? 'Short' : 'Long-form'})`,
    `Published: ${video.publishedAt || video.publishedText || 'Unknown'}`,
    `SEO Packaging Score: ${seoAudit.score}/100 (Grade ${seoAudit.grade})`,
    `Description Excerpt: ${(video.description || '').slice(0, 700)}`,
  ].join('\n');

  const extraIntelBlock = formatExtraIntelBlock(extraIntel);

  switch (task) {
    case 'outlier_breakdown':
      return {
        needsImage: false,
        systemPrompt:
          'You are a world-class YouTube Packaging & Content Strategist (inspired by Paddy Galloway and 1of10 outlier research). Always respond with valid JSON matching the requested schema—no markdown outside the JSON object.',
        userPrompt: `Analyze why this YouTube video performed as a ${formatMultiplier(outlier.outlierScore)} outlier compared to its channel's trimmed median baseline.

CONTEXT:
${contextBlock}
${extraIntelBlock}
TRANSCRIPT EXCERPT:
${transcriptExcerpt.slice(0, 4000)}

Return ONLY valid JSON with exact keys:
{
  "summary": "2-3 sentence executive diagnosis of why this video broke out",
  "whyItBlewUp": ["3-5 concrete evidence-backed reasons grounded in title, topic timing, heatmap peaks, and audience demand"],
  "topicVsPackagingSplit": "Explain how much was broad topic demand vs packaging/curiosity execution",
  "curiosityGapMechanism": "Describe the specific open loop or tension created by the title/concept",
  "targetAudienceTrigger": "Who clicked and what emotional/practical payoff they expected",
  "repeatableFramework": "Generalized formula any creator can adapt: e.g. [Constraint] + [High-Stakes Action] + [Unexpected Outcome]",
  "actionableTakeaways": ["3 specific tactical lessons for a creator"]
}`,
      };

    case 'thumbnail_audit':
      return {
        needsImage: true,
        systemPrompt:
          'You are an expert YouTube Thumbnail Creative Director. Inspect the provided thumbnail image alongside the video title and outlier metrics. Respond ONLY with valid JSON matching the requested schema.',
        userPrompt: `Audit this YouTube thumbnail visually and evaluate how well it pairs with the title.

CONTEXT:
${contextBlock}
${extraIntelBlock}
Return ONLY valid JSON with exact keys:
{
  "overallScore": 85,
  "scores": {
    "clarity": 85,
    "contrast": 80,
    "focalPoint": 90,
    "mobileLegibility": 82,
    "curiositySynergy": 88
  },
  "strengths": ["3-4 specific visual strengths you observe in the image"],
  "weaknesses": ["2-3 specific visual weaknesses or clutter risks"],
  "titleThumbnailSynergy": "How the thumbnail complements rather than repeats the title",
  "redesignIdeas": ["2-3 concrete A/B test variations to improve CTR further"]
}`,
      };

    case 'packaging_remix':
      return {
        needsImage: false,
        systemPrompt:
          'You are an elite YouTube Title, Thumbnail & Hook Copywriter. Remixed concepts must avoid generic clickbait and create crisp curiosity gaps. Respond ONLY with valid JSON matching the requested schema.',
        userPrompt: `Deconstruct this outlier video's winning packaging DNA and generate fresh remixes${userNiche ? ` tailored for the creator's niche/topic: "${userNiche}"` : ' for a creator in an adjacent or same niche'}. Incorporate any audience questions, pain points, Most Replayed moments, or channel winning title patterns provided below.

CONTEXT:
${contextBlock}
${extraIntelBlock}
Return ONLY valid JSON with exact keys:
{
  "remixedTitles": [
    { "title": "...", "archetype": "Contrarian / Experiment / Speedrun / Mistake / Breakdown / etc.", "reasoning": "Why it converts" }
  ],
  "thumbnailConcepts": [
    { "concept": "Visual scene description", "visualElements": ["element 1", "element 2"], "textOverlay": "0-3 words max" }
  ],
  "openingHooks": [
    { "style": "Cold Open / Visual Proof / Contrarian Claim", "script": "Word-for-word first 20 seconds spoken hook" }
  ]
}
Generate 8 remixedTitles, 3 thumbnailConcepts, and 3 openingHooks.`,
      };

    case 'hook_pacing':
      return {
        needsImage: false,
        systemPrompt:
          'You are a YouTube Retention & Script Architect. Analyze how the opening seconds confirm the title/thumbnail click promise and open new retention loops. Respond ONLY with valid JSON matching the requested schema.',
        userPrompt: `Analyze the opening hook and narrative pacing of this video using its metadata, Most Replayed heatmap peaks (if available), audience feedback, and transcript.

CONTEXT:
${contextBlock}
${extraIntelBlock}
TRANSCRIPT (PRIORITIZING OPENING):
${transcriptExcerpt}

Return ONLY valid JSON with exact keys:
{
  "hookScore": 84,
  "hookType": "e.g. Immediate Stakes + Visual Payoff Preview",
  "first30SecondsBreakdown": "Detailed critique of how the first 30 seconds validate the title promise and prevent early drop-off",
  "openLoops": ["List specific curiosity loops or questions planted to hold retention"],
  "pacingInsights": ["3-4 observations about structure, transitions, heatmap peaks, and information density"],
  "scriptTemplate": "Fill-in-the-blank 30-second intro script template modeled after this video's structure"
}`,
      };
  }
}

export function parseStructuredAiResponse(
  rawText: string,
): AiAnalysisRecord['result'] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as AiAnalysisRecord['result'];
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(
          cleaned.slice(firstBrace, lastBrace + 1),
        ) as AiAnalysisRecord['result'];
      } catch {
        // Fall through to rawMarkdown fallback
      }
    }
    return { rawMarkdown: rawText };
  }
}

export function buildDemonetizationAiPrompt(
  audit: DemonetizationAuditResult,
  sampleTitles: string[],
  sampleTranscriptOpeners: string[],
  options?: { hasVisualGrid?: boolean },
): { systemPrompt: string; userPrompt: string } {
  const signalSummary = audit.signals
    .map(
      (s) =>
        `- ${s.name}: status=${s.status}, score=${s.riskScore}/100, quality=${s.dataQuality ?? 'verified'}, metric=${s.metricValue} (${s.evidence})`,
    )
    .join('\n');

  const profileLine = audit.detectedChannelProfile
    ? `DETECTED CHANNEL PROFILE: ${audit.detectedChannelProfile}`
    : 'DETECTED CHANNEL PROFILE: standard_longform';

  const confidenceLine = audit.confidence
    ? `AUDIT CONFIDENCE: ${audit.confidence.level} (${audit.confidence.coveragePct}% coverage — ${audit.confidence.verifiedSignals} verified, ${audit.confidence.partialSignals} partial, ${audit.confidence.insufficientSignals} excluded)`
    : '';

  const adSummaryLine = audit.adSuitabilitySummary
    ? `AD-SUITABILITY SAMPLE: ${audit.adSuitabilitySummary.greenCount} Green / ${audit.adSuitabilitySummary.yellowCount} Yellow / ${audit.adSuitabilitySummary.redCount} Red`
    : '';

  const yppLine = audit.yppEligibility
    ? `YPP ELIGIBILITY SNAPSHOT: Tier 1 Subs ${audit.yppEligibility.tier1.subscribersPct}% (${audit.yppEligibility.tier1.uploadsLast90Days}/3 uploads in 90d, status=${audit.yppEligibility.tier1.eligibleStatus}) | Tier 2 Subs ${audit.yppEligibility.tier2.subscribersPct}% (status=${audit.yppEligibility.tier2.eligibleStatus})`
    : '';

  const visualGridBlock = options?.hasVisualGrid
    ? '\nVISUAL CONTACT SHEET ATTACHED: A 3×3 composite grid of up to 9 recent channel thumbnails is attached as an image. Visually inspect layout repetition, text clutter, human presence, AI-slop templates, and brand consistency.\n'
    : '';

  const visualGridJsonLine = options?.hasVisualGrid
    ? '  "visualGridAssessment": "2-3 sentences evaluating the attached 3x3 thumbnail grid (layout diversity, human presence, text clutter, template risk)",\n'
    : '';

  return {
    systemPrompt:
      'You are a YouTube Partner Program (YPP) Monetization Compliance & Content Quality Reviewer trained on YouTube\'s July 2025 Inauthentic Content policy update, Reused Content guidelines, Advertiser-Friendly ("Yellow Dollar") standards, YMYL (Your Money Your Life) credibility standards, and Altered/Synthetic Content AI Disclosure rules. Evaluate risks objectively based on empirical channel signals, never penalize missing transcripts, and provide concrete video-level rewrites. Respond ONLY with valid JSON.',
    userPrompt: `Review this YouTube channel's 9-signal YPP compliance audit under YouTube's July 2025 Inauthentic Content, Reused Content, Advertiser-Friendly, YMYL, and AI Disclosure policies.

CHANNEL: ${audit.channel.title} (${audit.channel.handle || audit.channel.id})
${profileLine}
${confidenceLine}
${adSummaryLine}
${yppLine}
OVERALL RISK SCORE: ${audit.overallRiskScore}/100 (${audit.verdict})
SAMPLED VIDEOS: ${audit.sampledVideosCount} | THUMBNAILS: ${audit.sampledThumbnailsCount} | TRANSCRIPTS: ${audit.sampledTranscriptsCount}
${visualGridBlock}
9 SIGNALS:
${signalSummary}

RECENT TITLES:
${sampleTitles.slice(0, 12).map((t, i) => `${i + 1}. ${t}`).join('\n')}

TRANSCRIPT OPENERS:
${sampleTranscriptOpeners.length > 0 ? sampleTranscriptOpeners.map((o, i) => `Video ${i + 1}: "${o}"`).join('\n') : 'No transcripts sampled.'}

Return ONLY valid JSON with exact keys:
{
  "reviewerPerspective": "2-3 sentences explaining how a YPP human reviewer and automated Inauthentic Content classifier perceive this channel today",
${visualGridJsonLine}  "topTriggers": ["2-4 concrete risk triggers grounded in the signals, or 'No major repetitive triggers detected'"],
  "channelStrengths": ["2-3 originality, voice, or brand strengths protecting monetization"],
  "thirtyDayActionPlan": ["3-5 concrete changes to reduce policy risk over the next 30 days"],
  "policyComplianceSummary": {
    "inauthenticContentRisk": "Assessment under YouTube's July 2025 Inauthentic Content (mass-produced/templated) policy",
    "reusedContentRisk": "Assessment of compilation, clip-reuse, or transformative commentary compliance",
    "ymylWarning": "Specific warning if finance/crypto/medical/legal/politics claims lack author transparency, or null if not applicable",
    "aiDisclosureNote": "Guidance on YouTube's Altered or Synthetic Content disclosure checkbox for this channel"
  },
  "videoRewrites": [
    {
      "videoTitle": "Exact title copied from RECENT TITLES above",
      "issue": "Specific repetitive, templated, or policy-risk issue on this video",
      "suggestedTitle": "Stronger, differentiated human-angle title",
      "suggestedAngle": "How to add original perspective, proof, or transformative framing"
    }
  ]
}
Include 2-4 specific items in "videoRewrites" referencing real titles from RECENT TITLES above.`,
  };
}
