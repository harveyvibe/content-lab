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
import {
  Badge,
  Button,
  ChannelChart,
  VideoOutlierCard,
  toast,
} from '@content-lab/ui';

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
        throw new Error(json.error || 'Failed to analyze channel');
      }
      setData(json as ChannelBreakdownResult);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to analyze channel',
      );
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
          toast.success('Removed channel from Watchlist');
        } else {
          const json = await res.json().catch(() => null);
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
          toast.success(`Tracking ${data.channel.title} in Watchlist`);
        } else {
          const json = await res.json().catch(() => null);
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
      <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cl-accent-ink">
          <BarChart3 className="h-4 w-4 text-cl-accent" />
          Channel Breakdown &amp; Trimmed Median Baseline
        </div>
        <h1 className="mt-1.5 text-xl font-bold text-cl-ink">
          Audit Any Creator&apos;s Outliers &amp; Title Formula
        </h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchChannel(undefined, false, includeShorts);
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted" />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Enter @handle, YouTube channel URL, or UC... ID..."
              className="w-full rounded-2xl border border-cl-border-strong bg-cl-canvas py-2.5 pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-cl-border bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink-secondary">
            <input
              type="checkbox"
              checked={includeShorts}
              onChange={(e) => {
                const next = e.target.checked;
                setIncludeShorts(next);
                if (input.trim()) fetchChannel(undefined, false, next);
              }}
              className="rounded border-cl-border-strong bg-cl-surface accent-cl-accent"
            />
            Include Shorts
          </label>
          <Button
            type="submit"
            size="lg"
            disabled={loading || !input.trim()}
            className="rounded-2xl px-5"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Analyze Channel
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-cl-ink-muted">Examples:</span>
          {SAMPLE_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setInput(ch);
                fetchChannel(ch, false, includeShorts);
              }}
              className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 font-mono text-xs text-cl-ink-secondary hover:border-cl-accent/50 hover:text-cl-accent-ink"
            >
              {ch}
            </button>
          ))}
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
          Fetching uploads, enriching RSS timestamps, and calculating trimmed median baselines...
        </div>
      )}

      {!loading && data && (
        <>
          {/* Channel Summary Header */}
          <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                {data.channel.avatarUrl ? (
                  <img
                    src={data.channel.avatarUrl}
                    alt={data.channel.title}
                    className="h-16 w-16 rounded-2xl border border-cl-border object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-cl-accent-soft text-xl font-bold text-cl-accent-ink">
                    {data.channel.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-cl-ink">
                      {data.channel.title}
                    </h2>
                    {data.channel.handle && (
                      <span className="font-mono text-xs font-medium text-cl-ink-secondary">
                        {data.channel.handle}
                      </span>
                    )}
                    <Badge className="font-mono text-[10px] uppercase">
                      Source: {data.sourceUsed}
                      {data.rssEnrichedCount > 0 ? ' + RSS' : ''}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 max-w-2xl text-xs text-cl-ink-secondary">
                    {data.channel.description || 'YouTube Creator Channel'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/demonetization?q=${encodeURIComponent(data.channel.handle || data.channel.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cl-danger/35 bg-cl-danger-soft px-3.5 py-2 text-xs font-semibold text-cl-danger transition hover:opacity-90"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  YPP Risk Audit
                </Link>
                <button
                  type="button"
                  onClick={toggleWatchlist}
                  disabled={watchlistBusy}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    data.inWatchlist
                      ? 'border-cl-success/40 bg-cl-success-soft text-cl-success'
                      : 'border-cl-border bg-cl-surface-subtle text-cl-ink hover:border-cl-accent/50'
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
                <Button
                  variant="secondary"
                  onClick={() =>
                    fetchChannel(data.channel.id, true, includeShorts)
                  }
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </Button>
              </div>
            </div>

            {/* Key Metrics */}
            <div className="mt-6 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                <div className="text-[11px] text-cl-ink-secondary">
                  Subscribers
                </div>
                <div className="mt-1 text-lg font-bold text-cl-ink">
                  {formatCompactNumber(data.channel.subscriberCount)}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                <div className="text-[11px] text-cl-ink-secondary">
                  Trimmed Median (Long)
                </div>
                <div className="mt-1 text-lg font-bold text-cl-accent-ink">
                  {formatCompactNumber(data.baselineLong.medianViews)} views
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                <div className="text-[11px] text-cl-ink-secondary">
                  Baseline Velocity
                </div>
                <div className="mt-1 text-lg font-bold text-cl-success">
                  {formatCompactNumber(data.baselineLong.medianVph)} VPH
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                <div className="text-[11px] text-cl-ink-secondary">
                  Outlier Hit Rate (2x+)
                </div>
                <div className="mt-1 text-lg font-bold text-cl-warning">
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
            <section className="rounded-2xl border border-cl-border bg-cl-surface p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-cl-ink">
                <Sparkles className="h-4 w-4 text-cl-accent" />
                Title Pattern Lift on This Channel
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {data.titleInsights.slice(0, 4).map((ins) => (
                  <div
                    key={ins.key}
                    className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3 text-xs"
                  >
                    <div className="font-semibold text-cl-ink">{ins.label}</div>
                    <div className="mt-1 flex items-center justify-between tabular-nums text-cl-ink-secondary">
                      <span>{ins.count} videos</span>
                      <span className="font-mono font-bold text-cl-accent-ink">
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
              <h3 className="text-base font-semibold text-cl-ink">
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
                    className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold ${
                      minFilter === f.value
                        ? 'bg-cl-accent-soft text-cl-accent-ink ring-1 ring-cl-accent/40'
                        : 'bg-cl-surface-subtle text-cl-ink-secondary hover:text-cl-ink'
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
                  <VideoOutlierCard
                    key={item.video.id}
                    item={item}
                    onToggleSave={(_id, nextSaved) => {
                      toast.success(
                        nextSaved
                          ? 'Saved video to Swipe File'
                          : 'Removed video from Swipe File',
                      );
                    }}
                  />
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
        <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Channel Breakdown...
        </div>
      }
    >
      <ChannelBreakdownInner />
    </Suspense>
  );
}
