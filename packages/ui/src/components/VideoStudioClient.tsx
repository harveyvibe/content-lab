'use client';

import Link from 'next/link';
import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BadgeDollarSign,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  History,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactNumber,
  formatDuration,
  formatMultiplier,
  formatRelativeAge,
  formatTimestampMs,
  type AppSettings,
  type CommentMiningResult,
  type SponsorIntelResult,
  type VideoDetailResult,
  type VideoHeatmapResult,
} from '@content-lab/core/client';
import { AiAnalysisPanel } from './AiAnalysisPanel';
import { OutlierTierBadge } from './OutlierTierBadge';

export interface VideoStudioClientProps {
  videoId: string;
  initialSettings: AppSettings;
  aiMode?: 'byok' | 'managed';
  backHref?: string;
  backLabel?: string;
  channelHrefPrefix?: string;
  settingsHref?: string;
  settingsLabel?: string;
  aiStatusBadgeText?: string;
  renderAiActionBadge?: () => React.ReactNode;
  onApiError?: (status: number, payload: unknown) => void;
  onActionSuccess?: () => void;
}

export function VideoStudioClient({
  videoId,
  initialSettings,
  aiMode = 'byok',
  backHref = '/',
  backLabel = 'Back to Outlier Finder',
  channelHrefPrefix = '/channel',
  settingsHref = '/settings',
  settingsLabel = 'Open BYOK Settings',
  aiStatusBadgeText,
  renderAiActionBadge,
  onApiError,
  onActionSuccess,
}: VideoStudioClientProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<VideoDetailResult | null>(null);
  const [rightTab, setRightTab] = useState<
    'ai' | 'transcript' | 'heatmap' | 'comments' | 'sponsors'
  >('ai');
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const [heatmap, setHeatmap] = useState<VideoHeatmapResult | null>(null);
  const [commentsIntel, setCommentsIntel] = useState<CommentMiningResult | null>(
    null,
  );
  const [sponsorIntel, setSponsorIntel] = useState<SponsorIntelResult | null>(
    null,
  );
  const [intelLoading, setIntelLoading] = useState(false);
  const [intelError, setIntelError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/video/${encodeURIComponent(videoId)}?includeTranscript=true`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) {
          onApiError?.(r.status, json);
          throw new Error(json.error || 'Failed to load video');
        }
        return json as VideoDetailResult;
      })
      .then((data) => {
        if (!active) return;
        onActionSuccess?.();
        setDetail(data);
        setSaved(Boolean(data.savedRecord || data.enriched.isSaved));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load video');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [videoId]);

  const filteredSegments = useMemo(() => {
    if (!detail?.transcript.available) return [];
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return detail.transcript.segments;
    return detail.transcript.segments.filter((s) =>
      s.text.toLowerCase().includes(q),
    );
  }, [detail, transcriptQuery]);

  async function toggleSave() {
    if (!detail || saving) return;
    setSaving(true);
    try {
      if (saved) {
        const res = await fetch(
          `/api/swipe-file?videoId=${encodeURIComponent(detail.enriched.video.id)}`,
          { method: 'DELETE' },
        );
        if (res.ok) {
          setSaved(false);
        } else {
          const json = await res.json().catch(() => null);
          onApiError?.(res.status, json);
        }
      } else {
        const res = await fetch('/api/swipe-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId: detail.enriched.video.id,
            channelId: detail.enriched.video.channelId,
            outlierScore: detail.enriched.outlier.outlierScore,
          }),
        });
        if (res.ok) {
          setSaved(true);
        } else {
          const json = await res.json().catch(() => null);
          onApiError?.(res.status, json);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  function copyTranscript() {
    if (!detail?.transcript.fullText) return;
    navigator.clipboard.writeText(detail.transcript.fullText).then(() => {
      setCopiedTranscript(true);
      setTimeout(() => setCopiedTranscript(false), 1500);
    });
  }

  async function loadIntelTab(tab: 'heatmap' | 'comments' | 'sponsors') {
    setRightTab(tab);
    if (
      (tab === 'heatmap' && heatmap) ||
      (tab === 'comments' && commentsIntel) ||
      (tab === 'sponsors' && sponsorIntel)
    ) {
      return;
    }

    setIntelLoading(true);
    setIntelError(null);
    try {
      const res = await fetch(
        `/api/video/${encodeURIComponent(videoId)}/intel?type=${tab}`,
      );
      const json = await res.json();
      if (!res.ok) {
        onApiError?.(res.status, json);
        throw new Error(json.error || `Failed to load ${tab}`);
      }
      onActionSuccess?.();
      if (tab === 'heatmap') setHeatmap(json as VideoHeatmapResult);
      if (tab === 'comments') setCommentsIntel(json as CommentMiningResult);
      if (tab === 'sponsors') setSponsorIntel(json as SponsorIntelResult);
    } catch (err) {
      setIntelError(
        err instanceof Error ? err.message : `Failed to load ${tab}`,
      );
    } finally {
      setIntelLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 rounded-3xl border border-cl-border bg-cl-surface p-10 text-sm text-cl-accent">
        <Loader2 className="h-5 w-5 animate-spin" />
        Hydrating video metadata, channel trimmed-median baseline, A/B snapshot history, and transcript...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-cl-ink-secondary hover:text-cl-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </Link>
        <div className="rounded-2xl border border-cl-danger/35 bg-cl-danger-soft p-6 text-sm text-cl-danger">
          {error || 'Video could not be loaded.'}
        </div>
      </div>
    );
  }

  const { enriched, snapshots, transcript, aiAnalyses, adSuitability } = detail;
  const { video, channel, outlier, seoAudit } = enriched;
  const channelQuery = encodeURIComponent(
    channel?.handle || video.channelHandle || video.channelId,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-cl-ink-secondary hover:text-cl-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSave}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              saved
                ? 'border-cl-warning/40 bg-cl-warning-soft text-cl-warning'
                : 'border-cl-border bg-cl-surface text-cl-ink hover:border-cl-accent/50'
            }`}
          >
            {saved ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" /> Saved in Swipe File
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" /> Save to Swipe File
              </>
            )}
          </button>
          <a
            href={`https://www.youtube.com/watch?v=${video.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border bg-cl-surface px-3.5 py-2 text-xs font-medium text-cl-ink-secondary hover:border-cl-border-strong hover:text-cl-ink"
          >
            Watch on YouTube <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Packaging, Math, SEO, Snapshots */}
        <div className="space-y-5 lg:col-span-5">
          <div
            className="overflow-hidden rounded-3xl border border-cl-border bg-cl-surface"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="relative aspect-video bg-cl-surface-subtle">
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute left-3 top-3 flex items-center gap-2">
                <OutlierTierBadge
                  tier={outlier.tier}
                  score={outlier.outlierScore}
                />
                {outlier.rankInLast10 !== null && (
                  <span className="rounded-lg border border-cl-accent/35 bg-cl-surface/90 px-2 py-1 text-[11px] font-semibold tabular-nums text-cl-accent-ink backdrop-blur-md">
                    Rank {outlier.rankInLast10} of 10
                  </span>
                )}
              </div>
              <div className="absolute bottom-3 right-3 rounded-md bg-black/80 px-2 py-0.5 text-xs font-medium tabular-nums text-white">
                {formatDuration(video.durationSeconds)}
              </div>
            </div>

            <div className="p-5">
              <h1 className="text-lg font-bold leading-snug text-cl-ink">
                {video.title}
              </h1>

              <div className="mt-3 flex items-center justify-between text-xs text-cl-ink-secondary">
                <Link
                  href={`${channelHrefPrefix}?q=${channelQuery}`}
                  className="flex items-center gap-2 font-medium text-cl-accent hover:underline"
                >
                  {channel?.avatarUrl && (
                    <img
                      src={channel.avatarUrl}
                      alt={channel.title}
                      className="h-6 w-6 rounded-full object-cover"
                    />
                  )}
                  <span>{channel?.title || video.channelTitle || 'Channel'}</span>
                </Link>
                <span className="tabular-nums">
                  {formatCompactNumber(channel?.subscriberCount)} subs ·{' '}
                  {formatRelativeAge(video.publishedAt, video.publishedText)}
                </span>
              </div>

              {/* Outlier Math Grid */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                  <div className="text-cl-ink-secondary">Views / Median</div>
                  <div className="mt-1 font-bold text-cl-ink">
                    {formatCompactNumber(video.viewCount)} /{' '}
                    {formatCompactNumber(outlier.baselineMedianViews)}
                  </div>
                </div>
                <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                  <div className="text-cl-ink-secondary">Velocity (VPH)</div>
                  <div className="mt-1 font-bold text-cl-success">
                    {formatCompactNumber(outlier.viewsPerHour)}/hr (
                    {formatMultiplier(outlier.velocityRatio)})
                  </div>
                </div>
                <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                  <div className="text-cl-ink-secondary">Log Z-Score</div>
                  <div className="mt-1 font-bold text-cl-accent">
                    {outlier.logZScore}σ ({outlier.confidence} conf.)
                  </div>
                </div>
                <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                  <div className="text-cl-ink-secondary">Engagement</div>
                  <div className="mt-1 font-bold text-cl-ink">
                    {outlier.engagementRate !== null
                      ? `${outlier.engagementRate}%`
                      : '—'}
                    {outlier.viewsToSubsRatio !== null &&
                    outlier.viewsToSubsRatio !== undefined
                      ? ` · ${outlier.viewsToSubsRatio.toFixed(1)}× subs`
                      : ''}
                  </div>
                </div>
              </div>
              {outlier.ageNormalized && (
                <div className="mt-2 text-[11px] text-cl-ink-muted">
                  Early-age normalized score (raw: {formatMultiplier(outlier.rawOutlierScore ?? outlier.outlierScore)} vs mature median)
                </div>
              )}
            </div>
          </div>

          {/* Ad-Suitability ("Yellow Dollar") Forecast */}
          {adSuitability && (
            <div
              className="rounded-3xl border border-cl-border bg-cl-surface p-5 text-xs"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-cl-ink">
                  Ad-Suitability Forecast
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    adSuitability.monetizationForecast === 'green_full_ads'
                      ? 'border-cl-success/35 bg-cl-success-soft text-cl-success'
                      : adSuitability.monetizationForecast === 'yellow_limited_ads'
                        ? 'border-cl-warning/35 bg-cl-warning-soft text-cl-warning'
                        : 'border-cl-danger/35 bg-cl-danger-soft text-cl-danger'
                  }`}
                >
                  {adSuitability.monetizationForecast === 'green_full_ads'
                    ? 'Green · Full Ads'
                    : adSuitability.monetizationForecast === 'yellow_limited_ads'
                      ? 'Yellow · Limited Ads'
                      : 'Red · Policy Hold'}
                </span>
              </div>
              <p className="mt-2 text-cl-ink-secondary">{adSuitability.summary}</p>
              {adSuitability.flags.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {adSuitability.flags.map((flag, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl border border-cl-border bg-cl-surface-subtle p-2.5"
                    >
                      <div className="flex items-center justify-between font-semibold text-cl-ink">
                        <span>
                          {flag.category.replace(/_/g, ' ')} · {flag.location}
                          {flag.timestampLabel ? ` @ ${flag.timestampLabel}` : ''}
                        </span>
                        <span className="uppercase text-[10px] text-cl-warning">
                          {flag.severity}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-cl-ink-secondary">
                        Matched &ldquo;{flag.matchedPhrase}&rdquo;
                      </div>
                      <div className="mt-1 text-[11px] text-cl-ink">
                        <strong className="text-cl-accent">Fix: </strong>
                        {flag.fixSuggestion}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* SEO Packaging Audit */}
          <div
            className="rounded-3xl border border-cl-border bg-cl-surface p-5"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-cl-ink">
                Packaging SEO Audit
              </div>
              <span className="rounded-xl bg-cl-accent-soft px-3 py-1 text-xs font-bold tabular-nums text-cl-accent-ink ring-1 ring-cl-accent/30">
                {seoAudit.score}/100 · Grade {seoAudit.grade}
              </span>
            </div>

            <ul className="mt-3 space-y-2 text-xs">
              {seoAudit.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-xl border border-cl-border bg-cl-surface-subtle p-2.5"
                >
                  {item.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cl-success" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-cl-warning" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 font-medium text-cl-ink">
                      <span>{item.label}</span>
                      <span className="text-[11px] tabular-nums text-cl-ink-secondary">
                        {item.points}/{item.maxPoints}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-cl-ink-secondary">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Snapshot & A/B Change History */}
          <div
            className="rounded-3xl border border-cl-border bg-cl-surface p-5"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-cl-ink">
              <History className="h-4 w-4 text-cl-accent" />
              Snapshot &amp; Title/Thumbnail History ({snapshots.length})
            </div>
            <p className="mt-1 text-[11px] text-cl-ink-secondary">
              Automatically records snapshots whenever a creator swaps titles or thumbnails between fetches.
            </p>
            <div className="mt-3 space-y-2">
              {snapshots.slice(0, 8).map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-xl border border-cl-border bg-cl-surface-subtle p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium tabular-nums text-cl-ink">
                      {formatCompactNumber(snap.viewCount)} views
                    </span>
                    <div className="flex items-center gap-1.5">
                      {snap.titleChanged && (
                        <span className="rounded bg-cl-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-cl-warning">
                          Title Changed
                        </span>
                      )}
                      {snap.thumbnailChanged && (
                        <span className="rounded bg-cl-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-cl-danger">
                          Thumb Changed
                        </span>
                      )}
                      <span className="text-[11px] text-cl-ink-muted">
                        {formatRelativeAge(snap.capturedAt)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-cl-ink-secondary">
                    {snap.title}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: AI Studio, Transcript, Heatmap, Comment Miner, Sponsor Intel */}
        <div className="space-y-4 lg:col-span-7">
          <div
            className="rounded-3xl border border-cl-border bg-cl-surface p-5"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-cl-border pb-4">
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-cl-border bg-cl-surface-subtle p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('ai')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'ai'
                      ? 'bg-cl-accent text-white'
                      : 'text-cl-ink-secondary hover:text-cl-ink'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Studio
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('transcript')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'transcript'
                      ? 'bg-cl-accent text-white'
                      : 'text-cl-ink-secondary hover:text-cl-ink'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Transcript{' '}
                  {transcript.available
                    ? `(${transcript.segments.length})`
                    : '(None)'}
                </button>
                <button
                  type="button"
                  onClick={() => loadIntelTab('heatmap')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'heatmap'
                      ? 'bg-cl-accent text-white'
                      : 'text-cl-ink-secondary hover:text-cl-ink'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  Heatmap
                </button>
                <button
                  type="button"
                  onClick={() => loadIntelTab('comments')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'comments'
                      ? 'bg-cl-accent text-white'
                      : 'text-cl-ink-secondary hover:text-cl-ink'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Comments
                </button>
                <button
                  type="button"
                  onClick={() => loadIntelTab('sponsors')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'sponsors'
                      ? 'bg-cl-accent text-white'
                      : 'text-cl-ink-secondary hover:text-cl-ink'
                  }`}
                >
                  <BadgeDollarSign className="h-3.5 w-3.5" />
                  Sponsors
                </button>
              </div>
            </div>

            {rightTab === 'ai' && (
              <AiAnalysisPanel
                videoId={video.id}
                initialAnalyses={aiAnalyses}
                aiConfigured={initialSettings.aiConfigured}
                aiProvider={initialSettings.aiProvider}
                aiModel={initialSettings.aiModel}
                mode={aiMode}
                settingsHref={settingsHref}
                settingsLabel={settingsLabel}
                statusBadgeText={aiStatusBadgeText}
                renderActionBadge={renderAiActionBadge}
                onApiError={onApiError}
                onAnalysisComplete={() => onActionSuccess?.()}
              />
            )}

            {rightTab === 'transcript' && (
              <div className="space-y-3">
                {!transcript.available ? (
                  <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-6 text-xs text-cl-ink-secondary">
                    {transcript.reason ||
                      'Transcript unavailable for this video.'}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cl-ink-muted" />
                        <input
                          type="text"
                          value={transcriptQuery}
                          onChange={(e) => setTranscriptQuery(e.target.value)}
                          placeholder="Search transcript..."
                          className="w-full rounded-xl border border-cl-border-strong bg-cl-surface py-2 pl-9 pr-3 text-xs text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={copyTranscript}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border bg-cl-surface-subtle px-3 py-2 text-xs font-medium text-cl-ink hover:border-cl-border-strong"
                      >
                        {copiedTranscript ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-cl-success" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy Full Text
                          </>
                        )}
                      </button>
                    </div>

                    <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
                      {filteredSegments.map((seg, i) => (
                        <div
                          key={`${seg.startMs}-${i}`}
                          className="flex items-start gap-3 rounded-xl border border-cl-border bg-cl-surface-subtle px-3 py-2 text-xs"
                        >
                          <span className="shrink-0 rounded bg-cl-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-cl-accent-ink">
                            {formatTimestampMs(seg.startMs)}
                          </span>
                          <span className="leading-relaxed text-cl-ink">
                            {seg.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {intelLoading &&
              (rightTab === 'heatmap' ||
                rightTab === 'comments' ||
                rightTab === 'sponsors') && (
                <div className="flex items-center gap-2 py-8 text-xs text-cl-accent">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading video intelligence...
                </div>
              )}

            {intelError &&
              (rightTab === 'heatmap' ||
                rightTab === 'comments' ||
                rightTab === 'sponsors') && (
                <div className="rounded-2xl border border-cl-danger/35 bg-cl-danger-soft p-4 text-xs text-cl-danger">
                  {intelError}
                </div>
              )}

            {rightTab === 'heatmap' && !intelLoading && heatmap && (
              <div className="space-y-4 text-xs">
                {!heatmap.available ? (
                  <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-6 text-cl-ink-secondary">
                    {heatmap.reason || 'Most Replayed heatmap unavailable.'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                        <div className="text-cl-ink-secondary">First 30s Hook</div>
                        <div className="mt-1 text-base font-bold text-cl-success">
                          {heatmap.hookIntensity !== null
                            ? `${Math.round(heatmap.hookIntensity * 100)}%`
                            : '—'}
                        </div>
                      </div>
                      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                        <div className="text-cl-ink-secondary">Avg Intensity</div>
                        <div className="mt-1 text-base font-bold text-cl-accent">
                          {Math.round(heatmap.avgIntensity * 100)}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                        <div className="text-cl-ink-secondary">Replay Peaks</div>
                        <div className="mt-1 text-base font-bold text-cl-ink">
                          {heatmap.peaks.length}
                        </div>
                      </div>
                    </div>

                    <div className="h-52 rounded-2xl border border-cl-border bg-cl-surface-subtle p-3">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={heatmap.markers.map((m) => ({
                            time: formatTimestampMs(m.startMs),
                            intensity: Math.round(m.intensity * 100),
                          }))}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--cl-chart-grid)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="time"
                            tick={{ fill: 'var(--cl-chart-axis)', fontSize: 10 }}
                            minTickGap={24}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fill: 'var(--cl-chart-axis)', fontSize: 10 }}
                            width={32}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--cl-surface)',
                              borderColor: 'var(--cl-border)',
                              color: 'var(--cl-ink)',
                              borderRadius: '10px',
                              fontSize: '11px',
                            }}
                          />
                          <Bar
                            dataKey="intensity"
                            fill="var(--cl-chart-bar)"
                            radius={[3, 3, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-2">
                      <div className="font-semibold text-cl-ink">
                        Top Replayed Moments + Transcript Alignment
                      </div>
                      {heatmap.peaks.map((pk) => (
                        <div
                          key={pk.rank}
                          className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-cl-accent">
                              #{pk.rank} · {pk.timestampLabel}
                            </span>
                            <span className="rounded bg-cl-warning-soft px-2 py-0.5 text-[10px] font-bold tabular-nums text-cl-warning">
                              {Math.round(pk.intensity * 100)}% replay intensity
                            </span>
                          </div>
                          {pk.transcriptExcerpt && (
                            <p className="mt-1.5 text-cl-ink-secondary">
                              &ldquo;{pk.transcriptExcerpt}&rdquo;
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {rightTab === 'comments' && !intelLoading && commentsIntel && (
              <div className="space-y-4 text-xs">
                {!commentsIntel.available ? (
                  <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-6 text-cl-ink-secondary">
                    {commentsIntel.reason || 'Comments unavailable.'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                        <div className="text-cl-ink-secondary">Sampled</div>
                        <div className="mt-1 text-base font-bold text-cl-ink">
                          {commentsIntel.totalSampled}
                        </div>
                      </div>
                      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                        <div className="text-cl-ink-secondary">Questions</div>
                        <div className="mt-1 text-base font-bold text-cl-accent">
                          {commentsIntel.unansweredQuestions.length}
                        </div>
                      </div>
                      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                        <div className="text-cl-ink-secondary">Idea Clusters</div>
                        <div className="mt-1 text-base font-bold text-cl-success">
                          {commentsIntel.ideaClusters.length}
                        </div>
                      </div>
                    </div>

                    {commentsIntel.ideaClusters.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-semibold text-cl-ink">
                          Next-Video Idea Clusters
                        </div>
                        {commentsIntel.ideaClusters.map((cl) => (
                          <div
                            key={cl.topic}
                            className="rounded-xl border border-cl-success/25 bg-cl-success-soft p-3"
                          >
                            <div className="flex items-center justify-between font-semibold text-cl-success">
                              <span>{cl.topic}</span>
                              <span className="tabular-nums">
                                {cl.mentions} mentions
                              </span>
                            </div>
                            <p className="mt-1 text-cl-ink-secondary">
                              {cl.suggestedAngle}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="font-semibold text-cl-ink">
                        Top Unanswered Questions &amp; Pain Points
                      </div>
                      {[
                        ...commentsIntel.unansweredQuestions,
                        ...commentsIntel.painPointsAndRequests,
                      ]
                        .slice(0, 10)
                        .map((c) => (
                          <div
                            key={c.id}
                            className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3"
                          >
                            <div className="flex items-center justify-between text-[11px] text-cl-ink-secondary">
                              <span className="font-semibold text-cl-ink">
                                {c.author}
                              </span>
                              <span className="tabular-nums">
                                {formatCompactNumber(c.likeCount)} likes
                              </span>
                            </div>
                            <p className="mt-1 text-cl-ink-secondary">{c.text}</p>
                          </div>
                        ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {rightTab === 'sponsors' && !intelLoading && sponsorIntel && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                  <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                    <div className="text-cl-ink-secondary">Paid Sponsor</div>
                    <div className="mt-1 text-base font-bold text-cl-success">
                      {sponsorIntel.hasPaidSponsor ? 'Detected' : 'None Found'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                    <div className="text-cl-ink-secondary">Ad Duration</div>
                    <div className="mt-1 text-base font-bold text-cl-ink">
                      {sponsorIntel.totalSponsorSeconds}s ({sponsorIntel.sponsorSharePct}%)
                    </div>
                  </div>
                  <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                    <div className="text-cl-ink-secondary">Placement</div>
                    <div className="mt-1 font-mono text-sm font-bold text-cl-accent">
                      {sponsorIntel.placementBucket}
                    </div>
                  </div>
                </div>

                {(sponsorIntel.detectedBrands.length > 0 ||
                  sponsorIntel.couponCodes.length > 0 ||
                  sponsorIntel.promoDomains.length > 0) && (
                  <div className="space-y-2 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                    {sponsorIntel.detectedBrands.length > 0 && (
                      <div>
                        <span className="font-semibold text-cl-ink">
                          Detected Brands:{' '}
                        </span>
                        {sponsorIntel.detectedBrands.map((b) => (
                          <span
                            key={b}
                            className="mr-1.5 inline-block rounded-full bg-cl-accent-soft px-2.5 py-0.5 font-semibold text-cl-accent-ink"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    )}
                    {sponsorIntel.couponCodes.length > 0 && (
                      <div>
                        <span className="font-semibold text-cl-ink">
                          Coupon Codes:{' '}
                        </span>
                        {sponsorIntel.couponCodes.map((c) => (
                          <code
                            key={c}
                            className="mr-1.5 rounded bg-cl-warning-soft px-2 py-0.5 font-mono text-cl-warning"
                          >
                            {c}
                          </code>
                        ))}
                      </div>
                    )}
                    {sponsorIntel.promoDomains.length > 0 && (
                      <div>
                        <span className="font-semibold text-cl-ink">
                          Promo Domains:{' '}
                        </span>
                        <span className="font-mono text-cl-ink-secondary">
                          {sponsorIntel.promoDomains.join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  {sponsorIntel.segments.map((seg) => (
                    <div
                      key={seg.uuid}
                      className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded bg-cl-accent-soft px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-cl-accent-ink">
                          {seg.category}
                        </span>
                        <span className="font-mono tabular-nums text-cl-ink-secondary">
                          {formatDuration(seg.startSec)} –{' '}
                          {formatDuration(seg.endSec)} ({seg.durationSec}s)
                        </span>
                      </div>
                      {seg.transcriptExcerpt && (
                        <p className="mt-1.5 text-cl-ink-secondary">
                          &ldquo;{seg.transcriptExcerpt}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                  {sponsorIntel.sourceNotes.map((note, idx) => (
                    <p key={idx} className="text-[11px] text-cl-ink-muted">
                      {note}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
