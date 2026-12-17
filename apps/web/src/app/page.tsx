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
  GatewayWorkspaceRecord,
  NicheOutlierSearchResult,
  SearchSortBy,
  UploadDateFilter,
} from '@content-lab/core/client';
import { VideoOutlierCard } from '@/components/VideoOutlierCard';
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
  useCloudMode,
} from '@/components/PaywallModal';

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

interface AuthMeSnapshot {
  cloudMode: boolean;
  authenticated: boolean;
  user: { id: string; email: string; name: string } | null;
  workspace:
    | (GatewayWorkspaceRecord & {
        freeAuditsRemaining: number;
        freeTrialsRemaining: number;
      })
    | null;
}

function OutlierFinderInner() {
  const ctxCloudMode = useCloudMode();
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
  const [authMe, setAuthMe] = useState<AuthMeSnapshot | null>(null);

  useEffect(() => {
    fetch('/api/watchlist?includeOutliers=true')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.outliers)) {
          setWatchlistOutliers(d.outliers);
        }
      })
      .catch(() => {});

    const loadMe = () => {
      fetch('/api/auth/me', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: AuthMeSnapshot | null) => {
          if (d) setAuthMe(d);
        })
        .catch(() => {});
    };

    loadMe();
    window.addEventListener('clab:quota-updated', loadMe);
    return () => {
      window.removeEventListener('clab:quota-updated', loadMe);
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

    if (searchMode === 'channel') {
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
        notifyPaywallFromResponse(res.status, data);
        throw new Error(data.error || 'Outlier search failed');
      }
      dispatchQuotaRefresh();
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
      <section className="relative overflow-hidden rounded-3xl border border-[#232329] bg-gradient-to-br from-[#13131b] via-[#101015] to-[#0b0b0f] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-600/15 blur-3xl" />
        <div className="relative max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              {authMe?.cloudMode ?? ctxCloudMode
                ? 'Cloud Intelligence · 1 Free Audit + 3 Trials'
                : '100% Free & Open-Source · Zero-Key Hybrid Engine + BYOK AI'}
            </div>
            {(authMe?.cloudMode ?? ctxCloudMode) && (
              authMe?.authenticated && authMe.workspace ? (
                <Link
                  href="/console"
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950/80 px-3 py-1 text-[11px] font-medium text-zinc-300 hover:border-indigo-500/40 hover:text-indigo-200"
                >
                  {authMe.workspace.plan === 'pro'
                    ? 'Creator Pro Active'
                    : `Remaining: ${authMe.workspace.freeAuditsRemaining}/${authMe.workspace.freeAuditsLimit} Audit · ${authMe.workspace.freeTrialsRemaining}/${authMe.workspace.freeTrialsLimit} Trials`}
                </Link>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  Sign in to claim free quota →
                </Link>
              )
            )}
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Spot Breakout YouTube Outliers Before Your Niche Catches On
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Unlike raw view counts, Content Lab scores every video against its own channel&apos;s trimmed median baseline—surfacing true 2x–50x outliers, view velocity (VPH), and 1-of-10 rankings.
          </p>

          {/* Search Mode Switcher */}
          <div className="mt-5 inline-flex rounded-xl border border-[#232329] bg-zinc-950/80 p-1">
            <button
              type="button"
              onClick={() => setSearchMode('niche')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                searchMode === 'niche'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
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
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              Analyze Channel (@handle / URL)
            </button>
          </div>

          {/* Search Form */}
          <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  searchMode === 'niche'
                    ? 'Search any topic or niche (e.g., "AI coding agents", "home gym")...'
                    : 'Enter @handle, channel URL, or UC... ID (e.g., @Fireship)...'
                }
                className="w-full rounded-2xl border border-[#2a2a33] bg-zinc-950/90 py-3 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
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
            </button>
          </form>

          {/* Preset Niche Chips */}
          {searchMode === 'niche' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-zinc-500">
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
                  className="rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-300 transition hover:border-indigo-500/40 hover:text-indigo-200"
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
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#232329] bg-[#111115] p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-1 text-xs font-medium text-zinc-400">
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
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  minScore === sf.value
                    ? 'bg-indigo-600/25 text-indigo-200 ring-1 ring-indigo-500/50'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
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
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-200 focus:border-indigo-500 focus:outline-none"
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
                if (query.trim()) runSearch(undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-200 focus:border-indigo-500 focus:outline-none"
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
                if (query.trim()) runSearch(undefined, undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-200 focus:border-indigo-500 focus:outline-none"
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
                if (query.trim()) runSearch(undefined, undefined, undefined, undefined, undefined, next);
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-200 focus:border-indigo-500 focus:outline-none"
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
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Search Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-indigo-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            Discovering candidate videos and hydrating channel trimmed-median baselines...
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-2xl border border-[#232329] bg-[#111115]"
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
              <h2 className="text-lg font-semibold text-zinc-100">
                Outlier Results for &ldquo;{result.query}&rdquo;
              </h2>
              <p className="text-xs text-zinc-400">
                Found {result.videos.length} matching outliers from{' '}
                {result.telemetry.rawCandidates} candidates across{' '}
                {result.telemetry.channelsHydrated} hydrated channels (
                {result.telemetry.cachedChannels} cached) in{' '}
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
                className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/20"
              >
                Show All Videos (0x+)
              </button>
            )}
          </div>

          {result.videos.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.videos.map((item) => (
                <VideoOutlierCard key={item.video.id} item={item} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#232329] bg-[#111115] p-8 text-center text-sm text-zinc-400">
              No videos exceeded {minScore}x in this filter window. Try lowering Min Multiplier to{' '}
              <span className="font-semibold text-zinc-200">All (0x+)</span> or broadening the timeframe.
            </div>
          )}
        </section>
      )}

      {/* Watchlist Breakouts */}
      {watchlistOutliers.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-400" />
              <h2 className="text-base font-semibold text-zinc-100">
                Latest Outliers From Your Watchlist
              </h2>
            </div>
            <Link
              href="/library"
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Manage Watchlist →
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {watchlistOutliers.slice(0, 6).map((item) => (
              <VideoOutlierCard key={item.video.id} item={item} />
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
        <div className="flex items-center gap-2 py-12 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Outlier Finder...
        </div>
      }
    >
      <OutlierFinderInner />
    </Suspense>
  );
}
