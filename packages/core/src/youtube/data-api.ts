import type { ChannelSummary, UploadDateFilter, VideoRecord } from '../types.js';
import {
  buildThumbnailFallbackUrl,
  parseChannelInput,
  parseIso8601Duration,
} from './parser.js';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

export class YouTubeDataApiError extends Error {
  constructor(
    public status: number,
    public reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'YouTubeDataApiError';
  }
}

async function fetchYtJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    let reason = `HTTP_${res.status}`;
    let message = `YouTube Data API error (${res.status})`;
    try {
      const errBody = (await res.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      reason = errBody.error?.errors?.[0]?.reason || reason;
      message = errBody.error?.message || message;
    } catch {
      // ignore parse failure
    }
    throw new YouTubeDataApiError(res.status, reason, message);
  }
  return (await res.json()) as T;
}

function normalizeTopicCategories(urls?: string[]): string[] | undefined {
  if (!Array.isArray(urls) || urls.length === 0) return undefined;
  const cleaned = Array.from(
    new Set(
      urls
        .map((raw) => {
          if (typeof raw !== 'string' || !raw.trim()) return '';
          const last = raw.split('/').pop() ?? '';
          try {
            return decodeURIComponent(last).replace(/_/g, ' ').trim();
          } catch {
            return last.replace(/_/g, ' ').trim();
          }
        })
        .filter(Boolean),
    ),
  );
  return cleaned.length > 0 ? cleaned : undefined;
}

function mapVideoItem(
  item: {
    id: string;
    snippet?: {
      channelId?: string;
      channelTitle?: string;
      title?: string;
      description?: string;
      publishedAt?: string;
      tags?: string[];
      categoryId?: string;
      defaultAudioLanguage?: string;
      defaultLanguage?: string;
      thumbnails?: Record<string, { url?: string }>;
    };
    contentDetails?: {
      duration?: string;
      caption?: string;
      licensedContent?: boolean;
      contentRating?: { ytRating?: string };
    };
    statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
    status?: {
      madeForKids?: boolean;
      selfDeclaredMadeForKids?: boolean;
      license?: string;
    };
    topicDetails?: {
      topicCategories?: string[];
    };
  },
  channelMeta?: Partial<ChannelSummary>,
): VideoRecord {
  const nowIso = new Date().toISOString();
  const durationSeconds = parseIso8601Duration(item.contentDetails?.duration);
  const thumbs = item.snippet?.thumbnails;
  const thumbnailUrl =
    thumbs?.maxres?.url ||
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    buildThumbnailFallbackUrl(item.id, false);

  const madeForKids =
    typeof item.status?.madeForKids === 'boolean'
      ? item.status.madeForKids
      : typeof item.status?.selfDeclaredMadeForKids === 'boolean'
        ? item.status.selfDeclaredMadeForKids
        : null;
  const rawLicense = item.status?.license;
  const license =
    rawLicense === 'creativeCommon' || rawLicense === 'youtube'
      ? rawLicense
      : null;
  const hasCaptions =
    item.contentDetails?.caption === 'true'
      ? true
      : item.contentDetails?.caption === 'false'
        ? false
        : null;
  const ageRestricted =
    item.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted'
      ? true
      : item.contentDetails?.contentRating
        ? false
        : null;
  const topicCategories = normalizeTopicCategories(
    item.topicDetails?.topicCategories,
  );

  return {
    id: item.id,
    channelId: item.snippet?.channelId || channelMeta?.id || '',
    channelTitle: item.snippet?.channelTitle || channelMeta?.title || null,
    channelHandle: channelMeta?.handle ?? null,
    channelAvatarUrl: channelMeta?.avatarUrl ?? null,
    title: item.snippet?.title || item.id,
    description: item.snippet?.description || null,
    thumbnailUrl,
    publishedAt: item.snippet?.publishedAt || null,
    publishedText: item.snippet?.publishedAt
      ? item.snippet.publishedAt.slice(0, 10)
      : null,
    durationSeconds,
    isShort: durationSeconds > 0 && durationSeconds <= 61,
    viewCount: Number.parseInt(item.statistics?.viewCount || '0', 10) || 0,
    likeCount: item.statistics?.likeCount
      ? Number.parseInt(item.statistics.likeCount, 10)
      : null,
    commentCount: item.statistics?.commentCount
      ? Number.parseInt(item.statistics.commentCount, 10)
      : null,
    tags: Array.isArray(item.snippet?.tags) ? item.snippet.tags : [],
    categoryId: item.snippet?.categoryId || null,
    defaultLanguage:
      item.snippet?.defaultAudioLanguage ||
      item.snippet?.defaultLanguage ||
      null,
    madeForKids,
    licensedContent:
      typeof item.contentDetails?.licensedContent === 'boolean'
        ? item.contentDetails.licensedContent
        : null,
    license,
    hasCaptions,
    ageRestricted,
    ...(topicCategories ? { topicCategories } : {}),
    source: 'data_api',
    fetchedAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Fetches channel metadata + recent uploads using only 3 YouTube Data API quota units:
 * 1 unit (channels.list) + 1 unit (playlistItems.list) + 1 unit (videos.list up to 50 IDs).
 */
export async function fetchChannelAndVideosDataApi(
  rawInput: string,
  apiKey: string,
  limit = 30,
): Promise<{ channel: ChannelSummary; videos: VideoRecord[] }> {
  const parsed = parseChannelInput(rawInput);
  const params = new URLSearchParams({
    part: 'snippet,statistics,contentDetails,brandingSettings,status,topicDetails',
    key: apiKey,
  });

  if (parsed.kind === 'channel_id') {
    params.set('id', parsed.value);
  } else if (parsed.kind === 'handle') {
    params.set('forHandle', parsed.value.replace(/^@/, ''));
  } else {
    throw new Error(
      'Data API channel lookup requires a UC... channel ID or @handle.',
    );
  }

  const chData = await fetchYtJson<{
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        customUrl?: string;
        country?: string;
        thumbnails?: Record<string, { url?: string }>;
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: { relatedPlaylists?: { uploads?: string } };
      brandingSettings?: { image?: { bannerExternalUrl?: string } };
      status?: { madeForKids?: boolean; selfDeclaredMadeForKids?: boolean };
      topicDetails?: { topicCategories?: string[] };
    }>;
  }>(`${YT_API_BASE}/channels?${params.toString()}`);

  const item = chData.items?.[0];
  if (!item) {
    throw new Error(`YouTube Data API found no channel for "${rawInput}".`);
  }

  const nowIso = new Date().toISOString();
  const channelTopicCategories = normalizeTopicCategories(
    item.topicDetails?.topicCategories,
  );
  const channelMadeForKids =
    typeof item.status?.madeForKids === 'boolean'
      ? item.status.madeForKids
      : typeof item.status?.selfDeclaredMadeForKids === 'boolean'
        ? item.status.selfDeclaredMadeForKids
        : null;
  const channel: ChannelSummary = {
    id: item.id,
    handle: item.snippet?.customUrl || null,
    title: item.snippet?.title || item.id,
    description: item.snippet?.description || null,
    avatarUrl:
      item.snippet?.thumbnails?.high?.url ||
      item.snippet?.thumbnails?.default?.url ||
      null,
    bannerUrl: item.brandingSettings?.image?.bannerExternalUrl || null,
    subscriberCount: item.statistics?.subscriberCount
      ? Number.parseInt(item.statistics.subscriberCount, 10)
      : null,
    totalViews: item.statistics?.viewCount
      ? Number.parseInt(item.statistics.viewCount, 10)
      : null,
    videoCount: item.statistics?.videoCount
      ? Number.parseInt(item.statistics.videoCount, 10)
      : null,
    country: item.snippet?.country || null,
    medianViewsLong: null,
    medianViewsShort: null,
    medianVphLong: null,
    madeForKids: channelMadeForKids,
    ...(channelTopicCategories ? { topicCategories: channelTopicCategories } : {}),
    fetchedAt: nowIso,
    updatedAt: nowIso,
  };

  const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    return { channel, videos: [] };
  }

  const playlistParams = new URLSearchParams({
    part: 'contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: String(Math.min(Math.max(limit, 5), 50)),
    key: apiKey,
  });
  const playlistData = await fetchYtJson<{
    items?: Array<{ contentDetails?: { videoId?: string } }>;
  }>(`${YT_API_BASE}/playlistItems?${playlistParams.toString()}`);

  const videoIds = (playlistData.items || [])
    .map((p) => p.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) {
    return { channel, videos: [] };
  }

  const videosParams = new URLSearchParams({
    part: 'snippet,contentDetails,statistics,status,topicDetails',
    id: videoIds.join(','),
    key: apiKey,
  });
  const videosData = await fetchYtJson<{
    items?: Parameters<typeof mapVideoItem>[0][];
  }>(`${YT_API_BASE}/videos?${videosParams.toString()}`);

  const videos = (videosData.items || []).map((v) => mapVideoItem(v, channel));
  return { channel, videos };
}

export async function fetchVideoDetailDataApi(
  videoId: string,
  apiKey: string,
): Promise<VideoRecord | null> {
  const params = new URLSearchParams({
    part: 'snippet,contentDetails,statistics,status,topicDetails',
    id: videoId,
    key: apiKey,
  });
  const data = await fetchYtJson<{
    items?: Parameters<typeof mapVideoItem>[0][];
  }>(`${YT_API_BASE}/videos?${params.toString()}`);
  const item = data.items?.[0];
  return item ? mapVideoItem(item) : null;
}

export async function searchVideosDataApi(
  query: string,
  apiKey: string,
  options: {
    limit?: number;
    uploadDate?: UploadDateFilter;
    hl?: string;
    gl?: string;
  } = {},
): Promise<VideoRecord[]> {
  const maxResults = Math.min(Math.max(options.limit ?? 20, 5), 35);
  const searchParams = new URLSearchParams({
    part: 'id',
    type: 'video',
    q: query,
    maxResults: String(maxResults),
    key: apiKey,
  });

  if (options.gl) searchParams.set('regionCode', options.gl);
  if (options.hl) searchParams.set('relevanceLanguage', options.hl);

  if (options.uploadDate && options.uploadDate !== 'any') {
    const daysMap: Record<Exclude<UploadDateFilter, 'any'>, number> = {
      today: 1,
      week: 7,
      month: 30,
      year: 365,
    };
    const publishedAfter = new Date(
      Date.now() - daysMap[options.uploadDate] * 86_400_000,
    ).toISOString();
    searchParams.set('publishedAfter', publishedAfter);
  }

  const searchData = await fetchYtJson<{
    items?: Array<{ id?: { videoId?: string } }>;
  }>(`${YT_API_BASE}/search?${searchParams.toString()}`);

  const ids = (searchData.items || [])
    .map((i) => i.id?.videoId)
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) return [];

  const videosParams = new URLSearchParams({
    part: 'snippet,contentDetails,statistics,status,topicDetails',
    id: ids.join(','),
    key: apiKey,
  });
  const videosData = await fetchYtJson<{
    items?: Parameters<typeof mapVideoItem>[0][];
  }>(`${YT_API_BASE}/videos?${videosParams.toString()}`);

  return (videosData.items || []).map((v) => mapVideoItem(v));
}

export async function testYouTubeApiKey(
  apiKey: string,
): Promise<{ ok: boolean; channelTitle: string }> {
  const params = new URLSearchParams({
    part: 'snippet',
    id: 'UC_x5XG1OV2P6uZZ5FSM9Ttw',
    key: apiKey.trim(),
  });
  const data = await fetchYtJson<{
    items?: Array<{ snippet?: { title?: string } }>;
  }>(`${YT_API_BASE}/channels?${params.toString()}`);
  return {
    ok: true,
    channelTitle: data.items?.[0]?.snippet?.title || 'Google for Developers',
  };
}
