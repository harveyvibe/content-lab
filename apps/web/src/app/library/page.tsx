'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Bookmark,
  Flame,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatMultiplier,
  formatRelativeAge,
  type EnrichedVideo,
  type SavedOutlierRecord,
  type VideoSnapshot,
  type WatchlistChannelRecord,
} from '@content-lab/core/client';
import { VideoOutlierCard } from '@/components/VideoOutlierCard';
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
} from '@/components/PaywallModal';

type PackagingChange = VideoSnapshot & {
  channelId: string;
  channelTitle: string | null;
};

export default function LibraryPage() {
  const [tab, setTab] = useState<'swipe' | 'watchlist'>('swipe');
  const [savedItems, setSavedItems] = useState<SavedOutlierRecord[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistChannelRecord[]>([]);
  const [changes, setChanges] = useState<PackagingChange[]>([]);
  const [freshOutliers, setFreshOutliers] = useState<EnrichedVideo[]>([]);
  const [loading, setLoading] = useState(true);

  // Swipe filter & note drafts
  const [swipeFilter, setSwipeFilter] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Watchlist add & refresh
  const [newChannel, setNewChannel] = useState('');
  const [newNicheTag, setNewNicheTag] = useState('');
  const [addingChannel, setAddingChannel] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [swipeHttp, wlHttp] = await Promise.all([
        fetch('/api/swipe-file'),
        fetch('/api/watchlist?includeOutliers=true'),
      ]);
      const [swipeRes, wlRes] = await Promise.all([
        swipeHttp.json().catch(() => ({})),
        wlHttp.json().catch(() => ({})),
      ]);
      if (!swipeHttp.ok || !wlHttp.ok) {
        const msg = swipeRes?.error || wlRes?.error;
        if (msg) setError(msg);
      }
      const items = (swipeRes.items || []) as SavedOutlierRecord[];
      setSavedItems(items);
      const nMap: Record<string, string> = {};
      const tMap: Record<string, string> = {};
      for (const item of items) {
        nMap[item.videoId] = item.notes || '';
        tMap[item.videoId] = (item.tags || []).join(', ');
      }
      setNoteDrafts(nMap);
      setTagDrafts(tMap);

      setWatchlist(wlRes.channels || []);
      setChanges(wlRes.changes || []);
      setFreshOutliers(wlRes.outliers || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveNote(videoId: string) {
    setSavingId(videoId);
    setError(null);
    try {
      const tags = (tagDrafts[videoId] || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await fetch('/api/swipe-file', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId,
          notes: noteDrafts[videoId] || '',
          tags,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setSavedItems((prev) =>
          prev.map((item) =>
            item.videoId === videoId ? { ...item, ...json.saved } : item,
          ),
        );
      } else {
        notifyPaywallFromResponse(res.status, json);
        setError(json.error || 'Failed to save swipe note');
      }
    } finally {
      setSavingId(null);
    }
  }

  async function deleteSaved(videoId: string) {
    setError(null);
    const res = await fetch(
      `/api/swipe-file?videoId=${encodeURIComponent(videoId)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      setSavedItems((prev) => prev.filter((item) => item.videoId !== videoId));
    } else {
      const json = await res.json().catch(() => ({}));
      notifyPaywallFromResponse(res.status, json);
      setError(json.error || 'Failed to remove item from Swipe File');
    }
  }

  async function handleAddChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!newChannel.trim() || addingChannel) return;
    setAddingChannel(true);
    setError(null);
    try {
      const res = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: newChannel.trim(),
          nicheTag: newNicheTag.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to add channel');
      }
      setNewChannel('');
      setNewNicheTag('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add channel');
    } finally {
      setAddingChannel(false);
    }
  }

  async function handleRemoveChannel(channelId: string) {
    setError(null);
    const res = await fetch(
      `/api/watchlist?channelId=${encodeURIComponent(channelId)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      setWatchlist((prev) => prev.filter((c) => c.channelId !== channelId));
    } else {
      const json = await res.json().catch(() => ({}));
      notifyPaywallFromResponse(res.status, json);
      setError(json.error || 'Failed to remove channel from Watchlist');
    }
  }

  async function handleRefreshWatchlist() {
    setRefreshingAll(true);
    setError(null);
    try {
      const res = await fetch('/api/watchlist/refresh', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Refresh failed');
      }
      dispatchQuotaRefresh();
      setWatchlist(json.channels || []);
      setChanges(json.changes || []);
      setFreshOutliers(json.outliers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setRefreshingAll(false);
    }
  }

  const filteredSaved = savedItems.filter((item) => {
    const q = swipeFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      item.video?.title.toLowerCase().includes(q) ||
      item.notes.toLowerCase().includes(q) ||
      item.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div>
          <h1 className="text-xl font-bold text-zinc-100">
            Swipe File & Competitor Watchlist
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Save breakout video inspiration with notes/tags and monitor rival channels for fresh outliers and Title/Thumbnail swaps.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#232329] bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => setTab('swipe')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === 'swipe'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Swipe File ({savedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('watchlist')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === 'watchlist'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Watchlist ({watchlist.length})
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 p-8 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading library...
        </div>
      ) : tab === 'swipe' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <input
              type="text"
              value={swipeFilter}
              onChange={(e) => setSwipeFilter(e.target.value)}
              placeholder="Filter saved outliers by title, notes, or tag..."
              className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {filteredSaved.length === 0 ? (
            <div className="rounded-3xl border border-[#232329] bg-[#111115] p-10 text-center text-sm text-zinc-400">
              No saved outliers yet. Click the Bookmark icon on any video in{' '}
              <Link href="/" className="text-indigo-400 underline">
                Outlier Finder
              </Link>{' '}
              to build your Swipe File.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredSaved.map((item) => (
                <div
                  key={item.videoId}
                  className="flex flex-col justify-between rounded-2xl border border-[#232329] bg-[#111115] p-4"
                >
                  <div className="flex gap-3.5">
                    <Link
                      href={`/video/${item.videoId}`}
                      className="relative h-24 w-40 shrink-0 overflow-hidden rounded-xl bg-zinc-900"
                    >
                      <img
                        src={
                          item.video?.thumbnailUrl ||
                          `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`
                        }
                        alt={item.video?.title || item.videoId}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-1.5 top-1.5 rounded bg-indigo-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {formatMultiplier(item.outlierScore)}
                      </span>
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/video/${item.videoId}`}
                        className="line-clamp-2 text-sm font-semibold text-zinc-100 hover:text-indigo-300"
                      >
                        {item.video?.title || item.videoId}
                      </Link>
                      <div className="mt-1 text-xs text-zinc-400">
                        {item.channel?.title || item.channelId} ·{' '}
                        {formatCompactNumber(item.video?.viewCount)} views
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <textarea
                      rows={2}
                      value={noteDrafts[item.videoId] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [item.videoId]: e.target.value,
                        }))
                      }
                      placeholder="Why did this work? Angle or packaging notes..."
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={tagDrafts[item.videoId] ?? ''}
                        onChange={(e) =>
                          setTagDrafts((prev) => ({
                            ...prev,
                            [item.videoId]: e.target.value,
                          }))
                        }
                        placeholder="Tags (comma-separated: hook, ai, case-study)"
                        className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => saveNote(item.videoId)}
                        disabled={savingId === item.videoId}
                        className="inline-flex items-center gap-1 rounded-xl bg-indigo-600/20 px-3 py-1.5 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/30 hover:bg-indigo-600/30"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingId === item.videoId ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSaved(item.videoId)}
                        className="rounded-xl border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300"
                        title="Remove from Swipe File"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Add Competitor + Refresh All */}
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#232329] bg-[#111115] p-5">
            <form
              onSubmit={handleAddChannel}
              className="flex flex-1 flex-wrap items-center gap-2.5"
            >
              <input
                type="text"
                value={newChannel}
                onChange={(e) => setNewChannel(e.target.value)}
                placeholder="Track channel (@handle, URL, or UC...)"
                className="min-w-[220px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={newNicheTag}
                onChange={(e) => setNewNicheTag(e.target.value)}
                placeholder="Niche tag (optional)"
                className="w-40 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingChannel || !newChannel.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {addingChannel ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Add Channel
              </button>
            </form>

            <button
              type="button"
              onClick={handleRefreshWatchlist}
              disabled={refreshingAll || watchlist.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingAll ? 'animate-spin' : ''}`}
              />
              {refreshingAll ? 'Refreshing All...' : 'Refresh All Watchlist'}
            </button>
          </div>

          {/* Tracked Channels */}
          {watchlist.length === 0 ? (
            <div className="rounded-3xl border border-[#232329] bg-[#111115] p-8 text-center text-sm text-zinc-400">
              No competitor channels tracked yet. Add a `@handle` above to start monitoring outliers & title/thumbnail swaps.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {watchlist.map((ch) => (
                <div
                  key={ch.channelId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#232329] bg-[#111115] p-4"
                >
                  <Link
                    href={`/channel?q=${encodeURIComponent(ch.handle || ch.channelId)}`}
                    className="flex min-w-0 items-center gap-3"
                  >
                    {ch.avatarUrl ? (
                      <img
                        src={ch.avatarUrl}
                        alt={ch.title}
                        className="h-10 w-10 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 font-bold text-indigo-300">
                        {ch.title.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-zinc-100 hover:text-indigo-300">
                        {ch.title}
                      </div>
                      <div className="truncate text-[11px] text-zinc-400">
                        {ch.handle || ch.channelId}
                        {ch.nicheTag ? ` · ${ch.nicheTag}` : ''}
                      </div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemoveChannel(ch.channelId)}
                    className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300"
                    title="Stop tracking"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Detected Packaging Changes */}
          {changes.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <History className="h-4 w-4 text-amber-400" />
                Detected Title / Thumbnail Swaps ({changes.length})
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {changes.slice(0, 8).map((c) => (
                  <Link
                    key={c.id}
                    href={`/video/${c.videoId}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#111115] p-3 text-xs hover:border-indigo-500/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-zinc-100">
                        {c.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {c.channelTitle || c.channelId} ·{' '}
                        {formatRelativeAge(c.capturedAt)}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {c.titleChanged && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          Title
                        </span>
                      )}
                      {c.thumbnailChanged && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          Thumb
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Watchlist Fresh Outliers */}
          {freshOutliers.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Flame className="h-4 w-4 text-rose-400" />
                Watchlist Outliers (1.5x+)
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {freshOutliers.map((item) => (
                  <VideoOutlierCard key={item.video.id} item={item} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
