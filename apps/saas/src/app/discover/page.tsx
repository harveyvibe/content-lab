'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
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
import { VideoOutlierCard, toast } from '@content-lab/ui';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
} from '@/lib/saas-bus';

const PRESET_NICHES = [
  'AI coding agents',
  'YouTube growth',
  'personal finance',
  'home desk setup',
  'solo creator business',
  'fitness routines',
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
  { label: 'UK / EN', hl: 'en', gl: 'GB' },
  { label: 'VN / VI', hl: 'vi', gl: 'VN' },
  { label: 'JP / JA', hl: 'ja', gl: 'JP' },
];

function DiscoverInner() {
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
  const [watchlistOutliers, setWatchlistOutliers] = useState<EnrichedVideo[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/watchlist?includeOutliers=true')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && Array.isArray(d?.outliers)) {
          setWatchlistOutliers(d.outliers);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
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

    if (
      searchMode === 'channel' ||
      activeQ.startsWith('@') ||
      activeQ.includes('youtube.com/')
    ) {
      router.push(`/channel?q=${encodeURIComponent(activeQ)}`);
      return;
    }

    const r = REGION_OPTIONS[overrideRegionIdx ?? regionIdx] || REGION_OPTIONS[0]!;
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
        notifyUpgradeFromResponse(res.status, data);
        throw new Error(data.error || 'Outlier search failed.');
      }
      dispatchQuotaRefresh();
      setResult(data as NicheOutlierSearchResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Outlier search failed.');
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

  function handleSaveToast(_videoId: string, nextSaved: boolean) {
    toast.success(
      nextSaved ? 'Saved to your Swipe File.' : 'Removed from Saved.',
    );
  }

  return (
    <div className="space-y-6">
      {/* Search Header */}
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-7"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
            Discover Breakout Outliers
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-cl-ink-secondary">
            Search any YouTube niche to surface videos outperforming their own channel baseline by 2x to 50x, ranked by outlier multiplier and hourly velocity.
          </p>

          {/* Mode Toggle */}
          <div className="mt-5 inline-flex rounded-xl border border-cl-border bg-cl-surface-subtle p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSearchMode('niche')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                searchMode === 'niche'
                  ? 'bg-cl-surface text-cl-ink shadow-xs'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <Flame className="h-3.5 w-3.5 text-cl-warm" aria-hidden="true" />
              Search Niche
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('channel')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                searchMode === 'channel'
                  ? 'bg-cl-surface text-cl-ink shadow-xs'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <Tv className="h-3.5 w-3.5 text-cl-accent" aria-hidden="true" />
              Explore Channel
            </button>
          </div>

          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
            className="mt-3 flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <label htmlFor="discover-query" className="sr-only">
                {searchMode === 'niche'
                  ? 'Search niche or topic'
                  : 'Enter channel handle or URL'}
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted"
                aria-hidden="true"
              />
              <input
                id="discover-query"
                name="q"
                type="text"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  searchMode === 'niche'
                    ? 'Search a topic or niche (e.g., “home gym”, “AI video editing”)…'
                    : 'Paste a channel @handle or YouTube URL (e.g., @AliAbdaal)…'
                }
                className="h-11 w-full rounded-xl border border-cl-border-strong bg-cl-surface pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cl-accent px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Searching…
                </>
              ) : searchMode === 'niche' ? (
                'Find Outliers'
              ) : (
                'Inspect Channel'
              )}
            </button>
          </form>

          {searchMode === 'niche' && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span className="text-xs text-cl-ink-muted">Popular niches:</span>
              {PRESET_NICHES.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setQuery(topic);
                    runSearch(topic);
                  }}
                  className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 text-xs font-medium text-cl-ink-secondary transition-colors hover:border-cl-accent/40 hover:bg-cl-accent-soft hover:text-cl-accent-ink"
                >
                  {topic}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Filters */}
      {searchMode === 'niche' && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-semibold text-cl-ink-secondary">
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
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                  minScore === sf.value
                    ? 'bg-cl-accent-soft text-cl-accent-ink ring-1 ring-cl-accent/30'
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
              className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1.5 font-medium text-cl-ink focus:border-cl-accent focus:outline-none"
            >
              <option value="all">All Formats</option>
              <option value="long">Long-Form Only</option>
              <option value="short">Shorts Only</option>
            </select>

            <select
              aria-label="Upload window"
              value={uploadDate}
              onChange={(e) => {
                const next = e.target.value as UploadDateFilter;
                setUploadDate(next);
                if (query.trim()) runSearch(undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1.5 font-medium text-cl-ink focus:border-cl-accent focus:outline-none"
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
              className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1.5 font-medium text-cl-ink focus:border-cl-accent focus:outline-none"
            >
              <option value="outlier">Sort: Outlier Score</option>
              <option value="vph">Sort: Views / Hour</option>
              <option value="views">Sort: Total Views</option>
              <option value="recent">Sort: Newest</option>
            </select>

            <select
              aria-label="Region and language"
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
              className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1.5 font-medium text-cl-ink focus:border-cl-accent focus:outline-none"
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
          className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft px-4 py-3 text-sm text-cl-danger"
        >
          {error}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-cl-accent">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Comparing videos against each channel&apos;s baseline…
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

      {/* Results */}
      {!loading && result && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-cl-ink">
                Outliers for “{result.query}”
              </h2>
              <p className="text-xs tabular-nums text-cl-ink-secondary">
                {result.videos.length} matching videos from{' '}
                {result.telemetry.rawCandidates} candidates across{' '}
                {result.telemetry.channelsHydrated} channels in{' '}
                {(result.telemetry.durationMs / 1000).toFixed(1)}s.
              </p>
            </div>
            {result.videos.length === 0 && minScore > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMinScore(0);
                  runSearch(undefined, 0);
                }}
                className="rounded-xl border border-cl-accent/30 bg-cl-accent-soft px-3.5 py-1.5 text-xs font-semibold text-cl-accent-ink hover:opacity-90"
              >
                Show All Videos (0x+)
              </button>
            )}
          </div>

          {result.videos.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.videos.map((item) => (
                <VideoOutlierCard
                  key={item.video.id}
                  item={item}
                  onToggleSave={handleSaveToast}
                  onApiError={notifyUpgradeFromResponse}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-cl-border bg-cl-surface p-10 text-center text-sm text-cl-ink-secondary">
              No videos cleared {minScore}x in this filter window. Lower the minimum multiplier to{' '}
              <strong className="text-cl-ink">All</strong> or widen the upload window.
            </div>
          )}
        </section>
      )}

      {/* Watchlist Breakouts */}
      {watchlistOutliers.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-cl-accent" aria-hidden="true" />
              <h2 className="text-base font-bold text-cl-ink">
                Breakouts From Your Watchlist
              </h2>
            </div>
            <Link
              href="/saved"
              className="text-xs font-semibold text-cl-accent hover:underline"
            >
              Manage Watchlist
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {watchlistOutliers.slice(0, 6).map((item) => (
              <VideoOutlierCard
                key={item.video.id}
                item={item}
                onToggleSave={handleSaveToast}
                onApiError={notifyUpgradeFromResponse}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading Discover Outliers…
        </div>
      }
    >
      <DiscoverInner />
    </Suspense>
  );
}
