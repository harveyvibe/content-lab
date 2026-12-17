'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BarChart3,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatMultiplier,
  type ChannelBreakdownResult,
} from '@content-lab/core/client';
import { ChannelChart } from '@/components/ChannelChart';
import { VideoOutlierCard } from '@/components/VideoOutlierCard';
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
} from '@/components/PaywallModal';

const SAMPLE_CHANNELS = ['@Fireship', '@t3dotgg', '@AliAbdaal', '@veritasium'];

function ChannelBreakdownInner() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [input, setInput] = useState(initialQ);
  const [includeShorts, setIncludeShorts] = useState(false);
  const [minFilter, setMinFilter] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ChannelBreakdownResult | null>(null);

  async function fetchChannel(
    targetInput?: string,
    refresh = false,
    shortsFlag = includeShorts,
  ) {
    const q = (targetInput ?? input).trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        input: q,
        limit: '30',
        includeShorts: String(shortsFlag),
        refresh: String(refresh),
      });
      const res = await fetch(`/api/outliers/channel?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to analyze channel');
      }
      dispatchQuotaRefresh();
      setData(json as ChannelBreakdownResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze channel');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialQ) {
      setInput(initialQ);
      fetchChannel(initialQ, false, includeShorts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  async function toggleWatchlist() {
    if (!data || watchlistBusy) return;
    setWatchlistBusy(true);
    try {
      if (data.inWatchlist) {
        const res = await fetch(
          `/api/watchlist?channelId=${encodeURIComponent(data.channel.id)}`,
          { method: 'DELETE' },
        );
        if (res.ok) {
          setData({ ...data, inWatchlist: false });
        } else {
          const json = await res.json().catch(() => null);
          notifyPaywallFromResponse(res.status, json);
          if (json?.error) setError(json.error);
        }
      } else {
        const res = await fetch('/api/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channel: data.channel.id,
          }),
        });
        if (res.ok) {
          setData({ ...data, inWatchlist: true });
        } else {
          const json = await res.json().catch(() => null);
          notifyPaywallFromResponse(res.status, json);
          if (json?.error) setError(json.error);
        }
      }
    } finally {
      setWatchlistBusy(false);
    }
  }

  const visibleVideos = (data?.videos || []).filter(
    (v) => v.outlier.outlierScore >= minFilter,
  );

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
          <BarChart3 className="h-4 w-4" />
          Channel Breakdown & Trimmed Median Baseline
        </div>
        <h1 className="mt-1.5 text-xl font-bold text-zinc-100">
          Audit Any Creator&apos;s Outliers & Title Formula
        </h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchChannel(undefined, false, includeShorts);
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Enter @handle, YouTube channel URL, or UC... ID..."
              className="w-full rounded-2xl border border-[#2a2a33] bg-zinc-950 py-2.5 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={includeShorts}
              onChange={(e) => {
                const next = e.target.checked;
                setIncludeShorts(next);
                if (input.trim()) fetchChannel(undefined, false, next);
              }}
              className="rounded border-zinc-700 bg-zinc-900 accent-indigo-600"
            />
            Include Shorts
          </label>
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Analyze Channel
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-zinc-500">Examples:</span>
          {SAMPLE_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setInput(ch);
                fetchChannel(ch, false, includeShorts);
              }}
              className="rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-300 hover:border-indigo-500/40 hover:text-indigo-200"
            >
              {ch}
            </button>
          ))}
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
          Fetching uploads, enriching RSS timestamps, and calculating trimmed median baselines...
        </div>
      )}

      {!loading && data && (
        <>
          {/* Channel Summary Header */}
          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                {data.channel.avatarUrl ? (
                  <img
                    src={data.channel.avatarUrl}
                    alt={data.channel.title}
                    className="h-16 w-16 rounded-2xl border border-zinc-800 object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600/20 text-xl font-bold text-indigo-300">
                    {data.channel.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-zinc-50">
                      {data.channel.title}
                    </h2>
                    {data.channel.handle && (
                      <span className="text-xs font-medium text-zinc-400">
                        {data.channel.handle}
                      </span>
                    )}
                    <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                      Source: {data.sourceUsed}
                      {data.rssEnrichedCount > 0 ? ' + RSS' : ''}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 max-w-2xl text-xs text-zinc-400">
                    {data.channel.description || 'YouTube Creator Channel'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/demonetization?q=${encodeURIComponent(data.channel.handle || data.channel.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Demonetization Risk
                </Link>
                <button
                  type="button"
                  onClick={toggleWatchlist}
                  disabled={watchlistBusy}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    data.inWatchlist
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-indigo-500/50'
                  }`}
                >
                  {data.inWatchlist ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Tracking in Watchlist
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" /> Track Competitor
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fetchChannel(data.channel.id, true, includeShorts)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
            </div>

            {/* Key Metrics */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3.5">
                <div className="text-[11px] text-zinc-400">Subscribers</div>
                <div className="mt-1 text-lg font-bold text-zinc-100">
                  {formatCompactNumber(data.channel.subscriberCount)}
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3.5">
                <div className="text-[11px] text-zinc-400">
                  Trimmed Median (Long)
                </div>
                <div className="mt-1 text-lg font-bold text-indigo-300">
                  {formatCompactNumber(data.baselineLong.medianViews)} views
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3.5">
                <div className="text-[11px] text-zinc-400">Baseline Velocity</div>
                <div className="mt-1 text-lg font-bold text-emerald-300">
                  {formatCompactNumber(data.baselineLong.medianVph)} VPH
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3.5">
                <div className="text-[11px] text-zinc-400">
                  Outlier Hit Rate (2x+)
                </div>
                <div className="mt-1 text-lg font-bold text-amber-300">
                  {data.outlierHitRate}% ({data.videos.length} vids)
                </div>
              </div>
            </div>
          </section>

          {/* Chart */}
          <ChannelChart
            videos={data.videos}
            medianBaseline={data.baselineLong.medianViews}
          />

          {/* Title Pattern Insights */}
          {data.titleInsights.length > 0 && (
            <section className="rounded-2xl border border-[#232329] bg-[#111115] p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Sparkles className="h-4 w-4 text-indigo-400" />
                Title Pattern Lift on This Channel
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {data.titleInsights.slice(0, 4).map((ins) => (
                  <div
                    key={ins.key}
                    className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-xs"
                  >
                    <div className="font-semibold text-zinc-200">{ins.label}</div>
                    <div className="mt-1 flex items-center justify-between text-zinc-400">
                      <span>{ins.count} videos</span>
                      <span className="font-bold text-indigo-300">
                        {formatMultiplier(ins.avgOutlierScore)} avg
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Filter & Grid */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-zinc-100">
                Analyzed Videos ({visibleVideos.length})
              </h3>
              <div className="flex items-center gap-2">
                {[
                  { label: 'All', value: 0 },
                  { label: '1.5x+', value: 1.5 },
                  { label: '3x+', value: 3 },
                  { label: '5x+', value: 5 },
                ].map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setMinFilter(f.value)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      minFilter === f.value
                        ? 'bg-indigo-600/25 text-indigo-200 ring-1 ring-indigo-500/40'
                        : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleVideos
                .slice()
                .sort((a, b) => b.outlier.outlierScore - a.outlier.outlierScore)
                .map((item) => (
                  <VideoOutlierCard key={item.video.id} item={item} />
                ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default function ChannelPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Channel Breakdown...
        </div>
      }
    >
      <ChannelBreakdownInner />
    </Suspense>
  );
}
