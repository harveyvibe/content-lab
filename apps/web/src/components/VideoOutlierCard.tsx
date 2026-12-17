'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Flame,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatDuration,
  formatMultiplier,
  formatRelativeAge,
  getOutlierTierMeta,
  type EnrichedVideo,
} from '@content-lab/core/client';
import { notifyPaywallFromResponse } from '@/components/PaywallModal';

interface VideoOutlierCardProps {
  item: EnrichedVideo;
  onToggleSave?: (videoId: string, nextSaved: boolean) => void;
}

export function VideoOutlierCard({
  item,
  onToggleSave,
}: VideoOutlierCardProps) {
  const { video, channel, outlier, seoAudit } = item;
  const tierMeta = getOutlierTierMeta(outlier.tier);
  const [saved, setSaved] = useState(Boolean(item.isSaved));
  const [saving, setSaving] = useState(false);

  const channelQuery = encodeURIComponent(
    channel?.handle || video.channelHandle || video.channelId,
  );
  const channelName = channel?.title || video.channelTitle || 'Channel';
  const ratioBarWidth = Math.min(100, Math.max(8, (outlier.outlierScore / 10) * 100));

  async function handleToggleSave() {
    if (saving) return;
    setSaving(true);
    try {
      if (saved) {
        const res = await fetch(
          `/api/swipe-file?videoId=${encodeURIComponent(video.id)}`,
          { method: 'DELETE' },
        );
        if (res.ok) {
          setSaved(false);
          onToggleSave?.(video.id, false);
        } else {
          const json = await res.json().catch(() => null);
          notifyPaywallFromResponse(res.status, json);
        }
      } else {
        const res = await fetch('/api/swipe-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId: video.id,
            channelId: video.channelId,
            outlierScore: outlier.outlierScore,
          }),
        });
        if (res.ok) {
          setSaved(true);
          onToggleSave?.(video.id, true);
        } else {
          const json = await res.json().catch(() => null);
          notifyPaywallFromResponse(res.status, json);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#232329] bg-[#111115] transition hover:border-indigo-500/50 hover:shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
      {/* Thumbnail */}
      <Link
        href={`/video/${video.id}`}
        className="relative block aspect-video w-full overflow-hidden bg-zinc-900"
      >
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />

        {/* Outlier Multiplier Badge */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold backdrop-blur-md ${tierMeta.badgeClass}`}
          >
            <Flame className="h-3.5 w-3.5" />
            {formatMultiplier(outlier.outlierScore)}
          </span>
          {outlier.rankInLast10 !== null && outlier.rankInLast10 <= 3 && (
            <span className="rounded-lg border border-indigo-400/40 bg-indigo-950/80 px-2 py-1 text-[11px] font-semibold text-indigo-200 backdrop-blur-md">
              {outlier.rankInLast10} of 10
            </span>
          )}
        </div>

        {/* Duration / Short badge */}
        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
          {video.isShort && (
            <span className="rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Short
            </span>
          )}
          {video.durationSeconds > 0 && (
            <span className="rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100">
              {formatDuration(video.durationSeconds)}
            </span>
          )}
        </div>
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <Link
            href={`/video/${video.id}`}
            className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-100 transition hover:text-indigo-300"
          >
            {video.title}
          </Link>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-zinc-400">
            <Link
              href={`/channel?q=${channelQuery}`}
              className="flex min-w-0 items-center gap-2 hover:text-zinc-100"
            >
              {channel?.avatarUrl || video.channelAvatarUrl ? (
                <img
                  src={channel?.avatarUrl || video.channelAvatarUrl || ''}
                  alt={channelName}
                  className="h-5 w-5 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[10px] font-bold text-indigo-300">
                  {channelName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <span className="truncate font-medium">{channelName}</span>
            </Link>
            {channel?.subscriberCount ? (
              <span className="shrink-0 text-[11px] text-zinc-500">
                {formatCompactNumber(channel.subscriberCount)} subs
              </span>
            ) : null}
          </div>
        </div>

        {/* Metrics & Comparison Bar */}
        <div className="mt-4 space-y-2.5">
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-100">
                {formatCompactNumber(video.viewCount)} views
              </span>
              <span className="text-[11px] text-zinc-400">
                vs {formatCompactNumber(outlier.baselineMedianViews)} median
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${ratioBarWidth}%`,
                  backgroundColor: tierMeta.accentHex,
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-emerald-400" />
                {formatCompactNumber(outlier.viewsPerHour)} VPH
              </span>
              <span>{formatRelativeAge(video.publishedAt, video.publishedText)}</span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                SEO {seoAudit.grade}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/video/${video.id}`}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/30 transition hover:bg-indigo-600/30"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Deep Dive & AI
            </Link>
            <button
              type="button"
              onClick={handleToggleSave}
              disabled={saving}
              title={saved ? 'Remove from Swipe File' : 'Save to Swipe File'}
              className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                saved
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              {saved ? (
                <BookmarkCheck className="h-3.5 w-3.5" />
              ) : (
                <Bookmark className="h-3.5 w-3.5" />
              )}
            </button>
            <a
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noreferrer"
              title="Open on YouTube"
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}
