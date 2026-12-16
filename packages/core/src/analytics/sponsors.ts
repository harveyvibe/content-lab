import { createHash } from 'node:crypto';
import type {
  SponsorIntelResult,
  SponsorPlacementBucket,
  SponsorSegmentItem,
  TranscriptSegment,
} from '../types.js';

export interface RawSponsorBlockSegment {
  uuid: string;
  category: string;
  actionType: string;
  segment: [number, number];
}

const SOCIAL_NON_SPONSOR_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'twitter.com',
  'x.com',
  'instagram.com',
  'www.instagram.com',
  'tiktok.com',
  'www.tiktok.com',
  'discord.gg',
  'discord.com',
  'github.com',
  'facebook.com',
  'www.facebook.com',
  'linkedin.com',
  'www.linkedin.com',
  'patreon.com',
  'www.patreon.com',
  'ko-fi.com',
  'buymeacoffee.com',
  'twitch.tv',
  'www.twitch.tv',
  'reddit.com',
  'www.reddit.com',
]);

export async function fetchSponsorBlockSegments(
  videoId: string,
): Promise<RawSponsorBlockSegment[]> {
  const prefix = createHash('sha256')
    .update(videoId)
    .digest('hex')
    .slice(0, 4);
  const categories = encodeURIComponent(
    JSON.stringify([
      'sponsor',
      'selfpromo',
      'interaction',
      'intro',
      'outro',
      'poi_highlight',
    ]),
  );
  const url = `https://sponsor.ajay.app/api/skipSegments/${prefix}?service=YouTube&categories=${categories}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const payload = (await res.json()) as Array<{
      videoID?: string;
      segments?: Array<{
        UUID?: string;
        category?: string;
        actionType?: string;
        segment?: number[];
      }>;
    }>;
    if (!Array.isArray(payload)) return [];

    const match = payload.find((entry) => entry.videoID === videoId);
    if (!match || !Array.isArray(match.segments)) return [];

    const normalized: RawSponsorBlockSegment[] = [];
    for (const seg of match.segments) {
      if (
        !Array.isArray(seg.segment) ||
        seg.segment.length < 2 ||
        typeof seg.segment[0] !== 'number' ||
        typeof seg.segment[1] !== 'number'
      ) {
        continue;
      }
      normalized.push({
        uuid: seg.UUID || `${seg.category || 'seg'}-${seg.segment[0]}`,
        category: seg.category || 'sponsor',
        actionType: seg.actionType || 'skip',
        segment: [seg.segment[0], seg.segment[1]],
      });
    }
    return normalized;
  } catch {
    return [];
  }
}

function extractTranscriptWindow(
  segments: TranscriptSegment[],
  startSec: number,
  endSec: number,
): string {
  if (segments.length === 0) return '';
  const startMs = startSec * 1000;
  const endMs = endSec * 1000;
  return segments
    .filter((s) => s.endMs >= startMs && s.startMs <= endMs)
    .map((s) => s.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

function classifyPlacementBucket(pct: number | null): SponsorPlacementBucket {
  if (pct === null) return 'none';
  if (pct < 10) return 'pre_roll';
  if (pct < 35) return 'early_mid';
  if (pct < 70) return 'mid_roll';
  return 'late_roll';
}

export function analyzeSponsorIntelligence(input: {
  videoId: string;
  segments: RawSponsorBlockSegment[];
  description: string | null;
  transcriptSegments?: TranscriptSegment[];
  durationSeconds?: number;
}): SponsorIntelResult {
  const transcriptSegs = input.transcriptSegments ?? [];
  const duration = input.durationSeconds ?? 0;

  const segments: SponsorSegmentItem[] = input.segments.map((seg) => {
    const startSec = Math.round(seg.segment[0] * 10) / 10;
    const endSec = Math.round(seg.segment[1] * 10) / 10;
    const durationSec = Math.max(
      0,
      Math.round((endSec - startSec) * 10) / 10,
    );
    const placementPct =
      duration > 0
        ? Math.min(100, Math.round((startSec / duration) * 1000) / 10)
        : null;
    return {
      uuid: seg.uuid,
      category: seg.category,
      actionType: seg.actionType,
      startSec,
      endSec,
      durationSec,
      placementPct,
      transcriptExcerpt: extractTranscriptWindow(
        transcriptSegs,
        startSec,
        endSec,
      ),
    };
  });

  const paidSegments = segments.filter((s) => s.category === 'sponsor');
  const totalSponsorSeconds =
    Math.round(paidSegments.reduce((sum, s) => sum + s.durationSec, 0) * 10) /
    10;
  const sponsorSharePct =
    duration > 0
      ? Math.min(100, Math.round((totalSponsorSeconds / duration) * 1000) / 10)
      : 0;

  const primarySponsor = paidSegments[0];
  const placementBucket = primarySponsor
    ? classifyPlacementBucket(primarySponsor.placementPct)
    : 'none';

  const description = input.description ?? '';
  const urlMatches = description.match(/https?:\/\/[^\s)>\]]+/gi) ?? [];
  const promoDomainSet = new Set<string>();
  const brandSet = new Set<string>();

  for (const rawUrl of urlMatches) {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
      if (!host || SOCIAL_NON_SPONSOR_HOSTS.has(host)) continue;
      if (SOCIAL_NON_SPONSOR_HOSTS.has(`www.${host}`)) continue;
      promoDomainSet.add(host);
    } catch {
      // Ignore malformed URLs
    }
  }

  const couponSet = new Set<string>();
  const couponRegex = /\b(?:code|coupon|promo)\s*[:#]?\s*([A-Z0-9_-]{3,20})\b/gi;
  let couponMatch: RegExpExecArray | null;
  while ((couponMatch = couponRegex.exec(description)) !== null) {
    const code = couponMatch[1]?.trim();
    if (code) couponSet.add(code.toUpperCase());
  }

  const brandTexts = [
    description,
    ...paidSegments.map((s) => s.transcriptExcerpt),
  ].filter(Boolean);

  const brandRegex =
    /(?:[Ss]ponsored\s+by|[Tt]hanks\s+to|[Bb]rought\s+to\s+you\s+by|[Pp]artnered\s+with|[Cc]heck\s+out)\s+([A-Z][A-Za-z0-9&-]+(?:\.[a-z]{2,})?(?:\s+[A-Z][A-Za-z0-9&-]+)?)/g;
  const seenBrandsLower = new Set<string>();
  for (const txt of brandTexts) {
    brandRegex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = brandRegex.exec(txt)) !== null) {
      const candidate = m[1]?.replace(/[.,!?;:]+$/, '').trim();
      if (candidate && candidate.length >= 2) {
        const lower = candidate.toLowerCase();
        if (!seenBrandsLower.has(lower)) {
          seenBrandsLower.add(lower);
          brandSet.add(candidate);
        }
      }
    }
  }

  // Fallback brand cues from promo domains when explicit sponsor phrase or paid segment exists
  if (paidSegments.length > 0 || couponSet.size > 0) {
    for (const domain of promoDomainSet) {
      const root = domain.split('.')[0];
      if (
        root &&
        root.length >= 3 &&
        !['bit', 'geni', 'amzn', 'tinyurl'].includes(root) &&
        !seenBrandsLower.has(root.toLowerCase())
      ) {
        seenBrandsLower.add(root.toLowerCase());
        brandSet.add(root.charAt(0).toUpperCase() + root.slice(1));
      }
    }
  }

  const hasPaidSponsor =
    paidSegments.length > 0 || brandSet.size > 0 || couponSet.size > 0;

  const sourceNotes: string[] = [];
  if (segments.length > 0) {
    sourceNotes.push(
      `SponsorBlock returned ${segments.length} community-tagged segment(s) (${paidSegments.length} paid sponsor).`,
    );
  } else {
    sourceNotes.push('No SponsorBlock segments submitted for this video.');
  }
  if (promoDomainSet.size > 0) {
    sourceNotes.push(
      `Extracted ${promoDomainSet.size} non-social outbound domain(s) from description.`,
    );
  }

  return {
    videoId: input.videoId,
    hasPaidSponsor,
    totalSponsorSeconds,
    sponsorSharePct,
    placementBucket,
    detectedBrands: Array.from(brandSet).slice(0, 8),
    promoDomains: Array.from(promoDomainSet).slice(0, 10),
    couponCodes: Array.from(couponSet).slice(0, 8),
    segments,
    sourceNotes,
  };
}
