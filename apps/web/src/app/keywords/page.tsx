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
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
} from '@/components/PaywallModal';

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
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Keyword research failed');
      }
      dispatchQuotaRefresh();
      setData(json as KeywordResearchResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Keyword research failed');
    } finally {
      setLoading(false);
    }
  }

  const verdictStyle =
    data?.competition?.verdict === 'high_opportunity'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : data?.competition?.verdict === 'saturated'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/40';

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
          <Sparkles className="h-4 w-4" />
          YouTube Autocomplete + Competition Proxy
        </div>
        <h1 className="mt-1.5 text-xl font-bold text-zinc-100">
          Keyword Explorer & Opportunity Scorer
        </h1>
        <p className="mt-1 text-xs text-zinc-400">
          Expands real YouTube autocomplete queries with question/alphabet modifiers and scores top-10 channel authority & small-channel breakthroughs.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runResearch();
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder='Enter a seed keyword (e.g., "claude code", "typescript", "học AI")...'
              className="w-full rounded-2xl border border-[#2a2a33] bg-zinc-950 py-2.5 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <select
            value={regionIdx}
            onChange={(e) => setRegionIdx(Number(e.target.value))}
            className="rounded-2xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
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
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Explore Keywords
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-zinc-400">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={expand}
              onChange={(e) => setExpand(e.target.checked)}
              className="accent-indigo-600"
            />
            Expand question & alphabet modifiers
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={scoreComp}
              onChange={(e) => setScoreComp(e.target.checked)}
              className="accent-indigo-600"
            />
            Score Top-10 Competition & Small-Channel Breakthroughs
          </label>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-3 rounded-2xl border border-[#232329] bg-[#111115] p-8 text-sm text-indigo-300">
          <Loader2 className="h-5 w-5 animate-spin" />
          Expanding YouTube Autocomplete suggestions and scoring top-10 search competition...
        </div>
      )}

      {!loading && data && (
        <div className="space-y-6">
          {data.competition && (
            <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-100">
                    Competition & Opportunity for &ldquo;{data.seed}&rdquo;
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Median Top-10 Views:{' '}
                    {formatCompactNumber(data.competition.medianTopViews)}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${verdictStyle}`}
                >
                  {data.competition.verdict.replace('_', ' ')}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="text-xs text-zinc-400">Opportunity Score</div>
                  <div className="mt-1 text-2xl font-bold text-indigo-300">
                    {data.competition.opportunityScore}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="text-xs text-zinc-400">Demand Proxy</div>
                  <div className="mt-1 text-2xl font-bold text-emerald-300">
                    {data.competition.demandProxy}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="text-xs text-zinc-400">Competition</div>
                  <div className="mt-1 text-2xl font-bold text-amber-300">
                    {data.competition.competitionScore}/100
                  </div>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                  <div className="text-xs text-zinc-400">
                    Breakthrough Winners
                  </div>
                  <div className="mt-1 text-2xl font-bold text-zinc-100">
                    {data.competition.smallChannelBreakthroughs} / 10
                  </div>
                </div>
              </div>

              {data.competition.topVideos.length > 0 && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Top Ranking Video</th>
                        <th className="py-2 pr-3">Channel</th>
                        <th className="py-2 pr-3">Subs</th>
                        <th className="py-2 pr-3">Views</th>
                        <th className="py-2 pr-3">Outlier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {data.competition.topVideos.map((v, i) => (
                        <tr key={v.video.id} className="hover:bg-zinc-900/40">
                          <td className="py-2.5 pr-3 text-zinc-500">{i + 1}</td>
                          <td className="py-2.5 pr-3">
                            <Link
                              href={`/video/${v.video.id}`}
                              className="font-medium text-zinc-200 hover:text-indigo-300"
                            >
                              {v.video.title}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3 text-zinc-400">
                            {v.channel?.title || v.video.channelTitle || '—'}
                          </td>
                          <td className="py-2.5 pr-3 text-zinc-400">
                            {formatCompactNumber(v.channel?.subscriberCount)}
                          </td>
                          <td className="py-2.5 pr-3 text-zinc-200">
                            {formatCompactNumber(v.video.viewCount)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-indigo-300">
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
          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-semibold text-zinc-100">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                YouTube Autocomplete Ideas ({data.suggestions.length})
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.suggestions.map((s) => (
                <div
                  key={s.keyword}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-100">
                      {s.keyword}
                    </div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-wider text-zinc-500">
                      {s.category.replace('_', ' ')}
                      {s.modifier ? ` · ${s.modifier}` : ''}
                    </div>
                  </div>
                  <Link
                    href={`/?q=${encodeURIComponent(s.keyword)}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-600/30"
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
