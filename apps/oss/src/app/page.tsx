'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Flame,
  Loader2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import type {
  EnrichedVideo,
  NicheOutlierSearchResult,
  SearchSortBy,
  UploadDateFilter,
} from '@content-lab/core/client';
import { Badge, Button, VideoOutlierCard, toast } from '@content-lab/ui';

const PRESET_TOPICS = [
  'AI coding agents',
  'YouTube growth',
  'indie hacking',
  'Next.js tutorial',
  'productivity system',
  'lập trình AI',
];

const SCORE_FILTERS = [
  { label: 'All', value: 0 },
  { label: '1.5x+', value: 1.5 },
  { label: '3x+', value: 3 },
  { label: '5x+', value: 5 },
  { label: '10x+', value: 10 },
];

const REGION_OPTIONS = [
  { label: 'US / EN', hl: 'en', gl: 'US' },
  { label: 'VN / VI', hl: 'vi', gl: 'VN' },
  { label: 'UK / EN', hl: 'en', gl: 'GB' },
  { label: 'JP / JA', hl: 'ja', gl: 'JP' },
];

function OutlierFinderInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [searchMode, setSearchMode] = useState<'niche' | 'channel'>('niche');
  const [query, setQuery] = useState(initialQ);
  const [format, setFormat] = useState<'all' | 'long' | 'short'>('all');
  const [minScore, setMinScore] = useState<number>(1.5);
  const [uploadDate, setUploadDate] = useState<UploadDateFilter>('any');
  const [sortBy, setSortBy] = useState<SearchSortBy>('outlier');
  const [regionIdx, setRegionIdx] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NicheOutlierSearchResult | null>(null);
  const [watchlistOutliers, setWatchlistOutliers] = useState<EnrichedVideo[]>(
    [],
  );

  useEffect(() => {
    fetch('/api/watchlist?includeOutliers=true')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.outliers)) {
          setWatchlistOutliers(d.outliers);
        }
      })
      .catch(() => {});
  }, []);

  async function runSearch(
    overrideQuery?: string,
    overrideMinScore?: number,
    overrideFormat?: 'all' | 'long' | 'short',
    overrideUploadDate?: UploadDateFilter,
    overrideSort?: SearchSortBy,
    overrideRegionIdx?: number,
  ) {
    const activeQ = (overrideQuery ?? query).trim();
    if (!activeQ) return;

    if (searchMode === 'channel') {
      router.push(`/channel?q=${encodeURIComponent(activeQ)}`);
      return;
    }

    const r =
      REGION_OPTIONS[overrideRegionIdx ?? regionIdx] || REGION_OPTIONS[0]!;
    const params = new URLSearchParams({
      q: activeQ,
      format: overrideFormat ?? format,
      minScore: String(overrideMinScore ?? minScore),
      uploadDate: overrideUploadDate ?? uploadDate,
      sort: overrideSort ?? sortBy,
      hl: r.hl,
      gl: r.gl,
      limit: '20',
    });

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/outliers/search?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Outlier search failed');
      }
      setResult(data as NicheOutlierSearchResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Outlier search failed');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialQ) {
      setQuery(initialQ);
      runSearch(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch();
  }

  return (
    <div className="space-y-8">
      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-cl-border bg-gradient-to-br from-cl-surface-subtle via-cl-surface to-cl-canvas p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-cl-accent/15 blur-3xl" />
        <div className="relative max-w-3xl">
          <Badge variant="accent" className="rounded-full px-3 py-1">
            <Sparkles className="h-3.5 w-3.5" />
            100% Free &amp; Open-Source · Zero-Key Hybrid Engine + Local BYOK &amp; Ollama
          </Badge>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
            Spot Breakout YouTube Outliers Before Your Niche Catches On
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-cl-ink-secondary">
            Score every video against its own channel&apos;s leave-one-out trimmed median baseline—surfacing true 2x–50x outliers, view velocity (VPH), and 1-of-10 rankings locally in SQLite.
          </p>

          {/* Search Mode Switcher */}
          <div className="mt-5 inline-flex rounded-xl border border-cl-border bg-cl-canvas/90 p-1">
            <button
              type="button"
              onClick={() => setSearchMode('niche')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                searchMode === 'niche'
                  ? 'bg-cl-accent text-white'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Search Niche Outliers
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('channel')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                searchMode === 'channel'
                  ? 'bg-cl-accent text-white'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              Analyze Channel (@handle / URL)
            </button>
          </div>

          {/* Search Form */}
          <form
            onSubmit={handleSubmit}
            className="mt-3 flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  searchMode === 'niche'
                    ? 'Search any topic or niche (e.g., "AI coding agents", "home gym")...'
                    : 'Enter @handle, channel URL, or UC... ID (e.g., @Fireship)...'
                }
                className="w-full rounded-2xl border border-cl-border-strong bg-cl-canvas py-3 pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
              />
            </div>
            <Button
              type="submit"
              size="lg"
              disabled={loading || !query.trim()}
              className="rounded-2xl px-6"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Hydrating...
                </>
              ) : searchMode === 'niche' ? (
                'Find Outliers'
              ) : (
                'Inspect Channel'
              )}
            </Button>
          </form>

          {/* Preset Niche Chips */}
          {searchMode === 'niche' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-cl-ink-muted">
                Try a niche:
              </span>
              {PRESET_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setQuery(topic);
                    runSearch(topic);
                  }}
                  className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 text-xs text-cl-ink-secondary transition hover:border-cl-accent/50 hover:text-cl-accent-ink"
                >
                  {topic}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Filter Bar */}
      {searchMode === 'niche' && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-surface p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-1 text-xs font-medium text-cl-ink-secondary">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Min Multiplier:
            </span>
            {SCORE_FILTERS.map((sf) => (
              <button
                key={sf.value}
                type="button"
                onClick={() => {
                  setMinScore(sf.value);
                  if (query.trim()) runSearch(undefined, sf.value);
                }}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition ${
                  minScore === sf.value
                    ? 'bg-cl-accent-soft text-cl-accent-ink ring-1 ring-cl-accent/50'
                    : 'bg-cl-surface-subtle text-cl-ink-secondary hover:text-cl-ink'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={format}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'long' | 'short';
                setFormat(next);
                if (query.trim()) runSearch(undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none"
            >
              <option value="all">All Formats</option>
              <option value="long">Long-form Only</option>
              <option value="short">Shorts Only</option>
            </select>

            <select
              value={uploadDate}
              onChange={(e) => {
                const next = e.target.value as UploadDateFilter;
                setUploadDate(next);
                if (query.trim())
                  runSearch(undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none"
            >
              <option value="any">Any Time</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="year">This Year</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => {
                const next = e.target.value as SearchSortBy;
                setSortBy(next);
                if (query.trim())
                  runSearch(undefined, undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none"
            >
              <option value="outlier">Sort: Outlier Score</option>
              <option value="vph">Sort: Views / Hour</option>
              <option value="views">Sort: Total Views</option>
              <option value="recent">Sort: Newest</option>
            </select>

            <select
              value={regionIdx}
              onChange={(e) => {
                const next = Number(e.target.value);
                setRegionIdx(next);
                if (query.trim())
                  runSearch(
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    next,
                  );
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none"
            >
              {REGION_OPTIONS.map((r, i) => (
                <option key={r.label} value={i}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-2xl border border-cl-danger/40 bg-cl-danger-soft p-4 text-sm text-cl-danger">
          {error}
        </div>
      )}

      {/* Search Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-cl-accent-ink">
            <Loader2 className="h-4 w-4 animate-spin" />
            Discovering candidate videos and hydrating channel trimmed-median baselines...
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-2xl border border-cl-border bg-cl-surface"
              />
            ))}
          </div>
        </div>
      )}

      {/* Search Results */}
      {!loading && result && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-cl-ink">
                Outlier Results for &ldquo;{result.query}&rdquo;
              </h2>
              <p className="font-mono text-xs tabular-nums text-cl-ink-secondary">
                Found {result.videos.length} matching outliers from{' '}
                {result.telemetry.rawCandidates} candidates across{' '}
                {result.telemetry.channelsHydrated} hydrated channels (
                {result.telemetry.cachedChannels} cached) in{' '}
                {(result.telemetry.durationMs / 1000).toFixed(1)}s.
              </p>
            </div>
            {result.videos.length === 0 && minScore > 0 && (
              <Button
                variant="soft"
                onClick={() => {
                  setMinScore(0);
                  runSearch(undefined, 0);
                }}
              >
                Show All Videos (0x+)
              </Button>
            )}
          </div>

          {result.videos.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.videos.map((item) => (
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
          ) : (
            <div className="rounded-2xl border border-cl-border bg-cl-surface p-8 text-center text-sm text-cl-ink-secondary">
              No videos exceeded {minScore}x in this filter window. Try lowering Min Multiplier to{' '}
              <span className="font-semibold text-cl-ink">All (0x+)</span> or broadening the timeframe.
            </div>
          )}
        </section>
      )}

      {/* Watchlist Breakouts */}
      {watchlistOutliers.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-cl-accent" />
              <h2 className="text-base font-semibold text-cl-ink">
                Latest Outliers From Your Watchlist
              </h2>
            </div>
            <Link
              href="/library"
              className="text-xs font-medium text-cl-accent-ink hover:underline"
            >
              Manage Watchlist →
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {watchlistOutliers.slice(0, 6).map((item) => (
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
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Outlier Finder...
        </div>
      }
    >
      <OutlierFinderInner />
    </Suspense>
  );
}
