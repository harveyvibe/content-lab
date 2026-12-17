import { youtubeFetch } from './transport.js';

export interface RssVideoEntry {
  videoId: string;
  title: string;
  publishedAt: string;
  viewCount: number | null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function fetchChannelRssFeed(
  channelId: string,
): Promise<Map<string, RssVideoEntry>> {
  const map = new Map<string, RssVideoEntry>();
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) {
    return map;
  }

  try {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
    const res = await youtubeFetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent': 'Mozilla/5.0 ContentLab/0.1',
      },
    });
    if (!res.ok) return map;
    const xml = await res.text();

    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
    for (const entry of entries) {
      const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      const pubMatch = entry.match(/<published>([^<]+)<\/published>/);
      const titleMatch = entry.match(/<title>([^<]*)<\/title>/);
      const viewsMatch = entry.match(/<media:statistics[^>]*views="(\d+)"/);

      const videoId = idMatch?.[1]?.trim();
      const publishedAt = pubMatch?.[1]?.trim();
      if (!videoId || !publishedAt) continue;

      const parsedTime = Date.parse(publishedAt);
      if (Number.isNaN(parsedTime)) continue;

      map.set(videoId, {
        videoId,
        title: titleMatch?.[1] ? decodeXmlEntities(titleMatch[1].trim()) : '',
        publishedAt: new Date(parsedTime).toISOString(),
        viewCount: viewsMatch?.[1] ? Number.parseInt(viewsMatch[1], 10) : null,
      });
    }
  } catch {
    // Non-fatal: RSS is an opportunistic exact-date enrichment source
  }

  return map;
}
