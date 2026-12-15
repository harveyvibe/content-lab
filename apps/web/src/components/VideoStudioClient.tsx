'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Flame,
  History,
  Loader2,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatDuration,
  formatMultiplier,
  formatRelativeAge,
  formatTimestampMs,
  getOutlierTierMeta,
  type AppSettings,
  type VideoDetailResult,
} from '@content-lab/core/client';
import { AiAnalysisPanel } from '@/components/AiAnalysisPanel';

interface VideoStudioClientProps {
  videoId: string;
  initialSettings: AppSettings;
}

export function VideoStudioClient({
  videoId,
  initialSettings,
}: VideoStudioClientProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<VideoDetailResult | null>(null);
  const [rightTab, setRightTab] = useState<'ai' | 'transcript'>('ai');
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/video/${encodeURIComponent(videoId)}?includeTranscript=true`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Failed to load video');
        return json as VideoDetailResult;
      })
      .then((data) => {
        if (!active) return;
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
        if (res.ok) setSaved(false);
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
        if (res.ok) setSaved(true);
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

  if (loading) {
    return (
      <div className="flex items-center gap-3 rounded-3xl border border-[#232329] bg-[#111115] p-10 text-sm text-indigo-300">
        <Loader2 className="h-5 w-5 animate-spin" />
        Hydrating video metadata, channel trimmed-median baseline, A/B snapshot history, and transcript...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Outlier Finder
        </Link>
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
          {error || 'Video could not be loaded.'}
        </div>
      </div>
    );
  }

  const { enriched, snapshots, transcript, aiAnalyses } = detail;
  const { video, channel, outlier, seoAudit } = enriched;
  const tierMeta = getOutlierTierMeta(outlier.tier);
  const channelQuery = encodeURIComponent(
    channel?.handle || video.channelHandle || video.channelId,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Outlier Finder
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSave}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              saved
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-indigo-500/50'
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
          >
            Watch on YouTube <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Packaging, Math, SEO, Snapshots */}
        <div className="space-y-5 lg:col-span-5">
          <div className="overflow-hidden rounded-3xl border border-[#232329] bg-[#111115]">
            <div className="relative aspect-video bg-zinc-900">
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute left-3 top-3 flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold backdrop-blur-md ${tierMeta.badgeClass}`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  {formatMultiplier(outlier.outlierScore)}
                </span>
                {outlier.rankInLast10 !== null && (
                  <span className="rounded-lg border border-indigo-400/40 bg-indigo-950/85 px-2 py-1 text-[11px] font-semibold text-indigo-200">
                    Rank {outlier.rankInLast10} of 10
                  </span>
                )}
              </div>
              <div className="absolute bottom-3 right-3 rounded-md bg-black/80 px-2 py-0.5 text-xs font-medium text-zinc-100">
                {formatDuration(video.durationSeconds)}
              </div>
            </div>

            <div className="p-5">
              <h1 className="text-lg font-bold leading-snug text-zinc-50">
                {video.title}
              </h1>

              <div className="mt-3 flex items-center justify-between text-xs text-zinc-400">
                <Link
                  href={`/channel?q=${channelQuery}`}
                  className="flex items-center gap-2 font-medium text-indigo-300 hover:underline"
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
                <span>
                  {formatCompactNumber(channel?.subscriberCount)} subs ·{' '}
                  {formatRelativeAge(video.publishedAt, video.publishedText)}
                </span>
              </div>

              {/* Outlier Math Grid */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="text-zinc-400">Views / Median</div>
                  <div className="mt-1 font-bold text-zinc-100">
                    {formatCompactNumber(video.viewCount)} /{' '}
                    {formatCompactNumber(outlier.baselineMedianViews)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="text-zinc-400">Velocity (VPH)</div>
                  <div className="mt-1 font-bold text-emerald-300">
                    {formatCompactNumber(outlier.viewsPerHour)}/hr (
                    {formatMultiplier(outlier.velocityRatio)})
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="text-zinc-400">Log Z-Score</div>
                  <div className="mt-1 font-bold text-indigo-300">
                    {outlier.logZScore}σ ({outlier.confidence} conf.)
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="text-zinc-400">Engagement</div>
                  <div className="mt-1 font-bold text-zinc-100">
                    {outlier.engagementRate !== null
                      ? `${outlier.engagementRate}%`
                      : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SEO Packaging Audit */}
          <div className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-zinc-100">
                Packaging SEO Audit
              </div>
              <span className="rounded-xl bg-indigo-600/20 px-3 py-1 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/40">
                {seoAudit.score}/100 · Grade {seoAudit.grade}
              </span>
            </div>

            <ul className="mt-3 space-y-2 text-xs">
              {seoAudit.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-2.5"
                >
                  {item.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 font-medium text-zinc-200">
                      <span>{item.label}</span>
                      <span className="text-[11px] text-zinc-400">
                        {item.points}/{item.maxPoints}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Snapshot & A/B Change History */}
          <div className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <History className="h-4 w-4 text-indigo-400" />
              Snapshot & Title/Thumbnail History ({snapshots.length})
            </div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Content Lab automatically records snapshots whenever a creator swaps titles or thumbnails between fetches.
            </p>
            <div className="mt-3 space-y-2">
              {snapshots.slice(0, 8).map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-zinc-200">
                      {formatCompactNumber(snap.viewCount)} views
                    </span>
                    <div className="flex items-center gap-1.5">
                      {snap.titleChanged && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          Title Changed
                        </span>
                      )}
                      {snap.thumbnailChanged && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          Thumb Changed
                        </span>
                      )}
                      <span className="text-[11px] text-zinc-500">
                        {formatRelativeAge(snap.capturedAt)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-zinc-400">
                    {snap.title}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: AI Studio & Transcript */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
              <div className="inline-flex rounded-xl border border-[#232329] bg-zinc-950 p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('ai')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'ai'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Studio (BYOK)
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('transcript')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'transcript'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Transcript{' '}
                  {transcript.available
                    ? `(${transcript.segments.length})`
                    : '(None)'}
                </button>
              </div>
            </div>

            {rightTab === 'ai' ? (
              <AiAnalysisPanel
                videoId={video.id}
                initialAnalyses={aiAnalyses}
                aiConfigured={initialSettings.aiConfigured}
                aiProvider={initialSettings.aiProvider}
                aiModel={initialSettings.aiModel}
              />
            ) : (
              <div className="space-y-3">
                {!transcript.available ? (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-6 text-xs text-zinc-400">
                    {transcript.reason ||
                      'Transcript unavailable for this video.'}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                        <input
                          type="text"
                          value={transcriptQuery}
                          onChange={(e) => setTranscriptQuery(e.target.value)}
                          placeholder="Search transcript..."
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={copyTranscript}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-700"
                      >
                        {copiedTranscript ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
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
                          className="flex items-start gap-3 rounded-xl border border-zinc-800/60 bg-zinc-950/50 px-3 py-2 text-xs"
                        >
                          <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-indigo-300">
                            {formatTimestampMs(seg.startMs)}
                          </span>
                          <span className="leading-relaxed text-zinc-200">
                            {seg.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
