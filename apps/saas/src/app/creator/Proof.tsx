'use client';
import { useState } from 'react';
import type {
  ProductionRecord as RecordData,
  SavedRecord,
  Pair,
} from '@content-lab/cloud';
import { Plus, Download, Save, Trash2 } from 'lucide-react';

export function blankRecord(title = '', videoId = ''): RecordData {
  return {
    title,
    videoId,
    id: crypto.randomUUID(),
    script: '',
    edit: '',
    contribution: '',
    issues: '',
    reviewer: '',
    checks: [],
    experiments: [],
    sources: [],
    outcome: '',
  };
}
export function experiment(hypothesis = '') {
  return {
    date: new Date().toISOString().slice(0, 10),
    hypothesis,
    variants: '',
    verdict: 'planned' as const,
    lesson: '',
  };
}
const labels = {
  rights: 'Usage rights checked',
  original: 'Original contribution visible',
  disclosure: 'AI disclosure reviewed',
  promise: 'Title and thumbnail match the video',
};
function exportNotes(records: RecordData[]) {
  const lines = [
    'Private production review',
    'Generated ' + new Date().toISOString(),
    'For a channel review, show how representative episodes were researched, filmed and edited. Verify the current instructions in Studio.',
    'https://support.google.com/youtube/answer/9564590?hl=en',
  ];
  for (const r of records) {
    lines.push(
      '',
      '–– ' + r.title + ' ––',
      r.videoId,
      'Contribution: ' + r.contribution,
      'Script and raw files: ' + r.script,
      'Edit history: ' + r.edit,
      'Reviewer: ' + r.reviewer,
      'Issues and fixes: ' + r.issues,
      ...Object.entries(labels).map(
        ([k, v]) => (r.checks.some((x) => x === k) ? '[x] ' : '[ ] ') + v,
      ),
      ...r.sources.map((s) =>
        [s.time, s.source, s.license, s.change].join(' | '),
      ),
      ...r.experiments.map((e) =>
        [e.date, e.hypothesis, e.variants, e.verdict, e.lesson].join(' | '),
      ),
      'Outcome: ' + r.outcome,
    );
  }
  const url = URL.createObjectURL(
    new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'private-production-review.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Props = {
  records: SavedRecord[];
  draft: SavedRecord | null;
  pairs: Pair[];
  change: (next: SavedRecord | null) => void;
  submit: (data: object) => Promise<boolean>;
  busy: boolean;
};
function History({ id }: { id: string }) {
  const [rows, setRows] = useState<
    (SavedRecord & { updated: number })[] | null
  >(null);
  const [error, setError] = useState(false);
  return (
    <details
      onToggle={async (e) => {
        if (!e.currentTarget.open || rows) return;
        setError(false);
        try {
          const r = await fetch(
            '/api/creator?history=' + encodeURIComponent(id),
            { cache: 'no-store' },
          );
          if (!r.ok) throw Error();
          setRows(await r.json());
        } catch {
          setError(true);
        }
      }}
    >
      <summary>Previous versions</summary>
      {error ? (
        <p>Close and reopen to retry.</p>
      ) : !rows ? (
        <p>Loading…</p>
      ) : (
        rows.map((v) => (
          <div className="tools" key={v.revision}>
            <span>
              Revision {v.revision} · {new Date(v.updated).toLocaleString()}
            </span>
            <button type="button" onClick={() => exportNotes([v.record])}>
              Download
            </button>
          </div>
        ))
      )}
    </details>
  );
}
export function isDirty(draft: SavedRecord | null, records: SavedRecord[]) {
  if (!draft) return false;
  const saved = records.find((item) => item.record.id === draft.record.id);
  if (!saved || draft.revision !== saved.revision) return true;
  return (Object.keys(saved.record) as (keyof RecordData)[]).some(
    (key) =>
      JSON.stringify(saved.record[key]) !== JSON.stringify(draft.record[key]),
  );
}
export default function Proof({
  records,
  draft,
  pairs,
  change,
  submit,
  busy,
}: Props) {
  const dirty = isDirty(draft, records);
  const r = draft?.record;
  function select(next: SavedRecord) {
    if (dirty && !confirm('Discard unsaved edits?')) return;
    change(next);
  }
  function update(patch: Partial<RecordData>) {
    if (draft) {
      change({ ...draft, record: { ...draft.record, ...patch } });
    }
  }
  return (
    <div className="proof">
      <aside>
        <button
          className="action"
          onClick={() => select({ record: blankRecord(), revision: 0 })}
        >
          <Plus />
          New record
        </button>
        {records.map((s) => (
          <button
            className="record"
            key={s.record.id}
            aria-pressed={r?.id === s.record.id}
            onClick={() => select(s)}
          >
            {s.record.title}
            <small>
              {s.record.checks.length}/4 checked · Revision {s.revision}
            </small>
          </button>
        ))}
        {!!records.length && (
          <button onClick={() => exportNotes(records.map((s) => s.record))}>
            <Download />
            Export saved records
          </button>
        )}
      </aside>
      <div className="min-w-0">
        <h2>Production evidence</h2>
        <p>
          Keep private references to original files, permissions and edits.
          Anyone with the exported file can read your notes. Avoid passwords and
          signed links.
        </p>
        <details open={!!pairs.length}>
          <summary>Review similar uploads ({pairs.length})</summary>
          <p>
            Shared layouts can be intentional. Compare the actual work in each
            video before drawing conclusions.
          </p>
          {pairs.map((p, i) => (
            <div key={i} className="entry">
              <b>{p.a}</b> and <b>{p.b}</b>
              <p>{p.reason}</p>
              <button
                onClick={() => {
                  const item = blankRecord(p.a);
                  item.issues =
                    'Compare with ' +
                    p.b +
                    ' — ' +
                    p.reason +
                    '. What changed?';
                  select({ record: item, revision: 0 });
                }}
              >
                Document differences
              </button>
            </div>
          ))}
          {!pairs.length && (
            <p>
              No matches available. Refresh with YouTube connected or save
              multiple production records to compare titles.
            </p>
          )}
        </details>
        {!r || !draft ? (
          <p>
            Choose a record or start a new one. Include representative examples
            across your channel when preparing a{' '}
            <a href="https://support.google.com/youtube/answer/9564590?hl=en">
              YPP review
            </a>
            . Approval is decided by YouTube.
          </p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await submit({ action: 'save', ...draft });
            }}
          >
            {draft.revision > 1 && (
              <History key={r.id + draft.revision} id={r.id} />
            )}
            <fieldset disabled={busy}>
              <div className="fields">
                <label>
                  Working title
                  <input
                    required
                    maxLength={220}
                    value={r.title}
                    onChange={(e) => update({ title: e.target.value })}
                  />
                </label>
                <label>
                  YouTube video ID (optional)
                  <input
                    pattern={'[a-zA-Z0-9_\\-]{11}'}
                    maxLength={11}
                    value={r.videoId}
                    onChange={(e) => update({ videoId: e.target.value })}
                  />
                </label>
              </div>
              {(
                [
                  ['contribution', 'What did you add or investigate?'],
                  ['script', 'Script, recording and original file references'],
                  ['edit', 'Edit versions and project timeline'],
                  ['issues', 'Review findings, fixes and dates'],
                  ['reviewer', 'Reviewed by'],
                ] as const
              ).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <textarea
                    rows={k === 'reviewer' ? 1 : 2}
                    maxLength={1500}
                    value={r[k]}
                    onChange={(e) => update({ [k]: e.target.value })}
                  />
                </label>
              ))}
              <h3>Footage and licenses</h3>
              {r.sources.map((s, i) => (
                <div className="entry" key={i}>
                  <div className="fields">
                    {(
                      [
                        ['time', 'Timecode'],
                        ['source', 'Source and author'],
                        ['license', 'Rights, expiry and evidence'],
                        ['change', 'Commentary or transformation'],
                      ] as const
                    ).map(([k, label]) => (
                      <label key={k}>
                        {label}
                        <input
                          maxLength={1500}
                          value={s[k]}
                          onChange={(e) =>
                            update({
                              sources: r.sources.map((v, j) =>
                                i === j ? { ...v, [k]: e.target.value } : v,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      update({ sources: r.sources.filter((_, j) => i !== j) })
                    }
                  >
                    Remove source
                  </button>
                </div>
              ))}
              <button
                disabled={r.sources.length >= 40}
                type="button"
                onClick={() =>
                  update({
                    sources: [
                      ...r.sources,
                      { time: '', source: '', license: '', change: '' },
                    ],
                  })
                }
              >
                <Plus />
                Add source
              </button>
              <h3>Before publishing</h3>
              {(Object.keys(labels) as RecordData['checks']).map((k) => (
                <label key={k} className="check">
                  <input
                    type="checkbox"
                    checked={r.checks.includes(k)}
                    onChange={(e) =>
                      update({
                        checks: e.target.checked
                          ? [...r.checks, k]
                          : r.checks.filter((v) => v !== k),
                      })
                    }
                  />
                  {labels[k]}
                </label>
              ))}
              <h3>Experiments and results</h3>
              {r.experiments.map((x, i) => {
                const set = (k: keyof typeof x, value: string) =>
                  update({
                    experiments: r.experiments.map((v, j) =>
                      i === j ? { ...v, [k]: value } : v,
                    ),
                  });
                return (
                  <div className="entry" key={i}>
                    <label>
                      Start date
                      <input
                        type="date"
                        value={x.date}
                        onChange={(e) => set('date', e.target.value)}
                      />
                    </label>
                    <label>
                      Hypothesis and baseline
                      <textarea
                        maxLength={1500}
                        value={x.hypothesis}
                        onChange={(e) => set('hypothesis', e.target.value)}
                      />
                    </label>
                    <label>
                      Original and challenger
                      <input
                        maxLength={1500}
                        value={x.variants}
                        onChange={(e) => set('variants', e.target.value)}
                      />
                    </label>
                    <label>
                      Studio watch-time verdict
                      <select
                        value={x.verdict}
                        onChange={(e) => set('verdict', e.target.value)}
                      >
                        {[
                          'planned',
                          'running',
                          'original',
                          'variant',
                          'inconclusive',
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      What will you repeat?
                      <input
                        maxLength={1500}
                        value={x.lesson}
                        onChange={(e) => set('lesson', e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          experiments: r.experiments.filter((_, j) => i !== j),
                        })
                      }
                    >
                      Remove experiment
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                disabled={r.experiments.length >= 40}
                onClick={() =>
                  update({ experiments: [...r.experiments, experiment()] })
                }
              >
                <Plus />
                Add experiment
              </button>
              <label>
                Post-publish results and next action
                <textarea
                  value={r.outcome}
                  maxLength={1500}
                  onChange={(e) => update({ outcome: e.target.value })}
                />
              </label>
              <div className="tools">
                <button className="action">
                  <Save />
                  Save record
                </button>
                <button type="button" onClick={() => exportNotes([r])}>
                  <Download />
                  Export draft
                </button>
                {!!draft.revision && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        confirm('Delete this record and its history?') &&
                        (await submit({
                          action: 'delete',
                          id: r.id,
                          revision: draft.revision,
                        }))
                      ) {
                        change(null);
                      }
                    }}
                  >
                    <Trash2 />
                    Delete
                  </button>
                )}
                {dirty && <small>Unsaved edits</small>}
              </div>
            </fieldset>
          </form>
        )}
      </div>
    </div>
  );
}
