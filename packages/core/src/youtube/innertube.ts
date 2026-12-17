import { Innertube } from 'youtubei.js';
import type {
  ChannelSummary,
  HeatmapMarkerPoint,
  TranscriptResult,
  TranscriptSegment,
  UploadDateFilter,
  VideoCommentItem,
  VideoRecord,
} from '../types.js';
import { extractHeatmapMarkersFromVideoInfo } from '../analytics/heatmap.js';
import {
  buildThumbnailFallbackUrl,
  parseChannelInput,
  parseDurationText,
  parseRelativeDateToIso,
  parseViewCountText,
} from './parser.js';
import { youtubeFetch } from './transport.js';

const fastClients = new Map<string, Promise<Innertube>>();
const playerClients = new Map<string, Promise<Innertube>>();

function getFastInnertube(lang = 'en', location = 'US'): Promise<Innertube> {
  const key = `${lang}:${location}`;
  let existing = fastClients.get(key);
  if (!existing) {
    existing = Innertube.create({
      lang,
      location,
      retrieve_player: false,
      generate_session_locally: true,
      fetch: youtubeFetch,
    }).catch((err) => {
      fastClients.delete(key);
      throw err;
    });
    fastClients.set(key, existing);
  }
  return existing;
}

function getPlayerInnertube(lang = 'en', location = 'US'): Promise<Innertube> {
  const key = `${lang}:${location}`;
  let existing = playerClients.get(key);
  if (!existing) {
    existing = Innertube.create({
      lang,
      location,
      retrieve_player: true,
      generate_session_locally: true,
      fetch: youtubeFetch,
    }).catch((err) => {
      playerClients.delete(key);
      throw err;
    });
    playerClients.set(key, existing);
  }
  return existing;
}

function textOf(node: unknown): string {
  if (typeof node === 'string') return node.trim();
  if (node && typeof node === 'object') {
    const obj = node as { text?: unknown; toString?: () => string };
    if (typeof obj.text === 'string') return obj.text.trim();
    if (typeof obj.toString === 'function') {
      const s = obj.toString();
      if (s && s !== '[object Object]') return s.trim();
    }
  }
  return '';
}

function extractLockupParts(node: Record<string, unknown>): string[] {
  const parts: string[] = [];
  const meta = node.metadata as
    | {
        metadata?: {
          metadata_rows?: Array<{
            metadata_parts?: Array<{ text?: unknown }>;
          }>;
        };
      }
    | undefined;
  const rows = meta?.metadata?.metadata_rows;
  if (!Array.isArray(rows)) return parts;

  for (const row of rows) {
    if (!Array.isArray(row.metadata_parts)) continue;
    for (const part of row.metadata_parts) {
      const t = textOf(part?.text);
      if (t) parts.push(t);
    }
  }
  return parts;
}

function looksLikeDateOrRelative(text: string): boolean {
  if (!text) return false;
  return (
    /\b(?:ago|trước|streamed|premiered)\b/i.test(text) ||
    /^[A-Za-z]{3,9}\s+\d{1,2},\s+\d{4}/.test(text) ||
    /^\d+\s*[smhdwy]\s+ago$/i.test(text) ||
    /^\d+\s*mo\s+ago$/i.test(text)
  );
}

function looksLikeViewCount(text: string): boolean {
  if (!text) return false;
  return (
    /\b(?:views?|lượt xem)\b/i.test(text) ||
    /^[\d.,]+\s*[KMBT]$/i.test(text) ||
    /^[\d.,]+\s*(?:Tr|N)$/i.test(text) ||
    /^[\d.,]+$/.test(text)
  );
}

function parseGenericVideoNode(
  rawNode: unknown,
  fallbackChannel?: { id: string; title: string; handle: string | null; avatarUrl: string | null },
): VideoRecord | null {
  if (!rawNode || typeof rawNode !== 'object') return null;
  const node = rawNode as Record<string, unknown>;
  const nowIso = new Date().toISOString();
  const nodeType = String(node.type || '');

  // Case 1: LockupView (used on modern YouTube Channel Videos tabs & some feeds)
  if (nodeType === 'LockupView' || 'content_id' in node) {
    const contentType = String(node.content_type || 'VIDEO');
    if (contentType !== 'VIDEO' && contentType !== 'SHORT' && contentType !== 'UNSPECIFIED') {
      return null;
    }
    const id = typeof node.content_id === 'string' ? node.content_id : '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;

    const metaObj = node.metadata as Record<string, unknown> | undefined;
    const title = textOf(metaObj?.title);
    if (!title) return null;

    const contentImage = node.content_image as
      | { image?: Array<{ url?: string }> }
      | undefined;
    const thumbnailUrl =
      contentImage?.image?.[0]?.url || buildThumbnailFallbackUrl(id, false);

    const durObj = node.duration as { text?: string; seconds?: number } | undefined;
    const durationSeconds =
      typeof durObj?.seconds === 'number' && durObj.seconds > 0
        ? durObj.seconds
        : parseDurationText(durObj?.text);

    const parts = extractLockupParts(node);
    let viewCount = 0;
    let publishedText: string | null = null;
    let parsedChannelTitle = fallbackChannel?.title ?? null;

    for (const part of parts) {
      if (!publishedText && looksLikeDateOrRelative(part)) {
        publishedText = part;
      } else if (viewCount === 0 && looksLikeViewCount(part)) {
        viewCount = parseViewCountText(part);
      } else if (!parsedChannelTitle && !part.startsWith('@')) {
        parsedChannelTitle = part;
      }
    }

    const publishedAt = parseRelativeDateToIso(publishedText);
    const isShort =
      contentType === 'SHORT' ||
      (durationSeconds > 0 && durationSeconds <= 61);

    return {
      id,
      channelId: fallbackChannel?.id || '',
      channelTitle: parsedChannelTitle,
      channelHandle: fallbackChannel?.handle ?? null,
      channelAvatarUrl: fallbackChannel?.avatarUrl ?? null,
      title,
      description: null,
      thumbnailUrl,
      publishedAt,
      publishedText,
      durationSeconds,
      isShort,
      viewCount,
      likeCount: null,
      commentCount: null,
      tags: [],
      source: 'innertube',
      fetchedAt: nowIso,
      updatedAt: nowIso,
    };
  }

  // Case 2: ShortsLockupView (used on Channel Shorts tab)
  if (nodeType === 'ShortsLockupView' || 'on_tap_endpoint' in node) {
    const endpoint = node.on_tap_endpoint as
      | { payload?: { videoId?: string } }
      | undefined;
    const entityId = typeof node.entity_id === 'string' ? node.entity_id : '';
    const entityMatch = entityId.match(/([A-Za-z0-9_-]{11})$/);
    const id = endpoint?.payload?.videoId || entityMatch?.[1] || '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;

    const overlay = node.overlay_metadata as
      | { primary_text?: unknown; secondary_text?: unknown }
      | undefined;
    const a11y = typeof node.accessibility_text === 'string' ? node.accessibility_text : '';
    const title =
      textOf(overlay?.primary_text) ||
      a11y.split(',')[0]?.trim() ||
      `Short ${id}`;

    const viewText = textOf(overlay?.secondary_text) || a11y;
    const viewCount = parseViewCountText(viewText);

    const thumbs = node.thumbnail as Array<{ url?: string }> | undefined;
    const thumbnailUrl = thumbs?.[0]?.url || buildThumbnailFallbackUrl(id, false);

    return {
      id,
      channelId: fallbackChannel?.id || '',
      channelTitle: fallbackChannel?.title ?? null,
      channelHandle: fallbackChannel?.handle ?? null,
      channelAvatarUrl: fallbackChannel?.avatarUrl ?? null,
      title,
      description: null,
      thumbnailUrl,
      publishedAt: null,
      publishedText: null,
      durationSeconds: 45,
      isShort: true,
      viewCount,
      likeCount: null,
      commentCount: null,
      tags: [],
      source: 'innertube',
      fetchedAt: nowIso,
      updatedAt: nowIso,
    };
  }

  // Case 3: Video / GridVideo / CompactVideo
  const id =
    (typeof node.video_id === 'string' && node.video_id) ||
    (typeof node.id === 'string' && node.id) ||
    '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;

  const title = textOf(node.title);
  if (!title) return null;

  const thumbs = node.thumbnails as Array<{ url?: string }> | undefined;
  const thumbnailUrl = thumbs?.[0]?.url || buildThumbnailFallbackUrl(id, false);

  const durRaw = node.duration;
  let durationSeconds = 0;
  if (durRaw && typeof durRaw === 'object' && 'seconds' in durRaw) {
    const s = (durRaw as { seconds?: unknown }).seconds;
    if (typeof s === 'number') durationSeconds = s;
  } else {
    durationSeconds = parseDurationText(
      textOf(durRaw) || textOf(node.length_text),
    );
  }

  const viewsRaw =
    textOf(node.view_count) ||
    textOf(node.views) ||
    textOf(node.short_view_count);
  const viewCount = parseViewCountText(viewsRaw);

  const publishedText = textOf(node.published) || null;
  const publishedAt = parseRelativeDateToIso(publishedText);

  const author = node.author as
    | {
        id?: string;
        name?: string;
        thumbnails?: Array<{ url?: string }>;
        endpoint?: { payload?: { canonicalBaseUrl?: string } };
      }
    | undefined;

  const channelId = author?.id || fallbackChannel?.id || '';
  const channelTitle = author?.name || fallbackChannel?.title || null;
  const canonicalBase = author?.endpoint?.payload?.canonicalBaseUrl;
  const channelHandle =
    canonicalBase && canonicalBase.startsWith('/@')
      ? canonicalBase.slice(1)
      : (fallbackChannel?.handle ?? null);
  const channelAvatarUrl =
    author?.thumbnails?.[0]?.url || fallbackChannel?.avatarUrl || null;

  const isShort =
    nodeType === 'ReelItem' ||
    (durationSeconds > 0 && durationSeconds <= 61);

  return {
    id,
    channelId,
    channelTitle,
    channelHandle,
    channelAvatarUrl,
    title,
    description: textOf(node.description_snippet) || null,
    thumbnailUrl,
    publishedAt,
    publishedText,
    durationSeconds,
    isShort,
    viewCount,
    likeCount: null,
    commentCount: null,
    tags: [],
    source: 'innertube',
    fetchedAt: nowIso,
    updatedAt: nowIso,
  };
}

function parsePageHeaderMetrics(channel: Awaited<ReturnType<Innertube['getChannel']>>): {
  handle: string | null;
  subscriberCount: number | null;
  videoCount: number | null;
  bannerUrl: string | null;
} {
  let handle: string | null = null;
  let subscriberCount: number | null = null;
  let videoCount: number | null = null;
  let bannerUrl: string | null = null;

  if (channel.metadata?.vanity_channel_url) {
    const m = channel.metadata.vanity_channel_url.match(/\/(@[^/?#]+)/);
    if (m?.[1]) handle = m[1];
  }

  const header = channel.header as unknown as Record<string, unknown> | undefined;
  const headerContent = header?.content as Record<string, unknown> | undefined;
  const banner = headerContent?.banner as
    | { image?: Array<{ url?: string }> }
    | undefined;
  if (banner?.image?.[0]?.url) {
    bannerUrl = banner.image[0].url;
  }

  const meta = headerContent?.metadata as
    | {
        metadata_rows?: Array<{
          metadata_parts?: Array<{
            text?: {
              text?: string;
              runs?: Array<{
                text?: string;
                attachment?: { startIndex?: number };
              }>;
            };
          }>;
        }>;
      }
    | undefined;

  if (Array.isArray(meta?.metadata_rows)) {
    for (const row of meta.metadata_rows) {
      for (const part of row.metadata_parts || []) {
        const raw = part.text?.text?.trim() || '';
        if (!raw) continue;
        if (raw.startsWith('@') && !handle) {
          handle = raw;
          continue;
        }
        // PageHeader sometimes concatenates subscribers + video count with an attachment icon index!
        const startIdx = part.text?.runs?.[0]?.attachment?.startIndex;
        if (typeof startIdx === 'number' && startIdx > 0 && startIdx < raw.length) {
          const subStr = raw.slice(0, startIdx).trim();
          const vidStr = raw.slice(startIdx).trim();
          const parsedSub = parseViewCountText(subStr);
          const parsedVid = parseViewCountText(vidStr);
          if (parsedSub > 0) subscriberCount = parsedSub;
          if (parsedVid > 0) videoCount = parsedVid;
          continue;
        }
        if (/subscriber|người đăng ký/i.test(raw)) {
          subscriberCount = parseViewCountText(raw);
        } else if (/video/i.test(raw)) {
          videoCount = parseViewCountText(raw);
        }
      }
    }
  }

  return { handle, subscriberCount, videoCount, bannerUrl };
}

export async function resolveChannelIdInnertube(
  rawInput: string,
  lang = 'en',
  location = 'US',
): Promise<string> {
  const parsed = parseChannelInput(rawInput);
  if (parsed.kind === 'channel_id') {
    return parsed.value;
  }

  const yt = await getFastInnertube(lang, location);

  if (parsed.normalizedUrl) {
    try {
      const endpoint = await yt.resolveURL(parsed.normalizedUrl);
      const browseId = endpoint?.payload?.browseId;
      if (typeof browseId === 'string' && browseId.startsWith('UC')) {
        return browseId;
      }
    } catch {
      // Fall through to channel search
    }
  }

  const query = parsed.value.replace(/^@/, '').trim();
  if (!query) {
    throw new Error('Please enter a channel @handle, URL, or UC... channel ID.');
  }
  const searchRes = await yt.search(query, { type: 'channel' });
  const firstChannel = searchRes.channels[0] as
    | { id?: string; author?: { id?: string } }
    | undefined;
  const foundId = firstChannel?.id || firstChannel?.author?.id;
  if (foundId && foundId.startsWith('UC')) {
    return foundId;
  }

  throw new Error(`Could not resolve YouTube channel for "${rawInput}".`);
}

export async function fetchChannelAndVideosInnertube(
  rawInput: string,
  options: {
    limit?: number;
    includeShorts?: boolean;
    lang?: string;
    location?: string;
  } = {},
): Promise<{ channel: ChannelSummary; videos: VideoRecord[] }> {
  const limit = Math.min(Math.max(options.limit ?? 30, 5), 60);
  const lang = options.lang ?? 'en';
  const location = options.location ?? 'US';

  const yt = await getFastInnertube(lang, location);
  const channelId = await resolveChannelIdInnertube(rawInput, lang, location);
  const ch = await yt.getChannel(channelId);

  const nowIso = new Date().toISOString();
  const headerMetrics = parsePageHeaderMetrics(ch);

  let subscriberCount = headerMetrics.subscriberCount;
  let totalViews: number | null = null;
  let videoCount = headerMetrics.videoCount;
  let country: string | null = null;

  if (subscriberCount === null) {
    try {
      const about = (await ch.getAbout()) as unknown as {
        metadata?: {
          subscriber_count?: string;
          view_count?: string;
          video_count?: string;
          country?: string;
        };
      };
      if (about?.metadata?.subscriber_count) {
        subscriberCount = parseViewCountText(about.metadata.subscriber_count);
      }
      if (about?.metadata?.view_count) {
        totalViews = parseViewCountText(about.metadata.view_count);
      }
      if (about?.metadata?.video_count) {
        videoCount = parseViewCountText(about.metadata.video_count);
      }
      if (about?.metadata?.country) {
        country = about.metadata.country;
      }
    } catch {
      // Non-fatal
    }
  }

  const channelSummary: ChannelSummary = {
    id: ch.metadata.external_id || channelId,
    handle: headerMetrics.handle,
    title: ch.metadata.title || headerMetrics.handle || channelId,
    description: ch.metadata.description || null,
    avatarUrl: ch.metadata.avatar?.[0]?.url || null,
    bannerUrl: headerMetrics.bannerUrl,
    subscriberCount,
    totalViews,
    videoCount,
    country,
    medianViewsLong: null,
    medianViewsShort: null,
    medianVphLong: null,
    fetchedAt: nowIso,
    updatedAt: nowIso,
  };

  const fallbackChannel = {
    id: channelSummary.id,
    title: channelSummary.title,
    handle: channelSummary.handle,
    avatarUrl: channelSummary.avatarUrl,
  };

  const collected = new Map<string, VideoRecord>();

  if (ch.has_videos) {
    let feed = await ch.getVideos();
    for (const rawNode of feed.videos) {
      const parsed = parseGenericVideoNode(rawNode, fallbackChannel);
      if (parsed && !collected.has(parsed.id)) {
        collected.set(parsed.id, parsed);
      }
      if (collected.size >= limit) break;
    }

    if (collected.size < limit && feed.has_continuation) {
      try {
        const cont = await feed.getContinuation();
        for (const rawNode of cont.videos) {
          const parsed = parseGenericVideoNode(rawNode, fallbackChannel);
          if (parsed && !collected.has(parsed.id)) {
            collected.set(parsed.id, parsed);
          }
          if (collected.size >= limit) break;
        }
      } catch {
        // Ignore continuation failure if initial batch succeeded
      }
    }
  }

  if (options.includeShorts && ch.has_shorts) {
    try {
      const shortsFeed = await ch.getShorts();
      let shortsAdded = 0;
      for (const rawNode of shortsFeed.videos) {
        const parsed = parseGenericVideoNode(rawNode, fallbackChannel);
        if (parsed && !collected.has(parsed.id)) {
          collected.set(parsed.id, { ...parsed, isShort: true });
          shortsAdded += 1;
        }
        if (shortsAdded >= 20) break;
      }
    } catch {
      // Non-fatal if channel has no accessible shorts tab
    }
  }

  return {
    channel: channelSummary,
    videos: Array.from(collected.values()),
  };
}

export async function searchVideosInnertube(
  query: string,
  options: {
    limit?: number;
    uploadDate?: UploadDateFilter;
    duration?: 'all' | 'short' | 'medium' | 'long';
    sortBy?: 'relevance' | 'upload_date' | 'view_count' | 'rating';
    lang?: string;
    location?: string;
  } = {},
): Promise<VideoRecord[]> {
  const limit = Math.min(Math.max(options.limit ?? 24, 5), 40);
  const yt = await getFastInnertube(options.lang ?? 'en', options.location ?? 'US');

  const filters: Record<string, string> = { type: 'video' };
  if (options.uploadDate && options.uploadDate !== 'any') {
    filters.upload_date = options.uploadDate;
  }
  if (options.duration && options.duration !== 'all') {
    filters.duration = options.duration;
  }
  if (options.sortBy) {
    filters.sort_by = options.sortBy;
  }

  const res = await yt.search(query, filters as Parameters<Innertube['search']>[1]);
  const videos: VideoRecord[] = [];
  const seen = new Set<string>();

  for (const node of res.videos) {
    const parsed = parseGenericVideoNode(node);
    if (parsed && parsed.channelId && !seen.has(parsed.id)) {
      seen.add(parsed.id);
      videos.push(parsed);
    }
    if (videos.length >= limit) break;
  }

  return videos;
}

export async function fetchVideoDetailInnertube(
  videoId: string,
  lang = 'en',
  location = 'US',
): Promise<VideoRecord> {
  const yt = await getFastInnertube(lang, location);
  const info = await yt.getInfo(videoId);
  const b = info.basic_info;
  const nowIso = new Date().toISOString();

  const durationSeconds = typeof b.duration === 'number' ? b.duration : 0;
  const rawDate = b.publish_date || b.upload_date || null;
  const publishedAt = rawDate && !Number.isNaN(Date.parse(rawDate))
    ? new Date(Date.parse(rawDate)).toISOString()
    : null;

  return {
    id: b.id || videoId,
    channelId: b.channel_id || b.channel?.id || '',
    channelTitle: b.channel?.name || b.author || null,
    channelHandle: null,
    channelAvatarUrl: null,
    title: b.title || videoId,
    description: b.short_description || null,
    thumbnailUrl:
      b.thumbnail?.[0]?.url || buildThumbnailFallbackUrl(videoId, true),
    publishedAt,
    publishedText: publishedAt ? publishedAt.slice(0, 10) : null,
    durationSeconds,
    isShort: durationSeconds > 0 && durationSeconds <= 61,
    viewCount: typeof b.view_count === 'number' ? b.view_count : 0,
    likeCount: typeof b.like_count === 'number' ? b.like_count : null,
    commentCount: null,
    tags: Array.isArray(b.keywords) ? b.keywords : [],
    source: 'innertube',
    fetchedAt: nowIso,
    updatedAt: nowIso,
  };
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Array<{ utf8?: string }>;
}

export async function fetchTranscriptInnertube(
  videoId: string,
  preferredLang = 'en',
  location = 'US',
): Promise<TranscriptResult> {
  // Primary path: IOS client caption_tracks -> JSON3 timedtext (reliable when get_transcript returns 400)
  try {
    const yt = await getPlayerInnertube(preferredLang, location);
    const basic = await yt.getBasicInfo(videoId, { client: 'IOS' });
    const tracks = basic.captions?.caption_tracks;
    if (tracks && tracks.length > 0) {
      const sorted = [...tracks].sort((a, b) => {
        const aLangMatch = a.language_code?.startsWith(preferredLang) ? 1 : 0;
        const bLangMatch = b.language_code?.startsWith(preferredLang) ? 1 : 0;
        if (aLangMatch !== bLangMatch) return bLangMatch - aLangMatch;
        const aManual = a.kind === 'asr' ? 0 : 1;
        const bManual = b.kind === 'asr' ? 0 : 1;
        return bManual - aManual;
      });
      const chosen = sorted[0];
      if (chosen?.base_url) {
        const res = await youtubeFetch(`${chosen.base_url}&fmt=json3`, {
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const payload = (await res.json()) as { events?: Json3Event[] };
          const segments: TranscriptSegment[] = [];
          for (const ev of payload.events || []) {
            if (!Array.isArray(ev.segs)) continue;
            const text = ev.segs
              .map((s) => s.utf8 || '')
              .join('')
              .replace(/\s+/g, ' ')
              .trim();
            if (!text) continue;
            const startMs = Math.max(0, Number(ev.tStartMs ?? 0));
            const durationMs = Math.max(500, Number(ev.dDurationMs ?? 2000));
            segments.push({
              startMs,
              endMs: startMs + durationMs,
              text,
            });
          }
          if (segments.length > 0) {
            return {
              available: true,
              language: chosen.language_code || preferredLang,
              segments,
              fullText: segments.map((s) => s.text).join(' '),
            };
          }
        }
      }
    }
  } catch {
    // Fall through to secondary InnerTube getTranscript attempt
  }

  // Secondary path: standard InnerTube getTranscript()
  try {
    const yt = await getFastInnertube(preferredLang, location);
    const info = await yt.getInfo(videoId);
    const tr = await info.getTranscript();
    const rawSegs = tr?.transcript?.content?.body?.initial_segments;
    if (Array.isArray(rawSegs) && rawSegs.length > 0) {
      const segments: TranscriptSegment[] = [];
      for (const raw of rawSegs) {
        const s = raw as unknown as {
          start_ms?: string | number;
          end_ms?: string | number;
          snippet?: { text?: string };
        };
        const text = s.snippet?.text?.replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const startMs = Number(s.start_ms ?? 0) || 0;
        const endMs = Number(s.end_ms ?? startMs + 2000) || startMs + 2000;
        segments.push({ startMs, endMs, text });
      }
      if (segments.length > 0) {
        return {
          available: true,
          language: tr.selectedLanguage || preferredLang,
          segments,
          fullText: segments.map((s) => s.text).join(' '),
        };
      }
    }
  } catch (err) {
    return {
      available: false,
      language: null,
      segments: [],
      fullText: '',
      reason:
        err instanceof Error
          ? err.message
          : 'Captions are disabled or unavailable for this video.',
    };
  }

  return {
    available: false,
    language: null,
    segments: [],
    fullText: '',
    reason: 'No captions or transcript tracks found for this video.',
  };
}

export async function fetchVideoHeatmapInnertube(
  videoId: string,
  lang = 'en',
  location = 'US',
): Promise<HeatmapMarkerPoint[]> {
  try {
    const yt = await getFastInnertube(lang, location);
    const info = await yt.getInfo(videoId);
    return extractHeatmapMarkersFromVideoInfo(info);
  } catch {
    return [];
  }
}

export async function fetchVideoCommentsInnertube(
  videoId: string,
  limit = 60,
  sortBy: 'TOP_COMMENTS' | 'NEWEST_FIRST' = 'TOP_COMMENTS',
  lang = 'en',
  location = 'US',
): Promise<VideoCommentItem[]> {
  const cappedLimit = Math.min(Math.max(limit, 10), 120);
  const yt = await getFastInnertube(lang, location);
  const results: VideoCommentItem[] = [];
  const seen = new Set<string>();

  const collectFromPage = (page: Awaited<ReturnType<Innertube['getComments']>>) => {
    for (const thread of page.contents) {
      const c = thread.comment;
      if (!c) continue;
      const text = textOf(c.content);
      if (!text) continue;
      const id = c.comment_id || `${c.author?.id || 'u'}-${results.length}`;
      if (seen.has(id)) continue;
      seen.add(id);
      results.push({
        id,
        author: c.author?.name || 'Viewer',
        text,
        likeCount: parseViewCountText(c.like_count),
        replyCount: parseViewCountText(c.reply_count),
        publishedText: c.published_time || null,
        isPinned: Boolean(c.is_pinned),
        isHearted: Boolean(c.is_hearted),
        isCreator: Boolean(c.author_is_channel_owner || c.author?.is_creator),
      });
      if (results.length >= cappedLimit) break;
    }
  };

  let page = await yt.getComments(videoId, sortBy);
  collectFromPage(page);

  let continuations = 0;
  while (
    results.length < cappedLimit &&
    page.has_continuation &&
    continuations < 2
  ) {
    try {
      page = await page.getContinuation();
      collectFromPage(page);
      continuations += 1;
    } catch {
      break;
    }
  }

  return results;
}
