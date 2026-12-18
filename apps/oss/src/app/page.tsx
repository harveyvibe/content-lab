'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Flame,
  Loader2,
  Search,
  SlidersHorizontal,
  Tv,
  Users,
} from 'lucide-react';
import type {
  EnrichedVideo,
  NicheOutlierSearchResult,
  SearchSortBy,
  UploadDateFilter,
} from '@content-lab/core/client';
import {
  AnimatedNumber,
  Button,
  VideoOutlierCard,
  toast,
} from '@content-lab/ui';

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
    <div className="space-y-6">
      {/* Workbench Command Header */}
      <section className="rounded-2xl border border-cl-border bg-cl-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-bold tracking-tight text-cl-ink">
              Outlier Finder
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-cl-ink-secondary">
              Score every video against its channel&apos;s leave-one-out trimmed median baseline to surface 2x–50x breakouts, hourly velocity (VPH), and 1-of-10 rankings locally in SQLite.
            </p>
          </div>
          <div className="hidden items-center gap-2 font-mono text-[11px] text-cl-ink-muted sm:flex">
            <span className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1">
              Zero-Key Hybrid
            </span>
            <span className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1">
              BYOK &amp; Ollama
            </span>
          </div>
        </div>

        {/* Search Mode Switcher */}
        <div className="mt-5 inline-flex rounded-xl border border-cl-border bg-cl-canvas p-1">
          <button
            type="button"
            onClick={() => setSearchMode('niche')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-[transform,background-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.98] ${
              searchMode === 'niche'
                ? 'bg-cl-accent text-white'
                : 'text-cl-ink-secondary hover:text-cl-ink'
            }`}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            Search Niche Outliers
          </button>
          <button
            type="button"
            onClick={() => setSearchMode('channel')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-[transform,background-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.98] ${
              searchMode === 'channel'
                ? 'bg-cl-accent text-white'
                : 'text-cl-ink-secondary hover:text-cl-ink'
            }`}
          >
            <Tv className="h-3.5 w-3.5" aria-hidden="true" />
            Analyze Channel (@handle / URL)
          </button>
        </div>

        {/* Search Form */}
        <form
          onSubmit={handleSubmit}
          className="mt-3 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <label htmlFor="oss-outlier-query" className="sr-only">
              {searchMode === 'niche'
                ? 'Search a YouTube niche or topic'
                : 'Enter a YouTube channel handle or URL'}
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted"
              aria-hidden="true"
            />
            <input
              id="oss-outlier-query"
              name="q"
              type="text"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                searchMode === 'niche'
                  ? 'Search any topic or niche (e.g., “AI coding agents”, “home gym”)…'
                  : 'Enter @handle, channel URL, or UC… ID (e.g., @Fireship)…'
              }
              className="h-11 w-full rounded-xl border border-cl-border-strong bg-cl-canvas pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted transition-colors focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            />
          </div>
          <Button
            type="submit"
            size="lg"
            disabled={loading || !query.trim()}
            className="px-6"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Hydrating…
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
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-cl-ink-muted">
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
                className="rounded-lg border border-cl-border bg-cl-surface-subtle px-2.5 py-1 text-xs text-cl-ink-secondary transition-[transform,border-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:border-cl-border-strong hover:text-cl-ink"
              >
                {topic}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Filter Bar */}
      {searchMode === 'niche' && (
        <section
          aria-label="Search filters"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-surface px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-medium text-cl-ink-secondary">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Min Multiplier
            </span>
            {SCORE_FILTERS.map((sf) => (
              <button
                key={sf.value}
                type="button"
                onClick={() => {
                  setMinScore(sf.value);
                  if (query.trim()) runSearch(undefined, sf.value);
                }}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition-[transform,background-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] ${
                  minScore === sf.value
                    ? 'bg-cl-accent text-white'
                    : 'bg-cl-surface-subtle text-cl-ink-secondary hover:text-cl-ink'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Video format"
              value={format}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'long' | 'short';
                setFormat(next);
                if (query.trim()) runSearch(undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            >
              <option value="all">All Formats</option>
              <option value="long">Long-form Only</option>
              <option value="short">Shorts Only</option>
            </select>

            <select
              aria-label="Upload timeframe"
              value={uploadDate}
              onChange={(e) => {
                const next = e.target.value as UploadDateFilter;
                setUploadDate(next);
                if (query.trim())
                  runSearch(undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            >
              <option value="any">Any Time</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="year">This Year</option>
            </select>

            <select
              aria-label="Sort results by"
              value={sortBy}
              onChange={(e) => {
                const next = e.target.value as SearchSortBy;
                setSortBy(next);
                if (query.trim())
                  runSearch(undefined, undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            >
              <option value="outlier">Sort: Outlier Score</option>
              <option value="vph">Sort: Views / Hour</option>
              <option value="views">Sort: Total Views</option>
              <option value="recent">Sort: Newest</option>
            </select>

            <select
              aria-label="YouTube region"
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
              className="rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1.5 text-cl-ink focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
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
        <div
          role="alert"
          className="rounded-2xl border border-cl-danger/40 bg-cl-danger-soft p-4 text-sm text-cl-danger"
        >
          {error}
        </div>
      )}

      {/* Structured Search Loading Skeleton */}
      {loading && (
        <div className="space-y-4" aria-live="polite">
          <div className="flex items-center gap-2 font-mono text-xs text-cl-ink-secondary">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cl-accent" aria-hidden="true" />
            Hydrating channel baselines and computing trimmed medians…
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-cl-border bg-cl-surface"
              >
                <div className="aspect-video w-full animate-pulse bg-cl-surface-subtle" />
                <div className="space-y-3 p-4">
                  <div className="h-4 w-5/6 animate-pulse rounded bg-cl-surface-subtle" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-cl-surface-subtle" />
                  <div className="h-14 w-full animate-pulse rounded-xl bg-cl-surface-subtle" />
                  <div className="h-9 w-full animate-pulse rounded-xl bg-cl-surface-subtle" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search Results */}
      {!loading && result && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-cl-ink">
                Outliers for “{result.query}”
              </h2>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-cl-ink-secondary">
                <AnimatedNumber value={result.videos.length} /> matched from{' '}
                {result.telemetry.rawCandidates} candidates ·{' '}
                {result.telemetry.channelsHydrated} channels (
                {result.telemetry.cachedChannels} cached) ·{' '}
                {(result.telemetry.durationMs / 1000).toFixed(1)}s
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
              No videos exceeded {minScore}x in this filter window. Lower Min Multiplier to{' '}
              <span className="font-semibold text-cl-ink">All (0x+)</span> or broaden the timeframe.
            </div>
          )}
        </section>
      )}

      {/* Watchlist Breakouts */}
      {watchlistOutliers.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-cl-accent" aria-hidden="true" />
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
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading Outlier Finder…
        </div>
      }
    >
      <OutlierFinderInner />
    </Suspense>
  );
}
