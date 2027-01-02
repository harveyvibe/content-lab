'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatDuration,
  formatRelativeAge,
  getOutlierTierMeta,
  type EnrichedVideo,
} from '@content-lab/core/client';
import { OutlierTierBadge } from './OutlierTierBadge';

export interface VideoOutlierCardProps {
  item: EnrichedVideo;
  onToggleSave?: (videoId: string, nextSaved: boolean) => void;
  onApiError?: (status: number, payload: unknown) => void;
  videoHrefPrefix?: string;
  channelHrefPrefix?: string;
}

export function VideoOutlierCard({
  item,
  onToggleSave,
  onApiError,
  videoHrefPrefix = '/video',
  channelHrefPrefix = '/channel',
}: VideoOutlierCardProps) {
  const { video, channel, outlier, seoAudit } = item;
  const tierMeta = getOutlierTierMeta(outlier.tier);
  const [saved, setSaved] = useState(Boolean(item.isSaved));
  const [saving, setSaving] = useState(false);

  const channelQuery = encodeURIComponent(
    channel?.handle || video.channelHandle || video.channelId,
  );
  const channelName = channel?.title || video.channelTitle || 'Channel';
  const ratioBarWidth = Math.min(
    100,
    Math.max(8, (outlier.outlierScore / 10) * 100),
  );
  const videoHref = `${videoHrefPrefix}/${video.id}`;
  const channelHref = `${channelHrefPrefix}?q=${channelQuery}`;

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
          onApiError?.(res.status, json);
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
          onApiError?.(res.status, json);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-cl-border bg-cl-surface transition-[border-color,transform] duration-200 ease-[var(--cl-ease-out)] hover:border-cl-border-strong">
      {/* Thumbnail */}
      <Link
        href={videoHref}
        className="relative block aspect-video w-full overflow-hidden bg-cl-surface-subtle"
      >
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          className="h-full w-full object-cover transition-transform duration-300 ease-[var(--cl-ease-out)] group-hover:scale-[1.03]"
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />

        {/* Outlier Multiplier Badge */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
          <OutlierTierBadge tier={outlier.tier} score={outlier.outlierScore} />
          {outlier.isEarlyBreakout && (
            <span className="rounded-lg bg-emerald-600/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white backdrop-blur-md">
              Early Breakout
            </span>
          )}
          {outlier.rankInLast10 !== null && outlier.rankInLast10 <= 3 && (
            <span className="rounded-lg border border-cl-accent/35 bg-cl-surface/90 px-2 py-1 text-[11px] font-semibold tabular-nums text-cl-accent-ink backdrop-blur-md">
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
            <span className="rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
              {formatDuration(video.durationSeconds)}
            </span>
          )}
        </div>
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <Link
            href={videoHref}
            className="line-clamp-2 text-sm font-semibold leading-snug text-cl-ink transition hover:text-cl-accent"
          >
            {video.title}
          </Link>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-cl-ink-secondary">
            <Link
              href={channelHref}
              className="flex min-w-0 items-center gap-2 hover:text-cl-ink"
            >
              {channel?.avatarUrl || video.channelAvatarUrl ? (
                <img
                  src={channel?.avatarUrl || video.channelAvatarUrl || ''}
                  alt={channelName}
                  className="h-5 w-5 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cl-accent-soft text-[10px] font-bold text-cl-accent-ink">
                  {channelName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <span className="truncate font-medium">{channelName}</span>
            </Link>
            {channel?.subscriberCount ? (
              <span className="shrink-0 text-[11px] tabular-nums text-cl-ink-muted">
                {formatCompactNumber(channel.subscriberCount)} subs
              </span>
            ) : null}
          </div>
        </div>

        {/* Metrics & Comparison Bar */}
        <div className="mt-4 space-y-2.5">
          <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-2.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-cl-ink">
                {formatCompactNumber(video.viewCount)} views
              </span>
              <span className="text-[11px] text-cl-ink-secondary">
                vs {formatCompactNumber(outlier.baselineMedianViews)} median
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-cl-border">
              <div
                className="h-full rounded-full transition-[width] duration-300 ease-[var(--cl-ease-out)]"
                style={{
                  width: `${ratioBarWidth}%`,
                  backgroundColor: tierMeta.accentHex,
                }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] tabular-nums text-cl-ink-secondary">
              <span className="inline-flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-cl-success" aria-hidden="true" />
                {formatCompactNumber(outlier.viewsPerHour)} VPH
              </span>
              <span className="inline-flex items-center gap-1">
                <span>
                  {formatRelativeAge(video.publishedAt, video.publishedText)}
                </span>
                {outlier.viewsToSubsRatio !== null &&
                  outlier.viewsToSubsRatio !== undefined &&
                  outlier.viewsToSubsRatio >= 1 && (
                    <span className="font-semibold text-cl-accent-ink">
                      · {outlier.viewsToSubsRatio.toFixed(1)}× subs
                    </span>
                  )}
              </span>
              <span className="rounded border border-cl-border bg-cl-surface px-1.5 py-0.5 text-[10px] font-semibold text-cl-ink-secondary">
                SEO {seoAudit.grade}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={videoHref}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-cl-accent-soft px-3 py-2 text-xs font-semibold text-cl-accent-ink ring-1 ring-cl-accent/25 transition-[transform,background-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.98] hover:bg-cl-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Deep Dive &amp; AI
            </Link>
            <button
              type="button"
              onClick={handleToggleSave}
              disabled={saving}
              title={saved ? 'Remove from Swipe File' : 'Save to Swipe File'}
              aria-label={saved ? 'Remove from Swipe File' : 'Save to Swipe File'}
              className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition-[transform,background-color,border-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
                saved
                  ? 'border-cl-warning/40 bg-cl-warning-soft text-cl-warning'
                  : 'border-cl-border bg-cl-surface text-cl-ink-secondary hover:border-cl-border-strong hover:text-cl-ink'
              }`}
            >
              {saved ? (
                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <a
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noreferrer"
              title="Open on YouTube"
              aria-label={`Open ${video.title} on YouTube`}
              className="rounded-xl border border-cl-border bg-cl-surface p-2 text-cl-ink-secondary transition-[transform,border-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-95 hover:border-cl-border-strong hover:text-cl-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}
