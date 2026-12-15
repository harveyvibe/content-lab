export interface ParsedChannelInput {
  kind: 'channel_id' | 'handle' | 'url' | 'search';
  value: string;
  normalizedUrl?: string;
}

const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseChannelInput(raw: string): ParsedChannelInput {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'search', value: '' };
  }

  if (CHANNEL_ID_RE.test(trimmed)) {
    return {
      kind: 'channel_id',
      value: trimmed,
      normalizedUrl: `https://www.youtube.com/channel/${trimmed}`,
    };
  }

  if (trimmed.startsWith('@')) {
    const cleanHandle = trimmed.replace(/^@+/, '').split(/[/?#\s]/)[0] || '';
    if (cleanHandle) {
      return {
        kind: 'handle',
        value: `@${cleanHandle}`,
        normalizedUrl: `https://www.youtube.com/@${cleanHandle}`,
      };
    }
  }

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(trimmed);

  if (looksLikeUrl) {
    try {
      const withScheme = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      const url = new URL(withScheme);
      const path = url.pathname;

      const channelMatch = path.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/i);
      if (channelMatch?.[1]) {
        return {
          kind: 'channel_id',
          value: channelMatch[1],
          normalizedUrl: `https://www.youtube.com/channel/${channelMatch[1]}`,
        };
      }

      const handleMatch = path.match(/\/@([^/?#]+)/);
      if (handleMatch?.[1]) {
        const handle = `@${decodeURIComponent(handleMatch[1])}`;
        return {
          kind: 'handle',
          value: handle,
          normalizedUrl: `https://www.youtube.com/${handle}`,
        };
      }

      if (/^\/(?:c|user)\/[^/?#]+/i.test(path)) {
        const cleanUrl = `https://www.youtube.com${path.replace(/\/(videos|shorts|streams|playlists|about)\/?$/i, '')}`;
        return {
          kind: 'url',
          value: cleanUrl,
          normalizedUrl: cleanUrl,
        };
      }
    } catch {
      // Fall through to search
    }
  }

  return {
    kind: 'search',
    value: trimmed,
  };
}

export function parseVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (VIDEO_ID_RE.test(trimmed)) return trimmed;

  try {
    const withScheme = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : trimmed.includes('youtu')
        ? `https://${trimmed}`
        : '';
    if (!withScheme) return null;
    const url = new URL(withScheme);

    if (url.hostname === 'youtu.be' || url.hostname.endsWith('.youtu.be')) {
      const candidate = url.pathname.replace(/^\/+/, '').split('/')[0];
      if (candidate && VIDEO_ID_RE.test(candidate)) return candidate;
    }

    const vParam = url.searchParams.get('v');
    if (vParam && VIDEO_ID_RE.test(vParam)) return vParam;

    const pathMatch = url.pathname.match(
      /\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/,
    );
    if (pathMatch?.[1]) return pathMatch[1];
  } catch {
    return null;
  }

  return null;
}

export function parseViewCountText(input: string | number | null | undefined): number {
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0 ? Math.round(input) : 0;
  }
  if (!input) return 0;

  const text = input.trim();
  if (!text) return 0;
  if (/\b(?:no views|không có lượt xem)\b/i.test(text)) return 0;

  // Match Vietnamese units first: N (nghìn), Tr (triệu), T (tỷ)
  const viMatch = text.match(/([\d.,]+)\s*(Tr|N|T)\b/i);
  if (viMatch?.[1] && viMatch[2]) {
    const rawNum = viMatch[1];
    const unit = viMatch[2].toLowerCase();
    // In Vietnamese locale, decimal separator is ',' when suffix unit exists (e.g. "1,2 Tr")
    const normalized = rawNum.includes(',') && !rawNum.includes('.')
      ? rawNum.replace(',', '.')
      : rawNum.replace(/,/g, '');
    const num = Number.parseFloat(normalized);
    if (Number.isFinite(num)) {
      const mult = unit === 'tr' ? 1_000_000 : unit === 't' ? 1_000_000_000 : 1_000;
      return Math.round(num * mult);
    }
  }

  // Match English compact & spelled-out units: K, M, B, thousand, million, billion
  const enMatch = text.match(/([\d.,]+)\s*(billion|million|thousand|[KMB])\b/i);
  if (enMatch?.[1] && enMatch[2]) {
    const num = Number.parseFloat(enMatch[1].replace(/,/g, ''));
    const unit = enMatch[2].toUpperCase();
    if (Number.isFinite(num)) {
      const mult =
        unit === 'B' || unit === 'BILLION'
          ? 1_000_000_000
          : unit === 'M' || unit === 'MILLION'
            ? 1_000_000
            : 1_000;
      return Math.round(num * mult);
    }
  }

  // Plain digits with separators (e.g., "1,234,567 views" or "832 views")
  const digitsMatch = text.match(/[\d,.]+/);
  if (digitsMatch?.[0]) {
    const cleaned = digitsMatch[0].replace(/[.,]/g, '');
    const num = Number.parseInt(cleaned, 10);
    if (Number.isFinite(num) && num >= 0) return num;
  }

  return 0;
}

export function parseDurationText(text: string | number | null | undefined): number {
  if (typeof inputIsNumber(text) === 'number') {
    const n = text as number;
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }
  if (typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed || /live|shorts/i.test(trimmed)) return 0;

  const parts = trimmed.split(':').map((part) => Number.parseInt(part.trim(), 10));
  if (parts.some((p) => Number.isNaN(p) || p < 0)) return 0;

  if (parts.length === 2) {
    return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
  }
  if (parts.length === 3) {
    return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
  }
  if (parts.length === 1) {
    return parts[0] ?? 0;
  }
  return 0;
}

function inputIsNumber(val: unknown): number | null {
  return typeof val === 'number' ? val : null;
}

export function parseIso8601Duration(iso: string | null | undefined): number {
  if (!iso) return 0;
  const match = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const days = Number.parseInt(match[1] || '0', 10);
  const hours = Number.parseInt(match[2] || '0', 10);
  const minutes = Number.parseInt(match[3] || '0', 10);
  const seconds = Number.parseInt(match[4] || '0', 10);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

export function parseRelativeDateToIso(
  text: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!text) return null;
  const cleaned = text
    .trim()
    .replace(/^(?:Streamed|Premiered|Updated)\s+(?:live\s+)?/i, '')
    .trim();
  if (!cleaned) return null;

  // Direct ISO or parseable date string (e.g. "2026-01-15T12:00:00Z" or "Oct 12, 2025")
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned) || /^[A-Za-z]{3,9}\s+\d{1,2},\s+\d{4}/.test(cleaned)) {
    const parsed = Date.parse(cleaned);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }

  // English relative dates: "3 hours ago", "2 days ago", "1d ago", "3w ago", "2mo ago", "1y ago"
  const enMatch = cleaned.match(
    /(\d+)\s*(second|minute|hour|day|week|month|year|sec|min|hr|mo|s|m|h|d|w|y)s?\s+ago/i,
  );
  if (enMatch?.[1] && enMatch[2]) {
    const qty = Number.parseInt(enMatch[1], 10);
    const token = enMatch[2].toLowerCase();
    const shortMap: Record<string, string> = {
      s: 'second',
      sec: 'second',
      second: 'second',
      m: 'minute',
      min: 'minute',
      minute: 'minute',
      h: 'hour',
      hr: 'hour',
      hour: 'hour',
      d: 'day',
      day: 'day',
      w: 'week',
      week: 'week',
      mo: 'month',
      month: 'month',
      y: 'year',
      year: 'year',
    };
    const unit = shortMap[token];
    if (unit) {
      return subtractUnitFromDate(now, qty, unit).toISOString();
    }
  }

  // Vietnamese relative dates: "3 giờ trước", "2 ngày trước", "1 tuần trước", "5 tháng trước", "2 năm trước"
  const viMatch = cleaned.match(
    /(\d+)\s+(giây|phút|giờ|ngày|tuần|tháng|năm)\s+trước/i,
  );
  if (viMatch?.[1] && viMatch[2]) {
    const qty = Number.parseInt(viMatch[1], 10);
    const unitMap: Record<string, string> = {
      giây: 'second',
      phút: 'minute',
      giờ: 'hour',
      ngày: 'day',
      tuần: 'week',
      tháng: 'month',
      năm: 'year',
    };
    const unit = unitMap[viMatch[2].toLowerCase()];
    if (unit) {
      return subtractUnitFromDate(now, qty, unit).toISOString();
    }
  }

  return null;
}

function subtractUnitFromDate(base: Date, qty: number, unit: string): Date {
  const msMap: Record<string, number> = {
    second: 1_000,
    minute: 60_000,
    hour: 3_600_000,
    day: 86_400_000,
    week: 7 * 86_400_000,
    month: 30 * 86_400_000,
    year: 365 * 86_400_000,
  };
  const offset = (msMap[unit] ?? 86_400_000) * Math.max(0, qty);
  return new Date(base.getTime() - offset);
}

export function buildThumbnailFallbackUrl(videoId: string, highRes = true): string {
  return highRes
    ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
    : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
