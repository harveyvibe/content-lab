import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { ensureCloudDbReady, resetCloudDbForTesting } from '../src/db/init.js';
import {
  buildIdeas,
  diagnose,
  recordSchema,
  titlePairs,
  type Brief,
} from '../src/creator/model.js';
import {
  addCsv,
  completeDays,
  fetchReach,
  type Reach,
} from '../src/creator/reach.js';
import {
  readDesk,
  recordHistory,
  writeRecord,
  deleteRecord,
  refreshDesk,
  setWeekly,
  dueDesks,
} from '../src/creator/store.js';
import {
  disconnectYouTubeConnection,
  saveYouTubeConnection,
} from '../src/youtube/oauth.js';
import { runCreatorWeek } from '../src/creator/weekly.js';

const before = {
  search: 40000,
  searchCtr: 8,
  browse: 10000,
  browseCtr: 2,
  avp: 59,
};
const after = { ...before, search: 20000, browse: 80000, avp: 60 };
const fixture = { title: 'Trees', before, after };
describe('source comparisons', () => {
  it('explains a mix shift without recommending a new thumbnail', () => {
    expect(diagnose(fixture)).toMatchObject({
      decision: 'keep',
      previous: 6.8,
      current: 3.2,
      fixed: 6.8,
    });
  });
  it('requires both sources, volume and steady viewing', () => {
    const dropped = { ...after, searchCtr: 4, browseCtr: 1 };
    expect(diagnose({ ...fixture, after: dropped }).decision).toBe('test');
    expect(
      diagnose({ ...fixture, after: { ...dropped, search: 50 } }).decision,
    ).toBe('wait');
    expect(
      diagnose({ ...fixture, after: { ...dropped, avp: 45 } }).decision,
    ).toBe('retention');
    expect(
      diagnose({ ...fixture, after: { ...dropped, browseCtr: 3 } }).decision,
    ).toBe('mixed');
  });
});
const header =
  'channel_id,video_id,traffic_source_detail,traffic_source_type,video_thumbnail_impressions,video_thumbnail_impressions_ctr';
const files = Array.from({ length: 28 }, (_, i) => ({
  startTime: new Date(Date.UTC(2026, 4, i + 1, 7)).toISOString(),
  createTime: '2026-06-01T00:00:00Z',
  downloadUrl: 'https://youtubereporting.googleapis.com/media/' + i,
}));
describe('YouTube reporting', () => {
  it('takes the latest replacement and rejects gaps', () => {
    const replacement = { ...files[1]!, createTime: '2026-06-02T00:00:00Z' };
    expect(completeDays([...files, replacement])[1]?.file).toEqual(replacement);
    expect(completeDays(files.slice(1))).toHaveLength(0);
  });
  it('weights CSV by impressions, parses quoted details and isolates channels', () => {
    const map: Reach = new Map();
    addCsv(
      map,
      header +
        '\r\nUC,A,"query, one",5,100,2\r\nUC,A,,5,300,6\r\nOTHER,A,,5,500,3',
      'UC',
    );
    expect(map.get('A')?.search).toEqual({ n: 400, weighted: 2000 });
    expect(() => addCsv(map, 'bad,header\n0,1', 'UC')).toThrow();
  });
  it('provisions the combined job only when missing', async () => {
    const urls: string[] = [];
    const result = await fetchReach('t', 'UC', async (url, init) => {
      urls.push(init?.method + ' ' + new URL(String(url)).pathname);
      return Response.json({
        reportTypes: [{ id: 'channel_reach_combined_a1' }],
      });
    });
    expect(result.notice).toContain('48 hours');
    expect(urls).toEqual([
      'GET /v1/jobs',
      'GET /v1/reportTypes',
      'POST /v1/jobs',
    ]);
  });
  it('joins 28 files with retention and long public metadata', async () => {
    const result = await fetchReach('t', 'UC', async (url, init) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        'Bearer t',
      );
      const u = new URL(String(url));
      if (u.pathname === '/v1/jobs')
        return Response.json({
          jobs: [{ id: 'X', reportTypeId: 'channel_reach_combined_a1' }],
        });
      if (u.pathname === '/v1/jobs/X/reports')
        return Response.json({ reports: files });
      if (u.pathname.startsWith('/media/')) {
        const first = Number(u.pathname.split('/').pop()) < 14;
        return new Response(
          header +
            '\nUC,A,,3,100,' +
            (first ? 5 : 3) +
            '\nUC,A,,5,100,' +
            (first ? 7 : 4),
        );
      }
      if (u.pathname === '/v2/reports')
        return Response.json({ rows: [['A', 50, 50]] });
      return Response.json({
        items: [
          {
            id: 'A',
            snippet: {
              title: 'A',
              channelId: 'UC',
              publishedAt: '2025-01-01',
              liveBroadcastContent: 'none',
            },
            status: { privacyStatus: 'public' },
            contentDetails: { duration: 'PT8M' },
          },
        ],
      });
    });
    expect(result.videos[0]).toMatchObject({
      decision: 'test',
      impressions: 2800,
      videoId: 'A',
    });
    expect(result.through).toBe('2026-05-28');
  });
});
it('grounds drafts in references, real questions and channel examples', () => {
  const ref = {
    title: 'Coastal garden trial',
    views: 4000,
    score: 3,
    id: 'src',
  };
  const ideas = buildIdeas(
    [ref, ref, ref, ref],
    [{ ...ref, id: 'mine' }],
    [{ text: 'What survives in a coastal garden?', id: 'src' }],
  );
  expect(ideas).toHaveLength(3);
  expect(ideas[0]?.hook).toContain('viewer’s question');
  expect(ideas[0]?.hook).toContain('“What survives in a coastal garden?”');
  expect(ideas[0]?.angle).toContain('“Coastal garden trial”');
  expect(ideas[0]?.questionVideoId).toBe('src');
  expect(ideas[0]?.own?.id).toBe('mine');
  expect(buildIdeas([], [], [])).toEqual([]);
  expect(
    titlePairs([ref, { ...ref, title: 'Coastal garden trial 2' }]),
  ).toHaveLength(1);
});
describe('workspace records and opt-in reporting', () => {
  const report: Brief = {
    channel: null,
    created: 'today',
    ideas: [],
    videos: [],
    notices: [],
    pairs: [],
  };
  const item = recordSchema.parse({
    id: randomUUID(),
    videoId: '',
    title: 'Private',
    contribution: 'org',
    edit: 'v2',
    script: 'raw',
    issues: '',
    reviewer: '',
    checks: [],
    sources: [],
    experiments: [],
    outcome: '',
  });
  beforeAll(async () => {
    process.env.CONTENT_LAB_DB_PATH = ':memory:';
    process.env.CONTENT_LAB_VAULT_SECRET =
      'test-vault-secret-creator-private-2027';
    resetCloudDbForTesting();
    await ensureCloudDbReady();
  });
  afterAll(() => {
    resetCloudDbForTesting();
    delete process.env.CONTENT_LAB_DB_PATH;
    delete process.env.CONTENT_LAB_VAULT_SECRET;
  });
  it('rejects stale changes and cross-workspace reads, updates and deletes', async () => {
    expect(await writeRecord('one', item, 0)).toBe(true);
    expect(await writeRecord('one', item, 0)).toBe(false);
    expect((await readDesk('two')).records).toEqual([]);
    expect(await writeRecord('two', item, 1)).toBe(false);
    expect(await deleteRecord('two', item.id, 1)).toBe(false);
    expect(await writeRecord('one', { ...item, issues: 'fixed' }, 1)).toBe(
      true,
    );
    expect((await recordHistory('one', item.id))[0]?.record.issues).toBe('');
    expect(await recordHistory('two', item.id)).toEqual([]);
    expect(await deleteRecord('one', item.id, 1)).toBe(false);
    expect(await deleteRecord('one', item.id, 2)).toBe(true);
    expect(await recordHistory('one', item.id)).toEqual([]);
  });
  it('keeps a comparison through four failed syncs', async () => {
    await refreshDesk('retry', false, async () => ({
      ...report,
      channel: 'mine',
      through: '2026-12-31',
    }));
    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await refreshDesk('retry', false, async () => ({
        ...report,
        channel: 'mine',
      }));
    }
    expect((await readDesk('retry')).reports.some((r) => r.through)).toBe(true);
  });
  it('runs without a channel and respects scheduling and concurrent claims', async () => {
    expect(await runCreatorWeek('new', true)).toBe(false);
    await setWeekly('new', true);
    expect(await dueDesks()).toContain('new');
    expect(await runCreatorWeek('new', true)).toBe(true);
    expect(await dueDesks()).not.toContain('new');
    expect((await readDesk('new')).reports[0]?.ideas).toEqual([]);
    await refreshDesk('overlap', false, async () => {
      expect(await refreshDesk('overlap', false, async () => report)).toBe(
        false,
      );
      return report;
    });
  });
  it('removes reports and invalidates in-flight work on disconnect while keeping authored notes', async () => {
    await saveYouTubeConnection({
      workspaceId: 'my',
      channelId: 'UC',
      channelTitle: 'mine',
      accessToken: 'not-real',
    });
    await setWeekly('my', true);
    await writeRecord('my', item, 0);
    await refreshDesk('my', false, async () => report);
    const saved = await refreshDesk('my', false, async () => {
      await disconnectYouTubeConnection('my', async () => Response.json({}));
      return report;
    });
    expect(saved).toBe(false);
    const state = await readDesk('my');
    expect(state.enabled).toBe(false);
    expect(state.reports).toHaveLength(0);
    expect(state.records).toHaveLength(1);
  });
});
