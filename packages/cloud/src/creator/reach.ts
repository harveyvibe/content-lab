import { parse } from 'csv-parse/sync';
import { parseIso8601Duration } from '@content-lab/core';
import { diagnose, windowSchema, type Diagnosis } from './model.js';

const base = 'https://youtubereporting.googleapis.com/v1/';
const reportTypeId = 'channel_reach_combined_a1';
type File = { startTime: string; createTime: string; downloadUrl: string };
type Bucket = { n: number; weighted: number };
export type Reach = Map<string, { search: Bucket; browse: Bucket }>;
const day = 86400000;
const pacific = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(
    new Date(iso),
  );

export function completeDays(files: File[]) {
  const byDate = new Map<string, File>();
  for (const file of files) {
    const date = pacific(file.startTime);
    const existing = byDate.get(date);
    if (
      !existing ||
      Date.parse(file.createTime) > Date.parse(existing.createTime)
    )
      byDate.set(date, file);
  }
  const dates = [...byDate.keys()].sort().slice(-28);
  if (
    dates.length !== 28 ||
    Date.parse(dates[27]!) - Date.parse(dates[0]!) !== 27 * day
  )
    return [];
  return dates.map((date) => ({ date, file: byDate.get(date)! }));
}

export function addCsv(reach: Reach, csv: string, channel: string, scale = 1) {
  const rows: Record<string, string>[] = parse(csv, {
    columns: (headers: string[]) => {
      for (const col of [
        'channel_id',
        'video_id',
        'traffic_source_type',
        'video_thumbnail_impressions',
        'video_thumbnail_impressions_ctr',
      ])
        if (!headers.includes(col)) throw new Error('Unexpected reach columns');
      return headers;
    },
    bom: true,
    skip_empty_lines: true,
  });
  for (const r of rows) {
    const id = r.video_id,
      t = r.traffic_source_type;
    if (!id || r.channel_id !== channel || !['3', '5'].includes(t ?? ''))
      continue;
    const n = Number(r.video_thumbnail_impressions);
    if (!n) continue;
    const rate = Number(r.video_thumbnail_impressions_ctr) * scale;
    if (
      !r.video_thumbnail_impressions_ctr?.trim() ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      !Number.isFinite(rate) ||
      rate < 0 ||
      rate > 100
    )
      throw new Error('Invalid reach value');
    const pair = reach.get(id) ?? {
      search: { n: 0, weighted: 0 },
      browse: { n: 0, weighted: 0 },
    };
    const bucket = t === '5' ? pair.search : pair.browse;
    bucket.n += n;
    bucket.weighted += n * rate;
    reach.set(id, pair);
  }
}

export async function fetchReach(
  token: string,
  channel: string,
  request: typeof fetch = fetch,
) {
  async function get(url: string, body?: object) {
    const res = await request(url, {
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    });
    if (!res.ok) throw new Error('YouTube request failed (' + res.status + ')');
    return res;
  }
  async function list<T>(path: string, key: string) {
    const items: T[] = [];
    let next = '';
    do {
      const url = new URL(base + path);
      if (next) url.searchParams.set('pageToken', next);
      const page = await (await get(url.href)).json();
      items.push(...(page[key] ?? []));
      next = page.nextPageToken;
    } while (next);
    return items;
  }
  const jobs = await list<{
    id: string;
    reportTypeId: string;
    expireTime?: string;
  }>('jobs', 'jobs');
  const job = jobs.find(
    (j) => j.reportTypeId === reportTypeId && !j.expireTime,
  );
  const videos: Diagnosis[] = [];
  if (!job) {
    const available = await list<{ id: string }>('reportTypes', 'reportTypes');
    if (!available.some((r) => r.id === reportTypeId))
      throw new Error('Reach report unavailable');
    await get(base + 'jobs', {
      reportTypeId,
      name: 'Content Lab weekly reach',
    });
    return {
      videos,
      notice:
        'YouTube is preparing daily reach files. Allow up to 48 hours, then refresh.',
    };
  }
  const days = completeDays(
    await list<File>(
      'jobs/' + encodeURIComponent(job.id) + '/reports',
      'reports',
    ),
  );
  if (!days.length)
    return {
      videos,
      notice:
        'Waiting for 28 consecutive daily reports. Try manual comparison below.',
    };
  const before: Reach = new Map(),
    after: Reach = new Map();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (cursor < days.length) {
        const i = cursor++,
          file = days[i]!.file;
        const url = new URL(file.downloadUrl);
        if (url.origin !== 'https://youtubereporting.googleapis.com')
          throw new Error('Invalid download origin');
        const res = await get(url.href);
        const csv = await res.text();
        if (csv.length > 12000000) throw new Error('Reach file too large');
        addCsv(
          i < 14 ? before : after,
          csv,
          channel,
          process.env.CONTENT_LAB_CTR_UNIT === 'fraction' ? 100 : 1,
        );
      }
    }),
  );
  const through = days[27]!.date;
  const total = (id: string) =>
    after.get(id)!.search.n + after.get(id)!.browse.n;
  const ids = [...after.keys()]
    .filter((id) => before.has(id))
    .sort((a, b) => total(b) - total(a))
    .slice(0, 50);
  if (!ids.length)
    return {
      videos,
      through,
      notice: 'No overlapping videos with Search or Browse impressions.',
    };
  async function retention(start: number, end: number) {
    const query = new URLSearchParams({
      ids: 'channel==MINE',
      startDate: days[start]!.date,
      endDate: days[end]!.date,
      dimensions: 'video',
      metrics: 'views,averageViewPercentage',
      filters: 'video==' + ids.join(','),
      sort: '-views',
      maxResults: '50',
    });
    const data = await (
      await get('https://youtubeanalytics.googleapis.com/v2/reports?' + query)
    ).json();
    return new Map<string, number>(
      (data.rows ?? []).map((r: [string, number, number]) => [r[0], r[2]]),
    );
  }
  const [oldAvp, newAvp, meta] = await Promise.all([
    retention(0, 13),
    retention(14, 27),
    get(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=' +
        ids.join(','),
    ).then((r) => r.json()),
  ]);
  function period(map: Reach, id: string, avp?: number) {
    const { search, browse } = map.get(id)!;
    return windowSchema.safeParse({
      search: search.n,
      searchCtr: search.weighted / search.n,
      browse: browse.n,
      browseCtr: browse.weighted / browse.n,
      avp,
    });
  }
  for (const item of meta.items ?? []) {
    const id: string = item.id;
    if (
      !ids.includes(id) ||
      item.snippet.channelId !== channel ||
      item.status.privacyStatus !== 'public' ||
      item.status.madeForKids ||
      parseIso8601Duration(item.contentDetails.duration) <= 180 ||
      item.snippet.liveBroadcastContent !== 'none' ||
      Date.parse(item.snippet.publishedAt) >= Date.parse(days[0]!.date)
    )
      continue;
    const a = period(before, id, oldAvp.get(id)),
      b = period(after, id, newAvp.get(id));
    if (a.success && b.success)
      videos.push(
        diagnose({
          title: item.snippet.title,
          videoId: id,
          before: a.data,
          after: b.data,
        }),
      );
  }
  videos.sort(
    (a, b) =>
      Number(b.decision === 'test') - Number(a.decision === 'test') ||
      b.impressions - a.impressions,
  );
  return {
    videos,
    through,
    notice: videos.length
      ? undefined
      : 'No eligible older public videos with both traffic sources and retention in both periods.',
  };
}
