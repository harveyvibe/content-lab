'use client';
import { useState, useEffect } from 'react';
import {
  RefreshCw,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesCombined,
  Lightbulb,
} from 'lucide-react';
import type {
  Brief,
  Diagnosis,
  Period,
  SavedRecord,
  readDesk,
  Idea,
} from '@content-lab/cloud';
import { toast } from '@content-lab/ui';
import Proof, { blankRecord, experiment, isDirty } from './Proof';
import './desk.css';

type Desk = Awaited<ReturnType<typeof readDesk>> & {
  configured: boolean;
  cron: boolean;
  channel: { title: string; status: string } | null;
  recordPairs: Brief['pairs'];
};
const labels = {
  keep: 'Keep the current packaging',
  wait: 'Wait for more impressions',
  test: 'Test a new thumbnail',
  retention: 'Review retention first',
  mixed: 'Review traffic sources',
};
const reasons = {
  keep: 'Neither source lost CTR. A shift toward Browse can lower the combined rate.',
  wait: 'At least one source has fewer than 1,000 impressions in a period.',
  test: 'CTR fell by at least one point in both sources, with relatively stable viewing. Keep the title fixed and evaluate watch time in Studio.',
  retention:
    'Average percentage viewed fell by over three points. Check the opening and pacing before changing the cover.',
  mixed:
    'The two sources do not show a consistent drop of at least one point. Check audience and seasonality.',
};
const fmt = (n: number) =>
  n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const tabs = [
  ['review', 'Video review', ChartNoAxesCombined],
  ['ideas', 'Weekly ideas', Lightbulb],
  ['proof', 'Evidence', BookOpen],
] as const;
type Tab = (typeof tabs)[number][0];

function Comparison({
  v,
  start,
}: {
  v: Diagnosis;
  start: (v: Diagnosis) => void;
}) {
  return (
    <article>
      <small>{fmt(v.impressions)} Search + Browse impressions</small>
      <h3>{v.title}</h3>
      <div className="rates">
        {(
          [
            ['Search', v.before.searchCtr, v.after.searchCtr],
            ['Browse', v.before.browseCtr, v.after.browseCtr],
            ['Combined', v.previous, v.current],
            ['Avg. viewed', v.before.avp, v.after.avp],
          ] as const
        ).map(([label, old, n]) => (
          <div key={label}>
            <small>{label}</small>
            <b>
              {fmt(old)}% → {fmt(n)}%
            </b>
          </div>
        ))}
      </div>
      <strong>{labels[v.decision]}</strong>
      <p>
        {reasons[v.decision]} At the old traffic mix, current CTR would be{' '}
        {fmt(v.fixed)}%.
      </p>
      <div className="tools">
        <button onClick={() => start(v)}>Log an experiment</button>
        {v.videoId && (
          <a href={'https://studio.youtube.com/video/' + v.videoId + '/edit'}>
            Open Studio ↗
          </a>
        )}
      </div>
    </article>
  );
}
function Manual({ start }: { start: (v: Diagnosis) => void }) {
  const [result, set] = useState<Diagnosis | null>(null);
  const [error, fail] = useState('');
  const [pending, wait] = useState(false);
  const fields = [
    ['search', 'Search impressions', 40000, 20000],
    ['searchCtr', 'Search CTR (%)', 8, 8],
    ['browse', 'Browse impressions', 10000, 80000],
    ['browseCtr', 'Browse CTR (%)', 2, 2],
    ['avp', 'Average viewed (%)', 59, 60],
  ] as const;
  return (
    <details>
      <summary>Compare a video manually</summary>
      <p>
        Replace the sample with two consecutive 14-day periods from Studio.
        Enter 3.2 for 3.2%. These inputs are only saved if you log an experiment
        and save its record.
      </p>
      <form
        onChange={() => set(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const period = (prefix: string) =>
            Object.fromEntries(
              fields.map(([key]) => [key, Number(data.get(prefix + key))]),
            ) as Period;
          wait(true);
          fail('');
          try {
            const res = await fetch('/api/creator', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'compare',
                input: {
                  title: data.get('title'),
                  before: period('a'),
                  after: period('b'),
                },
              }),
            });
            const payload = await res.json();
            if (!res.ok) throw Error(payload.error);
            set(payload);
          } catch (e) {
            fail(e instanceof Error ? e.message : 'Comparison unavailable.');
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset disabled={pending}>
          <label>
            Video title
            <input
              maxLength={220}
              required
              name="title"
              defaultValue="Example · Traffic mix"
            />
          </label>
          <div className="fields">
            {['Previous 14 days', 'Latest 14 days'].map((label, i) => (
              <div key={label}>
                <b>{label}</b>
                {fields.map(([key, name, a, b]) => (
                  <label key={key}>
                    {name}
                    <input
                      type="number"
                      name={(i ? 'b' : 'a') + key}
                      step={name.includes('%') ? 'any' : 1}
                      min={name.includes('%') ? 0 : 1}
                      max={name.includes('%') ? 100 : undefined}
                      required
                      defaultValue={i ? b : a}
                    />
                  </label>
                ))}
              </div>
            ))}
          </div>
          <button className="action">Compare periods</button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && <Comparison v={result} start={start} />}
    </details>
  );
}

export default function CreatorDesk() {
  const [desk, set] = useState<Desk | null>(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const [tab, open] = useState<Tab>('review'),
    [draft, change] = useState<SavedRecord | null>(null),
    [index, pick] = useState(0);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('tab') === 'proof') open('proof');
    if (q.get('error')) fail(q.get('error')!);
    fetch('/api/creator', { cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401) {
          location.assign('/login?next=/creator');
          return;
        }
        if (!r.ok) throw Error();
        set(await r.json());
      })
      .catch(() => fail('Could not load this workspace. Try reloading.'));
  }, []);
  async function submit(data: object, disconnect = false) {
    wait(true);
    fail('');
    try {
      const res = await fetch(
        disconnect ? '/api/youtube/disconnect' : '/api/creator',
        {
          method: disconnect ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
      );
      if (disconnect && res.ok) {
        location.reload();
        return true;
      }
      const payload = await res.json();
      if (!res.ok)
        throw Error(payload.error || 'Could not update this workspace.');
      if ('action' in data && data.action === 'save' && draft) {
        const saved = (payload as Desk).records.find(
          (item) => item.record.id === draft.record.id,
        );
        if (saved)
          change((current) => (current === draft ? saved : current));
      }
      set(payload);
      pick(0);
      toast.success('Creator Desk updated.');
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Refresh failed.';
      fail(msg);
      toast.error(msg);
      return false;
    } finally {
      wait(false);
    }
  }
  if (!desk) return <p role="status">{error || 'Opening your workspace…'}</p>;
  const report = desk.reports[index];
  function edit(next: SavedRecord) {
    if (
      isDirty(draft, desk!.records) &&
      !confirm('Replace the current editor draft? Save any changes first.')
    )
      return;
    change(next);
    open('proof');
  }
  function start(v: Diagnosis) {
    const existing = desk!.records.find((s) =>
      v.videoId ? s.record.videoId === v.videoId : s.record.title === v.title,
    );
    const record = existing?.record ?? blankRecord(v.title, v.videoId);
    edit({
      revision: existing?.revision ?? 0,
      record: {
        ...record,
        experiments: [
          ...record.experiments,
          experiment(
            labels[v.decision] +
              '. CTR ' +
              fmt(v.previous) +
              '% → ' +
              fmt(v.current) +
              '%, average viewed ' +
              fmt(v.before.avp) +
              '% → ' +
              fmt(v.after.avp) +
              '%.',
          ),
        ],
      },
    });
  }
  function plan(idea: Idea) {
    const record = blankRecord(idea.title);
    record.script = [
      idea.angle,
      idea.hook,
      idea.thumbnail,
      'Reference: https://youtu.be/' + idea.reference.id,
    ].join('\n');
    edit({ record, revision: 0 });
  }
  const lessons = desk.records
    .flatMap(({ record: r }) =>
      [...r.experiments.map((e) => e.lesson), r.outcome]
        .filter(Boolean)
        .map((text) => ({ title: r.title, text })),
    )
    .slice(0, 3);
  return (
    <div className="desk">
      <div className="top">
        <div>
          <h1>Creator Desk</h1>
          <p>
            {desk.channel?.title || 'Your private workspace'} ·{' '}
            {desk.enabled ? 'Weekly reports on' : 'On demand'}
          </p>
        </div>
        <div className="tools">
          {desk.channel && (
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    'Disconnect, stop weekly reports and remove all reports? Your saved production records will stay. Unsaved edits will be lost.',
                  )
                )
                  void submit({}, true);
              }}
            >
              Disconnect
            </button>
          )}
          {desk.channel?.status !== 'connected' &&
            (desk.configured ? (
              <a
                className="button"
                href="/api/youtube/connect?returnTo=/creator"
              >
                {desk.channel ? 'Reconnect' : 'Connect'} YouTube{' '}
                <ArrowUpRight />
              </a>
            ) : (
              <small>YouTube OAuth is not configured</small>
            ))}
          <button
            className="action"
            disabled={busy}
            onClick={() => submit({ action: 'refresh' })}
          >
            <RefreshCw />
            {busy ? 'Working…' : 'Run report'}
          </button>
        </div>
      </div>
      <div className="settings">
        <label className="check">
          <input
            type="checkbox"
            checked={desk.enabled}
            disabled={busy || (!desk.cron && !desk.enabled)}
            onChange={(e) =>
              submit({ action: 'weekly', enabled: e.target.checked })
            }
          />
          Prepare weekly reports
        </label>
        <small>
          {desk.cron
            ? 'Reports appear here. Connected runs may create a daily YouTube Reporting job.'
            : 'Set CRON_SECRET to enable scheduled reports. Manual reports remain available.'}
        </small>
        {!!desk.reports.length && (
          <select
            aria-label="Report history"
            value={index}
            onChange={(e) => pick(Number(e.target.value))}
          >
            {desk.reports.map((r, i) => (
              <option key={r.created} value={i}>
                {new Date(r.created).toLocaleString()}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <nav aria-label="Creator tools">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => open(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </nav>
      {report?.notices.map((n) => (
        <p key={n} className="notice">
          {n}
        </p>
      ))}
      <section hidden={tab !== 'review'}>
        <h2>Which videos deserve another test?</h2>
        <p>
          Two 14-day windows{report?.through ? ' ending ' + report.through : ''}
          . Search and Browse only. The thresholds are working assumptions.
          Check eligibility in{' '}
          <a href="https://support.google.com/youtube/answer/16391400?hl=en">
            YouTube Studio
          </a>{' '}
          and judge A/B results by watch time.
        </p>
        {!report?.videos.length && (
          <div className="empty">
            <b>
              {desk.channel
                ? 'Run a report to check older public videos.'
                : 'Connect YouTube for automatic comparisons.'}
            </b>
            <p>
              Reports scan up to 50 overlapping videos, then select public
              uploads longer than three minutes with both sources and retention
              available. You can try the example below now.
            </p>
          </div>
        )}
        {report?.videos.slice(0, 3).map((v) => (
          <Comparison key={v.videoId} v={v} start={start} />
        ))}
        {(report?.videos.length ?? 0) > 3 && (
          <details>
            <summary>All other comparisons</summary>
            {report?.videos.slice(3).map((v) => (
              <Comparison key={v.videoId} v={v} start={start} />
            ))}
          </details>
        )}
        {desk.records.map(({ record }) => {
          if (!record.videoId || !record.experiments.length) return null;
          const current = report?.videos.find(
            (v) => v.videoId === record.videoId,
          );
          if (!current) return null;
          return (
            <details key={record.id} open>
              <summary>Follow up · {record.title}</summary>
              {record.experiments.slice(-3).map((x, i) => (
                <p key={i}>
                  {x.date} · {x.hypothesis} · {x.verdict} {x.lesson}
                </p>
              ))}
              <p>
                Latest window through {report?.through} · {fmt(current.current)}
                % combined CTR and {fmt(current.after.avp)}% average viewed.
                Periods may overlap. Check the actual experiment verdict in
                Studio.
              </p>
              <button
                onClick={() =>
                  edit(desk.records.find((s) => s.record.id === record.id)!)
                }
              >
                Record result
              </button>
            </details>
          );
        })}
        <Manual start={start} />
      </section>
      <section hidden={tab !== 'ideas'}>
        <h2>What to film next</h2>
        <p>
          Recent breakouts from up to three watchlist channels, then saved
          videos. Drafts use public questions with no replies when available.
          Check the source and put your own result on screen.
        </p>
        {lessons.length > 0 && (
          <details open>
            <summary>Lessons from your records</summary>
            {lessons.map((l, i) => (
              <p key={i}>
                <b>{l.title}</b> · {l.text}
              </p>
            ))}
          </details>
        )}
        {!report?.ideas.length && (
          <div className="empty">
            <a href="/saved">Open Saved &amp; Watchlist ↗</a>
            <p>Save a long video or follow a competitor, then run a report.</p>
          </div>
        )}
        {report?.ideas.map((idea) => (
          <article key={idea.reference.id}>
            <h3>{idea.title}</h3>
            <p>{idea.angle}</p>
            <dl>
              <dt>Open with</dt>
              <dd>{idea.hook}</dd>
              <dt>Thumbnail</dt>
              <dd>{idea.thumbnail}</dd>
              <dt>Reference</dt>
              <dd>
                <a href={'/video/' + idea.reference.id}>
                  {idea.reference.title}
                </a>{' '}
                · {fmt(idea.reference.score)}× baseline ·{' '}
                {fmt(idea.reference.views)} views
              </dd>
              {idea.own && (
                <>
                  <dt>Your example</dt>
                  <dd>
                    <a href={'/video/' + idea.own.id}>{idea.own.title}</a> ·{' '}
                    {fmt(idea.own.score)}× baseline
                  </dd>
                </>
              )}
              {idea.question && (
                <>
                  <dt>Viewer question</dt>
                  <dd>
                    <a href={'https://youtu.be/' + idea.questionVideoId}>
                      {idea.question}
                    </a>
                  </dd>
                </>
              )}
            </dl>
            <button onClick={() => plan(idea)}>
              Start production record <ArrowUpRight />
            </button>
          </article>
        ))}
      </section>
      <section hidden={tab !== 'proof'}>
        <Proof
          records={desk.records}
          draft={draft}
          pairs={[...desk.recordPairs, ...(report?.pairs ?? [])]}
          change={change}
          submit={submit}
          busy={busy}
        />
      </section>
    </div>
  );
}
