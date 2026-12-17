'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatMultiplier,
  type ChannelBreakdownResult,
} from '@content-lab/core/client';
import { ChannelChart, VideoOutlierCard, toast } from '@content-lab/ui';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
} from '@/lib/saas-bus';

const SAMPLE_CHANNELS = ['@Fireship', '@AliAbdaal', '@veritasium', '@MKBHD'];

function ChannelExplorerInner() {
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
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to analyze channel.');
      }
      dispatchQuotaRefresh();
      setData(json as ChannelBreakdownResult);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to analyze channel.',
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
          toast.success(`Removed ${data.channel.title} from Watchlist.`);
        } else {
          const json = await res.json().catch(() => null);
          notifyUpgradeFromResponse(res.status, json);
          if (json?.error) setError(json.error);
        }
      } else {
        const res = await fetch('/api/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: data.channel.id }),
        });
        if (res.ok) {
          setData({ ...data, inWatchlist: true });
          toast.success(`Now tracking ${data.channel.title} in Watchlist.`);
        } else {
          const json = await res.json().catch(() => null);
          notifyUpgradeFromResponse(res.status, json);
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
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-7"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <h1 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
          Channel Explorer
        </h1>
        <p className="mt-1.5 text-sm text-cl-ink-secondary">
          See any creator&apos;s trimmed median baseline, breakout hit rate, and winning title patterns in seconds.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchChannel(undefined, false, includeShorts);
          }}
          className="mt-5 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <label htmlFor="channel-input" className="sr-only">
              Channel handle, URL, or ID
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted"
              aria-hidden="true"
            />
            <input
              id="channel-input"
              name="channel"
              type="text"
              autoComplete="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste @handle, channel URL, or UC… ID…"
              className="h-11 w-full rounded-xl border border-cl-border-strong bg-cl-surface pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            />
          </div>

          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle px-3.5 text-xs font-medium text-cl-ink">
            <input
              type="checkbox"
              checked={includeShorts}
              onChange={(e) => {
                const next = e.target.checked;
                setIncludeShorts(next);
                if (input.trim()) fetchChannel(undefined, false, next);
              }}
              className="rounded border-cl-border-strong accent-cl-accent"
            />
            Include Shorts
          </label>

          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cl-accent px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {loading ? 'Analyzing…' : 'Analyze Channel'}
          </button>
        </form>

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-cl-ink-muted">Examples:</span>
          {SAMPLE_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setInput(ch);
                fetchChannel(ch, false, includeShorts);
              }}
              className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 text-xs font-medium text-cl-ink-secondary transition-colors hover:border-cl-accent/40 hover:bg-cl-accent-soft hover:text-cl-accent-ink"
            >
              {ch}
            </button>
          ))}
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
          Loading recent uploads and computing channel median baselines…
        </div>
      )}

      {!loading && data && (
        <>
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                {data.channel.avatarUrl ? (
                  <img
                    src={data.channel.avatarUrl}
                    alt={data.channel.title}
                    width={64}
                    height={64}
                    className="h-16 w-16 rounded-2xl border border-cl-border object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-cl-accent-soft text-xl font-bold text-cl-accent-ink">
                    {data.channel.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-cl-ink">
                      {data.channel.title}
                    </h2>
                    {data.channel.handle && (
                      <span className="text-xs font-medium text-cl-ink-muted">
                        {data.channel.handle}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 max-w-2xl text-xs text-cl-ink-secondary">
                    {data.channel.description || 'YouTube Creator Channel'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/ypp-shield?q=${encodeURIComponent(data.channel.handle || data.channel.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cl-success/30 bg-cl-success-soft px-3.5 py-2 text-xs font-semibold text-cl-success transition-colors hover:opacity-90"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Run YPP Safety Check
                </Link>
                <button
                  type="button"
                  onClick={toggleWatchlist}
                  disabled={watchlistBusy}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    data.inWatchlist
                      ? 'border-cl-accent/30 bg-cl-accent-soft text-cl-accent-ink'
                      : 'border-cl-border bg-cl-surface text-cl-ink hover:bg-cl-surface-subtle'
                  }`}
                >
                  {data.inWatchlist ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      In Watchlist
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add to Watchlist
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fetchChannel(data.channel.id, true, includeShorts)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border bg-cl-surface px-3 py-2 text-xs font-semibold text-cl-ink-secondary transition-colors hover:bg-cl-surface-subtle hover:text-cl-ink"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>
            </div>

            {/* Baseline KPIs */}
            <div className="mt-6 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Subscribers</div>
                <div className="mt-1 text-xl font-bold text-cl-ink">
                  {formatCompactNumber(data.channel.subscriberCount)}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Median Views</div>
                <div className="mt-1 text-xl font-bold text-cl-accent">
                  {formatCompactNumber(data.baselineLong.medianViews)}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Baseline Velocity</div>
                <div className="mt-1 text-xl font-bold text-cl-success">
                  {formatCompactNumber(data.baselineLong.medianVph)} VPH
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Breakout Rate (2x+)</div>
                <div className="mt-1 text-xl font-bold text-cl-warm">
                  {data.outlierHitRate}%
                </div>
              </div>
            </div>
          </section>

          <ChannelChart
            videos={data.videos}
            medianBaseline={data.baselineLong.medianViews}
          />

          {data.titleInsights.length > 0 && (
            <section
              className="rounded-2xl border border-cl-border bg-cl-surface p-5"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-cl-ink">
                <Sparkles className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                Title Patterns That Lift Views on This Channel
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {data.titleInsights.slice(0, 4).map((ins) => (
                  <div
                    key={ins.key}
                    className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3.5 text-xs"
                  >
                    <div className="font-semibold text-cl-ink">{ins.label}</div>
                    <div className="mt-1.5 flex items-center justify-between tabular-nums text-cl-ink-secondary">
                      <span>{ins.count} videos</span>
                      <span className="font-bold text-cl-accent">
                        {formatMultiplier(ins.avgOutlierScore)} avg
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-cl-ink">
                Analyzed Videos ({visibleVideos.length})
              </h3>
              <div className="flex items-center gap-1.5">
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
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                      minFilter === f.value
                        ? 'bg-cl-accent-soft text-cl-accent-ink ring-1 ring-cl-accent/30'
                        : 'bg-cl-surface text-cl-ink-secondary hover:text-cl-ink'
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
                    onToggleSave={(_id, nextSaved) =>
                      toast.success(
                        nextSaved
                          ? 'Saved to your Swipe File.'
                          : 'Removed from Saved.',
                      )
                    }
                    onApiError={notifyUpgradeFromResponse}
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
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading Channel Explorer…
        </div>
      }
    >
      <ChannelExplorerInner />
    </Suspense>
  );
}
