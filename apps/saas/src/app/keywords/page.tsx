'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Flame, Loader2, Search, TrendingUp } from 'lucide-react';
import {
  formatCompactNumber,
  formatMultiplier,
  type KeywordResearchResult,
} from '@content-lab/core/client';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
} from '@/lib/saas-bus';

const REGIONS = [
  { label: 'US / English', hl: 'en', gl: 'US' },
  { label: 'UK / English', hl: 'en', gl: 'GB' },
  { label: 'Vietnam / Vietnamese', hl: 'vi', gl: 'VN' },
  { label: 'Japan / Japanese', hl: 'ja', gl: 'JP' },
];

export default function KeywordsPage() {
  const [seed, setSeed] = useState('');
  const [regionIdx, setRegionIdx] = useState(0);
  const [expand, setExpand] = useState(true);
  const [scoreComp, setScoreComp] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<KeywordResearchResult | null>(null);

  async function runResearch(overrideSeed?: string) {
    const q = (overrideSeed ?? seed).trim();
    if (!q) return;
    const region = REGIONS[regionIdx] || REGIONS[0]!;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        q,
        hl: region.hl,
        gl: region.gl,
        expand: String(expand),
        score: String(scoreComp),
      });
      const res = await fetch(`/api/keywords?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'Keyword research failed.');
      }
      dispatchQuotaRefresh();
      setData(json as KeywordResearchResult);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Keyword research failed.',
      );
    } finally {
      setLoading(false);
    }
  }

  const verdictStyle =
    data?.competition?.verdict === 'high_opportunity'
      ? 'border-cl-success/25 bg-cl-success-soft text-cl-success'
      : data?.competition?.verdict === 'saturated'
        ? 'border-cl-danger/25 bg-cl-danger-soft text-cl-danger'
        : 'border-cl-warning/25 bg-cl-warning-soft text-cl-warning';

  const verdictLabel =
    data?.competition?.verdict === 'high_opportunity'
      ? 'High Opportunity'
      : data?.competition?.verdict === 'saturated'
        ? 'Competitive'
        : 'Balanced';

  return (
    <div className="space-y-6">
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-7"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <h1 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
          Keyword Ideas
        </h1>
        <p className="mt-1.5 text-sm text-cl-ink-secondary">
          Expand real YouTube autocomplete searches and check whether smaller channels are breaking through in the top 10 results.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runResearch();
          }}
          className="mt-5 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <label htmlFor="keyword-seed" className="sr-only">
              Seed keyword
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted"
              aria-hidden="true"
            />
            <input
              id="keyword-seed"
              name="q"
              type="text"
              autoComplete="off"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder="Enter a topic (e.g., “standing desk”, “beginner pottery”)…"
              className="h-11 w-full rounded-xl border border-cl-border-strong bg-cl-surface pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            />
          </div>
          <select
            aria-label="Target region"
            value={regionIdx}
            onChange={(e) => setRegionIdx(Number(e.target.value))}
            className="h-11 rounded-xl border border-cl-border-strong bg-cl-surface px-3 text-xs font-medium text-cl-ink focus:border-cl-accent focus:outline-none"
          >
            {REGIONS.map((r, idx) => (
              <option key={r.label} value={idx}>
                {r.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={loading || !seed.trim()}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cl-accent px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {loading ? 'Exploring…' : 'Explore Keywords'}
          </button>
        </form>

        <div className="mt-3.5 flex flex-wrap items-center gap-5 text-xs text-cl-ink-secondary">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={expand}
              onChange={(e) => setExpand(e.target.checked)}
              className="accent-cl-accent"
            />
            Expand question &amp; alphabet ideas
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={scoreComp}
              onChange={(e) => setScoreComp(e.target.checked)}
              className="accent-cl-accent"
            />
            Score top-10 competition &amp; small-channel breakthroughs
          </label>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft px-4 py-3 text-sm text-cl-danger"
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-3 rounded-2xl border border-cl-border bg-cl-surface p-8 text-sm text-cl-accent">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Pulling YouTube autocomplete ideas and scoring top-10 results…
        </div>
      )}

      {!loading && data && (
        <div className="space-y-6">
          {data.competition && (
            <section
              className="rounded-3xl border border-cl-border bg-cl-surface p-6"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-cl-ink">
                    Opportunity Score for “{data.seed}”
                  </h2>
                  <p className="text-xs tabular-nums text-cl-ink-secondary">
                    Median Top-10 Views:{' '}
                    {formatCompactNumber(data.competition.medianTopViews)}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${verdictStyle}`}
                >
                  {verdictLabel}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">Opportunity</div>
                  <div className="mt-1 text-2xl font-bold text-cl-accent">
                    {data.competition.opportunityScore}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">Search Demand</div>
                  <div className="mt-1 text-2xl font-bold text-cl-success">
                    {data.competition.demandProxy}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">Competition</div>
                  <div className="mt-1 text-2xl font-bold text-cl-warning">
                    {data.competition.competitionScore}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">
                    Small-Channel Wins
                  </div>
                  <div className="mt-1 text-2xl font-bold text-cl-ink">
                    {data.competition.smallChannelBreakthroughs} / 10
                  </div>
                </div>
              </div>

              {data.competition.topVideos.length > 0 && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-cl-border text-cl-ink-secondary">
                        <th className="py-2.5 pr-3 font-semibold">#</th>
                        <th className="py-2.5 pr-3 font-semibold">Top Video</th>
                        <th className="py-2.5 pr-3 font-semibold">Channel</th>
                        <th className="py-2.5 pr-3 font-semibold">Subs</th>
                        <th className="py-2.5 pr-3 font-semibold">Views</th>
                        <th className="py-2.5 pr-3 font-semibold">Outlier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cl-border tabular-nums">
                      {data.competition.topVideos.map((v, i) => (
                        <tr key={v.video.id} className="hover:bg-cl-surface-subtle/60">
                          <td className="py-2.5 pr-3 text-cl-ink-muted">{i + 1}</td>
                          <td className="py-2.5 pr-3">
                            <Link
                              href={`/video/${v.video.id}`}
                              className="font-semibold text-cl-ink hover:text-cl-accent"
                            >
                              {v.video.title}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3 text-cl-ink-secondary">
                            {v.channel?.title || v.video.channelTitle || '—'}
                          </td>
                          <td className="py-2.5 pr-3 text-cl-ink-secondary">
                            {formatCompactNumber(v.channel?.subscriberCount)}
                          </td>
                          <td className="py-2.5 pr-3 font-medium text-cl-ink">
                            {formatCompactNumber(v.video.viewCount)}
                          </td>
                          <td className="py-2.5 pr-3 font-bold text-cl-accent">
                            {formatMultiplier(v.outlier.outlierScore)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="mb-4 flex items-center gap-2 text-base font-bold text-cl-ink">
              <TrendingUp className="h-4 w-4 text-cl-success" aria-hidden="true" />
              Autocomplete Ideas ({data.suggestions.length})
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.suggestions.map((s) => (
                <div
                  key={s.keyword}
                  className="flex items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-cl-ink">
                      {s.keyword}
                    </div>
                    <div className="mt-0.5 text-[11px] capitalize text-cl-ink-muted">
                      {s.category.replace('_', ' ')}
                      {s.modifier ? ` · ${s.modifier}` : ''}
                    </div>
                  </div>
                  <Link
                    href={`/discover?q=${encodeURIComponent(s.keyword)}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cl-accent-soft px-2.5 py-1.5 text-[11px] font-semibold text-cl-accent-ink transition-colors hover:bg-cl-accent hover:text-white"
                  >
                    <Flame className="h-3 w-3" aria-hidden="true" />
                    Outliers
                  </Link>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
