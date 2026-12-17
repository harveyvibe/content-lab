'use client';

import Link from 'next/link';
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
  Flame,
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
  getOutlierTierMeta,
  type AppSettings,
  type CommentMiningResult,
  type SponsorIntelResult,
  type VideoDetailResult,
  type VideoHeatmapResult,
} from '@content-lab/core/client';
import { AiAnalysisPanel } from '@/components/AiAnalysisPanel';
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
  useCloudMode,
} from '@/components/PaywallModal';

interface VideoStudioClientProps {
  videoId: string;
  initialSettings: AppSettings;
  cloudMode?: boolean;
}

export function VideoStudioClient({
  videoId,
  initialSettings,
  cloudMode,
}: VideoStudioClientProps) {
  const ctxCloudMode = useCloudMode();
  const resolvedCloudMode = cloudMode ?? ctxCloudMode;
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
          notifyPaywallFromResponse(r.status, json);
          throw new Error(json.error || 'Failed to load video');
        }
        return json as VideoDetailResult;
      })
      .then((data) => {
        if (!active) return;
        dispatchQuotaRefresh();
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
          notifyPaywallFromResponse(res.status, json);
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
          notifyPaywallFromResponse(res.status, json);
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
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || `Failed to load ${tab}`);
      }
      dispatchQuotaRefresh();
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

        {/* Right Column: AI Studio, Transcript, Heatmap, Comment Miner, Sponsor Intel */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-[#232329] bg-zinc-950 p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('ai')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'ai'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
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
                <button
                  type="button"
                  onClick={() => loadIntelTab('heatmap')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'heatmap'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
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
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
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
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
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
                cloudMode={resolvedCloudMode}
              />
            )}

            {rightTab === 'transcript' && (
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

            {intelLoading &&
              (rightTab === 'heatmap' ||
                rightTab === 'comments' ||
                rightTab === 'sponsors') && (
                <div className="flex items-center gap-2 py-8 text-xs text-indigo-300">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading video intelligence...
                </div>
              )}

            {intelError &&
              (rightTab === 'heatmap' ||
                rightTab === 'comments' ||
                rightTab === 'sponsors') && (
                <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
                  {intelError}
                </div>
              )}

            {rightTab === 'heatmap' && !intelLoading && heatmap && (
              <div className="space-y-4 text-xs">
                {!heatmap.available ? (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-6 text-zinc-400">
                    {heatmap.reason || 'Most Replayed heatmap unavailable.'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                        <div className="text-zinc-400">First 30s Hook</div>
                        <div className="mt-1 text-base font-bold text-emerald-300">
                          {heatmap.hookIntensity !== null
                            ? `${Math.round(heatmap.hookIntensity * 100)}%`
                            : '—'}
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                        <div className="text-zinc-400">Avg Intensity</div>
                        <div className="mt-1 text-base font-bold text-indigo-300">
                          {Math.round(heatmap.avgIntensity * 100)}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                        <div className="text-zinc-400">Replay Peaks</div>
                        <div className="mt-1 text-base font-bold text-zinc-100">
                          {heatmap.peaks.length}
                        </div>
                      </div>
                    </div>

                    <div className="h-52 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={heatmap.markers.map((m) => ({
                            time: formatTimestampMs(m.startMs),
                            intensity: Math.round(m.intensity * 100),
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#232329" vertical={false} />
                          <XAxis
                            dataKey="time"
                            tick={{ fill: '#71717a', fontSize: 10 }}
                            minTickGap={24}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fill: '#71717a', fontSize: 10 }}
                            width={32}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#09090b',
                              borderColor: '#3f3f46',
                              fontSize: '11px',
                            }}
                          />
                          <Bar
                            dataKey="intensity"
                            fill="#6366f1"
                            radius={[3, 3, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-2">
                      <div className="font-semibold text-zinc-200">
                        Top Replayed Moments + Transcript Alignment
                      </div>
                      {heatmap.peaks.map((pk) => (
                        <div
                          key={pk.rank}
                          className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-indigo-300">
                              #{pk.rank} · {pk.timestampLabel}
                            </span>
                            <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              {Math.round(pk.intensity * 100)}% replay intensity
                            </span>
                          </div>
                          {pk.transcriptExcerpt && (
                            <p className="mt-1.5 text-zinc-300">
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
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-6 text-zinc-400">
                    {commentsIntel.reason || 'Comments unavailable.'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                        <div className="text-zinc-400">Sampled</div>
                        <div className="mt-1 text-base font-bold text-zinc-100">
                          {commentsIntel.totalSampled}
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                        <div className="text-zinc-400">Questions</div>
                        <div className="mt-1 text-base font-bold text-indigo-300">
                          {commentsIntel.unansweredQuestions.length}
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                        <div className="text-zinc-400">Idea Clusters</div>
                        <div className="mt-1 text-base font-bold text-emerald-300">
                          {commentsIntel.ideaClusters.length}
                        </div>
                      </div>
                    </div>

                    {commentsIntel.ideaClusters.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-semibold text-zinc-200">
                          Next-Video Idea Clusters
                        </div>
                        {commentsIntel.ideaClusters.map((cl) => (
                          <div
                            key={cl.topic}
                            className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3"
                          >
                            <div className="flex items-center justify-between font-semibold text-emerald-200">
                              <span>{cl.topic}</span>
                              <span>{cl.mentions} mentions</span>
                            </div>
                            <p className="mt-1 text-zinc-300">
                              {cl.suggestedAngle}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="font-semibold text-zinc-200">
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
                            className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                          >
                            <div className="flex items-center justify-between text-[11px] text-zinc-400">
                              <span className="font-semibold text-zinc-200">
                                {c.author}
                              </span>
                              <span>{formatCompactNumber(c.likeCount)} likes</span>
                            </div>
                            <p className="mt-1 text-zinc-300">{c.text}</p>
                          </div>
                        ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {rightTab === 'sponsors' && !intelLoading && sponsorIntel && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                    <div className="text-zinc-400">Paid Sponsor</div>
                    <div className="mt-1 text-base font-bold text-emerald-300">
                      {sponsorIntel.hasPaidSponsor ? 'Detected' : 'None Found'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                    <div className="text-zinc-400">Ad Duration</div>
                    <div className="mt-1 text-base font-bold text-zinc-100">
                      {sponsorIntel.totalSponsorSeconds}s ({sponsorIntel.sponsorSharePct}%)
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                    <div className="text-zinc-400">Placement</div>
                    <div className="mt-1 font-mono text-sm font-bold text-indigo-300">
                      {sponsorIntel.placementBucket}
                    </div>
                  </div>
                </div>

                {(sponsorIntel.detectedBrands.length > 0 ||
                  sponsorIntel.couponCodes.length > 0 ||
                  sponsorIntel.promoDomains.length > 0) && (
                  <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                    {sponsorIntel.detectedBrands.length > 0 && (
                      <div>
                        <span className="font-semibold text-zinc-300">
                          Detected Brands:{' '}
                        </span>
                        {sponsorIntel.detectedBrands.map((b) => (
                          <span
                            key={b}
                            className="mr-1.5 inline-block rounded-full bg-indigo-500/20 px-2.5 py-0.5 font-semibold text-indigo-200"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    )}
                    {sponsorIntel.couponCodes.length > 0 && (
                      <div>
                        <span className="font-semibold text-zinc-300">
                          Coupon Codes:{' '}
                        </span>
                        {sponsorIntel.couponCodes.map((c) => (
                          <code
                            key={c}
                            className="mr-1.5 rounded bg-amber-500/20 px-2 py-0.5 font-mono text-amber-200"
                          >
                            {c}
                          </code>
                        ))}
                      </div>
                    )}
                    {sponsorIntel.promoDomains.length > 0 && (
                      <div>
                        <span className="font-semibold text-zinc-300">
                          Promo Domains:{' '}
                        </span>
                        <span className="font-mono text-zinc-400">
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
                      className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-indigo-300">
                          {seg.category}
                        </span>
                        <span className="font-mono text-zinc-400">
                          {formatDuration(seg.startSec)} –{' '}
                          {formatDuration(seg.endSec)} ({seg.durationSec}s)
                        </span>
                      </div>
                      {seg.transcriptExcerpt && (
                        <p className="mt-1.5 text-zinc-300">
                          &ldquo;{seg.transcriptExcerpt}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                  {sponsorIntel.sourceNotes.map((note, idx) => (
                    <p key={idx} className="text-[11px] text-zinc-500">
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
