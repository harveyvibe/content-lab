'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Flame,
  Loader2,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatMultiplier,
  type KeywordResearchResult,
} from '@content-lab/core/client';
import { Badge, Button } from '@content-lab/ui';

const REGIONS = [
  { label: 'US / English', hl: 'en', gl: 'US' },
  { label: 'Vietnam / Vietnamese', hl: 'vi', gl: 'VN' },
  { label: 'UK / English', hl: 'en', gl: 'GB' },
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
        throw new Error(json.error || 'Keyword research failed');
      }
      setData(json as KeywordResearchResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Keyword research failed');
    } finally {
      setLoading(false);
    }
  }

  const verdictVariant =
    data?.competition?.verdict === 'high_opportunity'
      ? 'success'
      : data?.competition?.verdict === 'saturated'
        ? 'danger'
        : 'warning';

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cl-accent-ink">
          <Sparkles className="h-4 w-4 text-cl-accent" />
          YouTube Autocomplete + Competition Proxy
        </div>
        <h1 className="mt-1.5 text-xl font-bold text-cl-ink">
          Keyword Explorer &amp; Opportunity Scorer
        </h1>
        <p className="mt-1 text-xs text-cl-ink-secondary">
          Expands real YouTube autocomplete queries with question/alphabet modifiers and scores top-10 channel authority &amp; small-channel breakthroughs.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runResearch();
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted" />
            <input
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder='Enter a seed keyword (e.g., "claude code", "typescript", "học AI")...'
              className="w-full rounded-2xl border border-cl-border-strong bg-cl-canvas py-2.5 pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
            />
          </div>
          <select
            value={regionIdx}
            onChange={(e) => setRegionIdx(Number(e.target.value))}
            className="rounded-2xl border border-cl-border bg-cl-canvas px-3 py-2 text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
          >
            {REGIONS.map((r, idx) => (
              <option key={r.label} value={idx}>
                {r.label}
              </option>
            ))}
          </select>
          <Button
            type="submit"
            size="lg"
            disabled={loading || !seed.trim()}
            className="rounded-2xl px-5"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Explore Keywords
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-cl-ink-secondary">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={expand}
              onChange={(e) => setExpand(e.target.checked)}
              className="accent-cl-accent"
            />
            Expand question &amp; alphabet modifiers
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={scoreComp}
              onChange={(e) => setScoreComp(e.target.checked)}
              className="accent-cl-accent"
            />
            Score Top-10 Competition &amp; Small-Channel Breakthroughs
          </label>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-cl-danger/40 bg-cl-danger-soft p-4 text-sm text-cl-danger">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-3 rounded-2xl border border-cl-border bg-cl-surface p-8 text-sm text-cl-accent-ink">
          <Loader2 className="h-5 w-5 animate-spin" />
          Expanding YouTube Autocomplete suggestions and scoring top-10 search competition...
        </div>
      )}

      {!loading && data && (
        <div className="space-y-6">
          {data.competition && (
            <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-cl-ink">
                    Competition &amp; Opportunity for &ldquo;{data.seed}&rdquo;
                  </h2>
                  <p className="text-xs tabular-nums text-cl-ink-secondary">
                    Median Top-10 Views:{' '}
                    {formatCompactNumber(data.competition.medianTopViews)}
                  </p>
                </div>
                <Badge
                  variant={verdictVariant}
                  className="rounded-full px-3 py-1 text-xs uppercase tracking-wider"
                >
                  {data.competition.verdict.replace('_', ' ')}
                </Badge>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">
                    Opportunity Score
                  </div>
                  <div className="mt-1 text-2xl font-bold text-cl-accent-ink">
                    {data.competition.opportunityScore}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">
                    Demand Proxy
                  </div>
                  <div className="mt-1 text-2xl font-bold text-cl-success">
                    {data.competition.demandProxy}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">
                    Competition
                  </div>
                  <div className="mt-1 text-2xl font-bold text-cl-warning">
                    {data.competition.competitionScore}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                  <div className="text-xs text-cl-ink-secondary">
                    Breakthrough Winners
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
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Top Ranking Video</th>
                        <th className="py-2 pr-3">Channel</th>
                        <th className="py-2 pr-3">Subs</th>
                        <th className="py-2 pr-3">Views</th>
                        <th className="py-2 pr-3">Outlier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cl-border/60 tabular-nums">
                      {data.competition.topVideos.map((v, i) => (
                        <tr
                          key={v.video.id}
                          className="hover:bg-cl-surface-subtle/70"
                        >
                          <td className="py-2.5 pr-3 font-mono text-cl-ink-muted">
                            {i + 1}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Link
                              href={`/video/${v.video.id}`}
                              className="font-medium text-cl-ink hover:text-cl-accent-ink"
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
                          <td className="py-2.5 pr-3 text-cl-ink">
                            {formatCompactNumber(v.video.viewCount)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-cl-accent-ink">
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

          {/* Suggestions Grid */}
          <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-semibold text-cl-ink">
                <TrendingUp className="h-4 w-4 text-cl-success" />
                YouTube Autocomplete Ideas ({data.suggestions.length})
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.suggestions.map((s) => (
                <div
                  key={s.keyword}
                  className="flex items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-cl-ink">
                      {s.keyword}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-cl-ink-muted">
                      {s.category.replace('_', ' ')}
                      {s.modifier ? ` · ${s.modifier}` : ''}
                    </div>
                  </div>
                  <Link
                    href={`/?q=${encodeURIComponent(s.keyword)}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cl-accent-soft px-2.5 py-1.5 text-[11px] font-semibold text-cl-accent-ink hover:bg-cl-accent hover:text-white"
                    title="Find Outliers for this Keyword"
                  >
                    <Flame className="h-3 w-3" />
                    Outliers
                    <ArrowRight className="h-3 w-3" />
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
