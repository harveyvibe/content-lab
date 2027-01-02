import type { YouTubeTrendPoint, YouTubeTrendsResult } from '../types.js';
import { computeMedian, roundTo } from '../analytics/outlier.js';

export interface TrendsTimelineSummary {
  currentInterest: number | null;
  peakInterest: number | null;
  momentum90dPct: number | null;
  trendDirection: YouTubeTrendsResult['trendDirection'];
}

export function summarizeTrendsTimeline(
  points: YouTubeTrendPoint[],
): TrendsTimelineSummary {
  const valid = points.filter(
    (p) => p.date && Number.isFinite(p.value) && p.value >= 0,
  );
  if (valid.length === 0) {
    return {
      currentInterest: null,
      peakInterest: null,
      momentum90dPct: null,
      trendDirection: 'unknown',
    };
  }

  const values = valid.map((p) => p.value);
  const recentWindow = values.slice(-Math.min(4, values.length));
  const currentInterest = Math.round(
    recentWindow.reduce((sum, v) => sum + v, 0) / recentWindow.length,
  );
  const peakInterest = Math.round(Math.max(...values));

  const last13 = values.slice(-Math.min(13, values.length));
  const prevStart = Math.max(0, values.length - last13.length * 2);
  const prevEnd = Math.max(0, values.length - last13.length);
  const prev13 = values.slice(prevStart, prevEnd);

  let momentum90dPct: number | null = null;
  if (prev13.length >= 4 && last13.length >= 4) {
    const recentAvg = last13.reduce((s, v) => s + v, 0) / last13.length;
    const prevAvg = prev13.reduce((s, v) => s + v, 0) / prev13.length;
    if (prevAvg > 0) {
      momentum90dPct = roundTo(((recentAvg - prevAvg) / prevAvg) * 100, 1);
    } else if (recentAvg > 0) {
      momentum90dPct = 100;
    } else {
      momentum90dPct = 0;
    }
  }

  const median = computeMedian(values);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance =
    values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;

  let trendDirection: YouTubeTrendsResult['trendDirection'] = 'stable';
  if (
    momentum90dPct !== null &&
    momentum90dPct >= 80 &&
    currentInterest >= 40
  ) {
    trendDirection = 'breakout';
  } else if (momentum90dPct !== null && momentum90dPct >= 20) {
    trendDirection = 'rising';
  } else if (momentum90dPct !== null && momentum90dPct <= -20) {
    trendDirection = 'declining';
  } else if (median > 0 && peakInterest / median >= 2.2 && cv >= 0.45) {
    trendDirection = 'seasonal';
  }

  return {
    currentInterest,
    peakInterest,
    momentum90dPct,
    trendDirection,
  };
}

function emptyUnavailable(
  keyword: string,
  geo: string,
  reason: string,
): YouTubeTrendsResult {
  return {
    available: false,
    source: 'unavailable',
    keyword,
    geo,
    currentInterest: null,
    peakInterest: null,
    momentum90dPct: null,
    trendDirection: 'unknown',
    timeline: [],
    risingQueries: [],
    reason,
  };
}

function stripXssiPrefix(raw: string): string {
  return raw.replace(/^\)\]\}',?\s*/, '');
}

async function fetchViaSerpApi(
  keyword: string,
  geo: string,
  hl: string,
  serpApiKey: string,
  fetchFn: typeof fetch,
): Promise<YouTubeTrendsResult> {
  const params = new URLSearchParams({
    engine: 'google_trends',
    q: keyword,
    gprop: 'youtube',
    geo,
    hl,
    date: 'today 12-m',
    data_type: 'TIMESERIES',
    api_key: serpApiKey,
  });

  const res = await fetchFn(
    `https://serpapi.com/search.json?${params.toString()}`,
    { signal: AbortSignal.timeout(4000) },
  );
  if (!res.ok) {
    return emptyUnavailable(
      keyword,
      geo,
      `SerpApi Trends request returned HTTP ${res.status}.`,
    );
  }

  const data = (await res.json()) as {
    interest_over_time?: {
      timeline_data?: Array<{
        date?: string;
        timestamp?: string;
        values?: Array<{ extracted_value?: number; value?: string }>;
      }>;
    };
    related_queries?: {
      rising?: Array<{ query?: string; value?: string | number }>;
    };
  };

  const timelineRaw = data.interest_over_time?.timeline_data ?? [];
  const timeline: YouTubeTrendPoint[] = [];
  for (const pt of timelineRaw) {
    const val = pt.values?.[0]?.extracted_value ?? Number(pt.values?.[0]?.value);
    if (!Number.isFinite(val)) continue;
    const dateLabel =
      pt.timestamp && /^\d+$/.test(pt.timestamp)
        ? new Date(Number(pt.timestamp) * 1000).toISOString().slice(0, 10)
        : pt.date || '';
    if (!dateLabel) continue;
    timeline.push({ date: dateLabel, value: Math.max(0, Math.min(100, Math.round(val))) });
  }

  if (timeline.length === 0) {
    return emptyUnavailable(
      keyword,
      geo,
      'SerpApi returned no YouTube trend points for this keyword.',
    );
  }

  const risingQueries = (data.related_queries?.rising ?? [])
    .filter((q) => typeof q.query === 'string' && q.query.trim().length > 0)
    .slice(0, 8)
    .map((q) => ({
      query: q.query!.trim(),
      value: String(q.value ?? 'Rising'),
    }));

  const summary = summarizeTrendsTimeline(timeline);
  return {
    available: true,
    source: 'serpapi_trends',
    keyword,
    geo,
    ...summary,
    timeline,
    risingQueries,
  };
}

async function fetchViaPublicGoogleTrends(
  keyword: string,
  geo: string,
  hl: string,
  fetchFn: typeof fetch,
): Promise<YouTubeTrendsResult> {
  const exploreParams = new URLSearchParams({
    hl,
    tz: '0',
    req: JSON.stringify({
      comparisonItem: [{ keyword, geo, time: 'today 12-m' }],
      category: 0,
      property: 'youtube',
    }),
  });

  const exploreRes = await fetchFn(
    `https://trends.google.com/trends/api/explore?${exploreParams.toString()}`,
    {
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'Mozilla/5.0 ContentLab/0.3',
        Accept: 'application/json,text/plain,*/*',
      },
    },
  );

  if (!exploreRes.ok) {
    return emptyUnavailable(
      keyword,
      geo,
      `Google Trends unavailable (HTTP ${exploreRes.status}). Configure SERPAPI_API_KEY for reliable trends.`,
    );
  }

  const exploreText = await exploreRes.text();
  if (!exploreText || exploreText.trimStart().startsWith('<')) {
    return emptyUnavailable(
      keyword,
      geo,
      'Google Trends returned a non-JSON response.',
    );
  }

  const exploreJson = JSON.parse(stripXssiPrefix(exploreText)) as {
    widgets?: Array<{
      id?: string;
      token?: string;
      request?: Record<string, unknown>;
    }>;
  };
  const widgets = exploreJson.widgets ?? [];
  const timeWidget = widgets.find(
    (w) => w.id === 'TIMESERIES' && w.token && w.request,
  );
  if (!timeWidget?.token || !timeWidget.request) {
    return emptyUnavailable(
      keyword,
      geo,
      'Google Trends timeseries widget unavailable.',
    );
  }

  const multiParams = new URLSearchParams({
    hl,
    tz: '0',
    req: JSON.stringify(timeWidget.request),
    token: timeWidget.token,
  });

  const multiRes = await fetchFn(
    `https://trends.google.com/trends/api/widgetdata/multiline?${multiParams.toString()}`,
    {
      signal: AbortSignal.timeout(4000),
      headers: {
        'User-Agent': 'Mozilla/5.0 ContentLab/0.3',
        Accept: 'application/json,text/plain,*/*',
      },
    },
  );
  if (!multiRes.ok) {
    return emptyUnavailable(
      keyword,
      geo,
      `Google Trends timeline unavailable (HTTP ${multiRes.status}).`,
    );
  }

  const multiText = await multiRes.text();
  if (!multiText || multiText.trimStart().startsWith('<')) {
    return emptyUnavailable(
      keyword,
      geo,
      'Google Trends timeline returned a non-JSON response.',
    );
  }

  const multiJson = JSON.parse(stripXssiPrefix(multiText)) as {
    default?: {
      timelineData?: Array<{
        time?: string;
        formattedTime?: string;
        value?: number[];
      }>;
    };
  };

  const timeline: YouTubeTrendPoint[] = [];
  for (const pt of multiJson.default?.timelineData ?? []) {
    const val = pt.value?.[0];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const dateLabel =
      pt.time && /^\d+$/.test(pt.time)
        ? new Date(Number(pt.time) * 1000).toISOString().slice(0, 10)
        : pt.formattedTime || '';
    if (!dateLabel) continue;
    timeline.push({
      date: dateLabel,
      value: Math.max(0, Math.min(100, Math.round(val))),
    });
  }

  if (timeline.length === 0) {
    return emptyUnavailable(
      keyword,
      geo,
      'No YouTube interest points returned for this keyword.',
    );
  }

  const summary = summarizeTrendsTimeline(timeline);
  return {
    available: true,
    source: 'google_trends_public',
    keyword,
    geo,
    ...summary,
    timeline,
    risingQueries: [],
  };
}

/**
 * Fetches 12-month YouTube search interest (gprop=youtube).
 * Uses SERPAPI_API_KEY when configured; otherwise performs a single best-effort
 * public request and degrades cleanly to available:false on rate-limits/blocks.
 */
export async function fetchYouTubeTrendsInterest(
  keyword: string,
  options: {
    hl?: string;
    gl?: string;
    serpApiKey?: string;
    fetchFn?: typeof fetch;
  } = {},
): Promise<YouTubeTrendsResult> {
  const trimmed = keyword.trim();
  const geo = (options.gl || 'US').toUpperCase();
  const hl = options.hl || 'en';
  if (!trimmed) {
    return emptyUnavailable(trimmed, geo, 'Keyword is empty.');
  }

  const fetchFn = options.fetchFn ?? fetch;
  const serpApiKey = (options.serpApiKey ?? process.env.SERPAPI_API_KEY ?? '').trim();

  try {
    if (serpApiKey) {
      return await fetchViaSerpApi(trimmed, geo, hl, serpApiKey, fetchFn);
    }
    return await fetchViaPublicGoogleTrends(trimmed, geo, hl, fetchFn);
  } catch (err) {
    return emptyUnavailable(
      trimmed,
      geo,
      err instanceof Error ? err.message : 'Google Trends request failed.',
    );
  }
}
