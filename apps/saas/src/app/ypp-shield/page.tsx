'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderKanban,
  HelpCircle,
  ImagePlus,
  Loader2,
  PlaneTakeoff,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatRelativeAge,
  type DemonetizationAuditResult,
  type PortfolioAuditBatchResult,
  type PortfolioChannelRecord,
  type PrePublishFlightResult,
  type RiskLevel,
} from '@content-lab/core/client';
import { toast } from '@content-lab/ui';
import {
  getTrafficLightMeta,
  SafetyScoreGauge,
} from '@/components/SafetyScoreGauge';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
} from '@/lib/saas-bus';

const SAMPLE_CHANNELS = ['@Fireship', '@veritasium', '@AliAbdaal'];
const ACCEPTED_THUMBNAIL_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

async function normalizeImageFileToJpegBase64(file: File): Promise<string> {
  const hasValidMime = ACCEPTED_THUMBNAIL_TYPES.has(file.type.toLowerCase());
  const hasValidExt = /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!hasValidMime && !hasValidExt) {
    throw new Error('Upload a PNG, JPEG, or WebP thumbnail image.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image file must be 20 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });

    if (img.width <= 0 || img.height <= 0) {
      throw new Error('Invalid image dimensions.');
    }
    const maxW = 320;
    const maxH = 180;
    const scale = Math.min(1, maxW / img.width, maxH / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function signalStatusMeta(status: RiskLevel, dataQuality?: string) {
  if (dataQuality === 'insufficient') {
    return {
      label: 'Not measured',
      cls: 'border-cl-border bg-cl-surface-subtle text-cl-ink-secondary',
      bar: 'bg-cl-border',
      Icon: HelpCircle,
    };
  }
  if (status === 'high_risk') {
    return {
      label: 'High Risk',
      cls: 'border-rose-200 bg-rose-50 text-rose-700',
      bar: 'bg-rose-600',
      Icon: XCircle,
    };
  }
  if (status === 'warning') {
    return {
      label: 'Caution',
      cls: 'border-amber-200 bg-amber-50 text-amber-800',
      bar: 'bg-amber-500',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Safe',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    bar: 'bg-emerald-600',
    Icon: CheckCircle2,
  };
}

function flightVerdictMeta(verdict: PrePublishFlightResult['verdict']) {
  switch (verdict) {
    case 'clear_for_takeoff':
      return {
        label: 'Safe to Publish',
        cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        scoreCls: 'text-emerald-700',
      };
    case 'hold_high_risk':
      return {
        label: 'High Risk — Revise First',
        cls: 'border-rose-200 bg-rose-50 text-rose-700',
        scoreCls: 'text-rose-700',
      };
    case 'caution_revise':
    default:
      return {
        label: 'Caution — Tweak Draft',
        cls: 'border-amber-200 bg-amber-50 text-amber-800',
        scoreCls: 'text-amber-700',
      };
  }
}

function YppShieldInner() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [activeTab, setActiveTab] = useState<'audit' | 'prepublish' | 'portfolio'>(
    'audit',
  );

  // Tab 1: 9-Signal Audit
  const [input, setInput] = useState(initialQ);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [result, setResult] = useState<DemonetizationAuditResult | null>(null);
  const [sharing, setSharing] = useState(false);
  const [sharedSlug, setSharedSlug] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // Tab 2: Pre-Publish Flight Check
  const [ppChannel, setPpChannel] = useState('');
  const [ppTitle, setPpTitle] = useState('');
  const [ppThumbUrl, setPpThumbUrl] = useState('');
  const [ppThumbBase64, setPpThumbBase64] = useState('');
  const [ppThumbFileName, setPpThumbFileName] = useState('');
  const [ppThumbError, setPpThumbError] = useState<string | null>(null);
  const [ppDragActive, setPpDragActive] = useState(false);
  const thumbFileInputRef = useRef<HTMLInputElement | null>(null);
  const [ppDurationMin, setPpDurationMin] = useState('10');
  const [ppScript, setPpScript] = useState('');
  const [ppLoading, setPpLoading] = useState(false);
  const [ppError, setPpError] = useState<string | null>(null);
  const [ppResult, setPpResult] = useState<PrePublishFlightResult | null>(null);

  // Tab 3: Portfolio Monitor
  const [portfolioChannels, setPortfolioChannels] = useState<
    PortfolioChannelRecord[]
  >([]);
  const [portfolioInput, setPortfolioInput] = useState('');
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioProgress, setPortfolioProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [batchSummary, setBatchSummary] =
    useState<PortfolioAuditBatchResult | null>(null);

  async function runAudit(
    overrideInput?: string,
    includeAiReview = false,
    forceRefresh = false,
  ) {
    const q = (overrideInput ?? input).trim();
    if (!q) return;

    if (includeAiReview) {
      setAiLoading(true);
      setAiError(null);
    } else {
      setLoading(true);
      setError(null);
      setAiError(null);
      setSharedSlug(null);
    }

    try {
      const res = await fetch('/api/demonetization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: q,
          includeThumbnails: true,
          includeTranscripts: true,
          includeAiReview,
          forceRefresh,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'YPP safety check failed.');
      }
      dispatchQuotaRefresh();
      setResult(json as DemonetizationAuditResult);
      if (includeAiReview) {
        toast.success('AI policy review ready.');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'YPP safety check failed.';
      if (includeAiReview) {
        setAiError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
      setAiLoading(false);
    }
  }

  async function handleShareReport() {
    if (!result || sharing) return;
    if (!result.auditRunId) {
      setError('Re-run the channel check first to generate a shareable link.');
      return;
    }
    setSharing(true);
    setError(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auditRunId: result.auditRunId }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'Could not publish report.');
      }
      setSharedSlug(json.slug);
      const url = `${window.location.origin}/audit/${json.slug}`;
      try {
        await navigator.clipboard.writeText(url);
        setCopiedReport(true);
        setTimeout(() => setCopiedReport(false), 2000);
        toast.success('Public report published and link copied to clipboard.');
      } catch {
        toast.success('Public report published.');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not publish report.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSharing(false);
    }
  }

  async function handleThumbnailFile(file: File | undefined) {
    if (!file) return;
    setPpThumbError(null);
    try {
      const dataUrl = await normalizeImageFileToJpegBase64(file);
      setPpThumbBase64(dataUrl);
      setPpThumbFileName(file.name);
      toast.success('Draft thumbnail ready for visual comparison.');
    } catch (err) {
      setPpThumbError(
        err instanceof Error ? err.message : 'Failed to process image.',
      );
    }
  }

  function clearUploadedThumbnail() {
    setPpThumbBase64('');
    setPpThumbFileName('');
    setPpThumbError(null);
    if (thumbFileInputRef.current) {
      thumbFileInputRef.current.value = '';
    }
  }

  async function runPrePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!ppChannel.trim() || !ppTitle.trim()) return;
    setPpLoading(true);
    setPpError(null);
    try {
      const minutes = Number(ppDurationMin);
      const durationSeconds =
        Number.isFinite(minutes) && minutes > 0
          ? Math.round(minutes * 60)
          : undefined;
      const res = await fetch('/api/demonetization/pre-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: ppChannel.trim(),
          title: ppTitle.trim(),
          thumbnailUrl: ppThumbUrl.trim() || undefined,
          thumbnailBase64: ppThumbBase64 || undefined,
          durationSeconds,
          script: ppScript.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'Pre-publish flight check failed.');
      }
      dispatchQuotaRefresh();
      setPpResult(json as PrePublishFlightResult);
    } catch (err) {
      setPpError(
        err instanceof Error ? err.message : 'Pre-publish flight check failed.',
      );
    } finally {
      setPpLoading(false);
    }
  }

  async function loadPortfolio() {
    try {
      const res = await fetch('/api/demonetization/portfolio');
      const json = await res.json();
      if (res.ok && Array.isArray(json.channels)) {
        setPortfolioChannels(json.channels);
      }
    } catch {
      // Non-fatal
    }
  }

  async function handleAddPortfolioChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!portfolioInput.trim()) return;
    setPortfolioLoading(true);
    setPortfolioError(null);
    try {
      const res = await fetch('/api/demonetization/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          channel: portfolioInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to add channel.');
      }
      setPortfolioChannels(json.channels ?? []);
      setPortfolioInput('');
      toast.success('Channel added to Portfolio Monitor.');
    } catch (err) {
      setPortfolioError(
        err instanceof Error ? err.message : 'Failed to add channel.',
      );
    } finally {
      setPortfolioLoading(false);
    }
  }

  async function handleAuditAllPortfolio() {
    const channelIds = portfolioChannels.map((c) => c.channelId);
    const total = channelIds.length;
    if (total === 0) return;

    const CHUNK_SIZE = 2;
    setPortfolioLoading(true);
    setPortfolioError(null);
    setBatchSummary(null);
    setPortfolioProgress({ completed: 0, total });

    const allItems: PortfolioAuditBatchResult['items'] = [];
    let totalAudited = 0;
    let totalFailed = 0;
    let totalHighRisk = 0;
    let weightedRiskSum = 0;
    let lastAuditedAt = new Date().toISOString();

    try {
      for (let i = 0; i < total; i += CHUNK_SIZE) {
        const chunk = channelIds.slice(i, i + CHUNK_SIZE);
        const res = await fetch('/api/demonetization/portfolio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'audit_all',
            channels: chunk,
            includeThumbnails: true,
            includeTranscripts: false,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          notifyUpgradeFromResponse(res.status, json);
          throw new Error(json.error || 'Portfolio audit failed.');
        }
        if (Array.isArray(json.channels)) {
          setPortfolioChannels(json.channels);
        }
        const chunkBatch = json.batch as PortfolioAuditBatchResult | undefined;
        if (chunkBatch) {
          allItems.push(...(chunkBatch.items ?? []));
          totalAudited += chunkBatch.auditedCount;
          totalFailed += chunkBatch.failedCount;
          totalHighRisk += chunkBatch.highRiskChannelsCount;
          weightedRiskSum += chunkBatch.avgRiskScore * chunkBatch.auditedCount;
          if (chunkBatch.auditedAt) {
            lastAuditedAt = chunkBatch.auditedAt;
          }
          setBatchSummary({
            auditedCount: totalAudited,
            failedCount: totalFailed,
            avgRiskScore:
              totalAudited > 0 ? Math.round(weightedRiskSum / totalAudited) : 0,
            highRiskChannelsCount: totalHighRisk,
            items: [...allItems].sort(
              (a, b) =>
                (b.audit?.overallRiskScore ?? -1) -
                (a.audit?.overallRiskScore ?? -1),
            ),
            auditedAt: lastAuditedAt,
          });
        }
        setPortfolioProgress({
          completed: Math.min(total, i + chunk.length),
          total,
        });
      }
      dispatchQuotaRefresh();
      toast.success(`Audited ${totalAudited} channel${totalAudited === 1 ? '' : 's'}.`);
    } catch (err) {
      setPortfolioError(
        err instanceof Error ? err.message : 'Portfolio audit failed.',
      );
    } finally {
      setPortfolioLoading(false);
    }
  }

  async function handleRemovePortfolioChannel(channelId: string) {
    const res = await fetch(
      `/api/demonetization/portfolio?channelId=${encodeURIComponent(channelId)}`,
      { method: 'DELETE' },
    );
    const json = await res.json();
    if (!res.ok) {
      notifyUpgradeFromResponse(res.status, json);
      setPortfolioError(json.error || 'Failed to remove channel.');
      return;
    }
    if (Array.isArray(json.channels)) {
      setPortfolioChannels(json.channels);
      toast.success('Removed from portfolio.');
    }
  }

  useEffect(() => {
    if (initialQ) {
      setInput(initialQ);
      setPpChannel(initialQ);
      runAudit(initialQ, false, false);
    }
    loadPortfolio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  const ppMeta = ppResult ? flightVerdictMeta(ppResult.verdict) : null;

  return (
    <div className="space-y-6">
      {/* Header & Mode Tabs */}
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-7"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
            YPP Safety Check
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-cl-ink-secondary">
            Audit your channel across 9 monetization safety signals, flight-check draft thumbnails and scripts before upload, and monitor multi-channel portfolios for rising repetition risk. <a className="text-cl-accent underline" href="/creator?tab=proof">Review production evidence</a>
          </p>

          <div className="mt-5 inline-flex flex-wrap gap-1 rounded-xl border border-cl-border bg-cl-surface-subtle p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                activeTab === 'audit'
                  ? 'bg-cl-surface text-cl-ink shadow-xs'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
              Channel Safety Audit
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('prepublish')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                activeTab === 'prepublish'
                  ? 'bg-cl-surface text-cl-ink shadow-xs'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <PlaneTakeoff className="h-3.5 w-3.5 text-cl-accent" aria-hidden="true" />
              Pre-Publish Flight Check
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('portfolio')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                activeTab === 'portfolio'
                  ? 'bg-cl-surface text-cl-ink shadow-xs'
                  : 'text-cl-ink-secondary hover:text-cl-ink'
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5 text-cl-warm" aria-hidden="true" />
              Portfolio Monitor ({portfolioChannels.length})
            </button>
          </div>
        </div>
      </section>

      {/* TAB 1: 9-SIGNAL CHANNEL AUDIT */}
      {activeTab === 'audit' && (
        <>
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAudit(undefined, false, false);
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <label htmlFor="ypp-channel-input" className="sr-only">
                  Channel handle, URL, or ID
                </label>
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted"
                  aria-hidden="true"
                />
                <input
                  id="ypp-channel-input"
                  type="text"
                  autoComplete="off"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Enter @handle, YouTube channel URL, or UC… ID…"
                  className="h-11 w-full rounded-xl border border-cl-border-strong bg-cl-surface pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cl-accent px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Scanning 9 Signals…
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Run Safety Check
                  </>
                )}
              </button>
            </form>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span className="text-xs text-cl-ink-muted">Try a channel:</span>
              {SAMPLE_CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    setInput(ch);
                    runAudit(ch, false, false);
                  }}
                  className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 text-xs font-medium text-cl-ink-secondary transition-colors hover:border-cl-accent/40 hover:bg-cl-accent-soft hover:text-cl-accent-ink"
                >
                  {ch}
                </button>
              ))}
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft px-4 py-3 text-sm text-cl-danger"
            >
              {error}
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-3 rounded-2xl border border-cl-border bg-cl-surface p-8 text-sm text-cl-accent">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              Checking recent uploads, visual thumbnail diversity, title overlap, and transcript hooks…
            </div>
          )}

          {!loading && result && (
            <>
              <section
                className="rounded-3xl border border-cl-border bg-cl-surface p-6"
                style={{ boxShadow: 'var(--cl-card-shadow)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-6">
                  <div className="flex items-center gap-4">
                    {result.channel.avatarUrl ? (
                      <img
                        src={result.channel.avatarUrl}
                        alt={result.channel.title}
                        width={56}
                        height={56}
                        className="h-14 w-14 rounded-2xl border border-cl-border object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cl-accent-soft text-lg font-bold text-cl-accent-ink">
                        {result.channel.title.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <Link
                        href={`/channel?q=${encodeURIComponent(result.channel.handle || result.channel.id)}`}
                        className="text-xl font-bold text-cl-ink hover:text-cl-accent"
                      >
                        {result.channel.title}
                      </Link>
                      <div className="mt-1 text-xs tabular-nums text-cl-ink-secondary">
                        {formatCompactNumber(result.channel.subscriberCount)} subs ·{' '}
                        {result.sampledVideosCount} videos ·{' '}
                        {result.sampledThumbnailsCount} thumbnails ·{' '}
                        {result.sampledTranscriptsCount} transcripts
                      </div>
                    </div>
                  </div>

                  <SafetyScoreGauge
                    riskScore={result.overallRiskScore}
                    verdict={result.verdict}
                  />
                </div>

                {/* Action Row */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-cl-border pt-4">
                  <button
                    type="button"
                    onClick={handleShareReport}
                    disabled={sharing}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2 text-xs font-semibold text-cl-ink transition-colors hover:bg-cl-surface-subtle disabled:opacity-50"
                  >
                    {sharing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                    )}
                    Share Public Report
                  </button>

                  <button
                    type="button"
                    onClick={() => runAudit(result.channel.id, true, false)}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover disabled:opacity-50"
                  >
                    {aiLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {aiLoading ? 'Running AI Review…' : 'Run AI Policy Review'}
                  </button>
                </div>

                {sharedSlug && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cl-success/25 bg-cl-success-soft px-4 py-3 text-xs">
                    <div className="text-cl-success">
                      Public report ready:{' '}
                      <code className="font-mono font-semibold">
                        /audit/{sharedSlug}
                      </code>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/audit/${sharedSlug}`;
                          navigator.clipboard.writeText(url).then(() => {
                            setCopiedReport(true);
                            toast.success('Report link copied.');
                            setTimeout(() => setCopiedReport(false), 1500);
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-cl-success/30 bg-cl-surface px-2.5 py-1 font-semibold text-cl-success hover:opacity-90"
                      >
                        {copiedReport ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" /> Copy Link
                          </>
                        )}
                      </button>
                      <Link
                        href={`/audit/${sharedSlug}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-cl-success px-2.5 py-1 font-semibold text-white hover:opacity-95"
                      >
                        Open Report
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5">
                    <div className="text-rose-800/80">High Risk Signals</div>
                    <div className="mt-1 text-xl font-bold text-rose-700">
                      {result.redFlagCount} / 9
                    </div>
                  </div>
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                    <div className="text-amber-800/80">Caution Signals</div>
                    <div className="mt-1 text-xl font-bold text-amber-800">
                      {result.warningCount} / 9
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <div className="text-emerald-800/80">Safe Signals</div>
                    <div className="mt-1 text-xl font-bold text-emerald-700">
                      {result.safeCount} / 9
                    </div>
                  </div>
                  <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                    <div className="text-cl-ink-secondary">Thumbnail Overlap</div>
                    <div className="mt-1 text-xl font-bold text-cl-ink">
                      {result.thumbnailSimilarityAvg !== null
                        ? `${Math.round(result.thumbnailSimilarityAvg * 100)}%`
                        : 'N/A'}
                    </div>
                  </div>
                </div>

                <p className="mt-4 text-[11px] text-cl-ink-muted">
                  {result.disclaimer}
                </p>
              </section>

              {aiError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
                >
                  {aiError}
                </div>
              )}

              {result.aiDeepReview && (
                <section
                  className="space-y-4 rounded-3xl border border-cl-accent/30 bg-cl-accent-soft/40 p-6 text-xs"
                  style={{ boxShadow: 'var(--cl-card-shadow)' }}
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-cl-accent-ink">
                    <Sparkles className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                    AI Policy Reviewer Perspective
                  </div>
                  <p className="text-sm leading-relaxed text-cl-ink">
                    {result.aiDeepReview.reviewerPerspective}
                  </p>
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                      <div className="font-bold text-rose-700">Top Triggers</div>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-cl-ink-secondary">
                        {result.aiDeepReview.topTriggers.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                      <div className="font-bold text-emerald-700">
                        Channel Strengths
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-cl-ink-secondary">
                        {result.aiDeepReview.channelStrengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                      <div className="font-bold text-cl-accent">
                        30-Day Action Plan
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-cl-ink-secondary">
                        {result.aiDeepReview.thirtyDayActionPlan.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
              )}

              {/* Plain-English Fix Before Publishing Checklist */}
              {result.protectiveMoves.length > 0 && (
                <section
                  className="rounded-3xl border border-cl-border bg-cl-surface p-6"
                  style={{ boxShadow: 'var(--cl-card-shadow)' }}
                >
                  <h2 className="text-base font-bold text-cl-ink">
                    Fix Before Publishing
                  </h2>
                  <p className="mt-1 text-xs text-cl-ink-secondary">
                    Prioritized steps to strengthen originality and protect your channel&apos;s monetization status.
                  </p>
                  <ol className="mt-4 space-y-2.5 text-xs">
                    {result.protectiveMoves.map((move) => (
                      <li
                        key={move.priority}
                        className="flex items-start gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cl-accent text-[11px] font-bold tabular-nums text-white">
                          {move.priority}
                        </span>
                        <div>
                          <div className="font-semibold text-cl-ink">
                            {move.title}
                          </div>
                          <p className="mt-1 leading-relaxed text-cl-ink-secondary">
                            {move.action}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Thumbnail Strip */}
              {result.thumbnailSamples.length > 0 && (
                <section
                  className="rounded-3xl border border-cl-border bg-cl-surface p-6"
                  style={{ boxShadow: 'var(--cl-card-shadow)' }}
                >
                  <h2 className="text-sm font-bold text-cl-ink">
                    Recent Thumbnail Visual Check
                  </h2>
                  <p className="mt-1 text-xs text-cl-ink-secondary">
                    Review your recent thumbnails side by side. Repeated templates or near-identical layouts can trigger repetitive-content reviews.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {result.thumbnailSamples.map((thumb) => (
                      <Link
                        key={thumb.videoId}
                        href={`/video/${thumb.videoId}`}
                        title={thumb.title}
                        className="group overflow-hidden rounded-xl border border-cl-border bg-cl-surface-subtle"
                      >
                        <div className="aspect-video overflow-hidden">
                          <img
                            src={thumb.thumbnailUrl}
                            alt={thumb.title}
                            loading="lazy"
                            width={320}
                            height={180}
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* 9-Signal Breakdown */}
              <section className="space-y-3">
                <h2 className="text-base font-bold text-cl-ink">
                  9-Signal Breakdown
                </h2>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {result.signals.map((sig) => {
                    const isUnmeasured = sig.dataQuality === 'insufficient';
                    const badge = signalStatusMeta(sig.status, sig.dataQuality);
                    const StatusIcon = badge.Icon;
                    return (
                      <div
                        key={sig.id}
                        className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-4 text-xs"
                        style={{ boxShadow: 'var(--cl-card-shadow)' }}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-cl-ink">
                              {sig.name}
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              <StatusIcon className="h-3 w-3" aria-hidden="true" />
                              {badge.label}
                            </span>
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-[11px] tabular-nums text-cl-ink-secondary">
                            <span className="font-semibold text-cl-ink">
                              {sig.metricValue}
                            </span>
                            <span>
                              {isUnmeasured ? 'Not measured' : `Risk ${sig.riskScore}/100`}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${badge.bar}`}
                              style={{
                                width: `${isUnmeasured ? 0 : Math.max(5, sig.riskScore)}%`,
                              }}
                            />
                          </div>
                          <p className="mt-3 leading-relaxed text-cl-ink-secondary">
                            {sig.evidence}
                          </p>
                        </div>
                        <div className="mt-3 rounded-xl border border-cl-border bg-cl-surface-subtle p-2.5 text-[11px] leading-relaxed text-cl-ink">
                          <span className="font-bold text-cl-accent">Fix: </span>
                          {sig.recommendation}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* TAB 2: PRE-PUBLISH FLIGHT CHECK */}
      {activeTab === 'prepublish' && (
        <div className="space-y-6">
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <h2 className="text-lg font-bold text-cl-ink">
              Pre-Publish Flight Check
            </h2>
            <p className="mt-1 text-xs text-cl-ink-secondary">
              Compare your draft title, thumbnail, duration, and script against your recent catalog before hitting Publish.
            </p>

            <form onSubmit={runPrePublish} className="mt-5 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="pp-channel"
                    className="block font-semibold text-cl-ink"
                  >
                    Your Channel
                  </label>
                  <input
                    id="pp-channel"
                    type="text"
                    required
                    value={ppChannel}
                    onChange={(e) => setPpChannel(e.target.value)}
                    placeholder="@YourHandle or URL…"
                    className="mt-1.5 h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="pp-title"
                    className="block font-semibold text-cl-ink"
                  >
                    Draft Video Title
                  </label>
                  <input
                    id="pp-title"
                    type="text"
                    required
                    value={ppTitle}
                    onChange={(e) => setPpTitle(e.target.value)}
                    placeholder="I Tested 5 Budget Cameras in Low Light — Here’s the Winner…"
                    className="mt-1.5 h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
                  />
                </div>
              </div>

              {/* Clean Light Drag-and-Drop Thumbnail Uploader */}
              <div>
                <span className="block font-semibold text-cl-ink">
                  Draft Thumbnail (PNG, WebP, or JPEG)
                </span>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPpDragActive(true);
                  }}
                  onDragLeave={() => setPpDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPpDragActive(false);
                    void handleThumbnailFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`mt-1.5 rounded-2xl border-2 border-dashed p-5 transition-colors ${
                    ppDragActive
                      ? 'border-cl-accent bg-cl-accent-soft/60'
                      : 'border-slate-300 bg-slate-50 hover:border-slate-400'
                  }`}
                >
                  <input
                    ref={thumbFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleThumbnailFile(e.target.files?.[0])}
                    className="sr-only"
                    id="clab-prepublish-thumb-upload"
                  />
                  {ppThumbBase64 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={ppThumbBase64}
                          alt="Uploaded draft thumbnail preview"
                          width={112}
                          height={64}
                          className="h-16 w-28 rounded-xl border border-cl-border object-cover"
                        />
                        <div>
                          <div className="font-semibold text-cl-ink">
                            {ppThumbFileName || 'Draft thumbnail'}
                          </div>
                          <div className="mt-0.5 text-[11px] font-medium text-cl-success">
                            Ready for visual overlap check
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={clearUploadedThumbnail}
                        className="inline-flex items-center gap-1 rounded-xl border border-cl-border bg-cl-surface px-3 py-1.5 text-xs font-semibold text-cl-danger hover:bg-cl-danger-soft"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  ) : (
                    <label
                      htmlFor="clab-prepublish-thumb-upload"
                      className="flex cursor-pointer flex-col items-center justify-center gap-1.5 py-2 text-center"
                    >
                      <ImagePlus className="h-6 w-6 text-cl-accent" aria-hidden="true" />
                      <span className="font-semibold text-cl-ink">
                        Drop your PNG, WebP, or JPEG thumbnail here, or click to upload
                      </span>
                      <span className="text-[11px] text-cl-ink-muted">
                        Checked privately against your recent uploads for visual repetition
                      </span>
                    </label>
                  )}
                </div>
                {ppThumbError && (
                  <p className="mt-1.5 text-[11px] font-medium text-cl-danger">
                    {ppThumbError}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="pp-thumb-url"
                    className="block font-semibold text-cl-ink"
                  >
                    Or Thumbnail Image URL (Optional)
                  </label>
                  <input
                    id="pp-thumb-url"
                    type="url"
                    value={ppThumbUrl}
                    onChange={(e) => setPpThumbUrl(e.target.value)}
                    placeholder="https://example.com/draft-thumbnail.jpg…"
                    className="mt-1.5 h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pp-duration"
                    className="block font-semibold text-cl-ink"
                  >
                    Planned Length (minutes)
                  </label>
                  <input
                    id="pp-duration"
                    type="number"
                    min="1"
                    max="600"
                    value={ppDurationMin}
                    onChange={(e) => setPpDurationMin(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm tabular-nums text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="pp-script"
                  className="block font-semibold text-cl-ink"
                >
                  Opening Hook or Draft Script (Optional)
                </label>
                <textarea
                  id="pp-script"
                  rows={4}
                  value={ppScript}
                  onChange={(e) => setPpScript(e.target.value)}
                  placeholder="Paste your first 60 seconds or full script to flag boilerplate openings and templated phrasing…"
                  className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-surface p-3 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
                />
              </div>

              <button
                type="submit"
                disabled={ppLoading || !ppChannel.trim() || !ppTitle.trim()}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-cl-accent px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover disabled:opacity-50"
              >
                {ppLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Running Flight Check…
                  </>
                ) : (
                  <>
                    <PlaneTakeoff className="h-4 w-4" aria-hidden="true" />
                    Run Flight Check
                  </>
                )}
              </button>
            </form>
          </section>

          {ppError && (
            <div
              role="alert"
              className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft px-4 py-3 text-xs text-cl-danger"
            >
              {ppError}
            </div>
          )}

          {ppResult && ppMeta && (
            <section
              className="space-y-5 rounded-3xl border border-cl-border bg-cl-surface p-6"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span
                    className={`rounded-full border px-3 py-0.5 text-xs font-bold ${ppMeta.cls}`}
                  >
                    {ppMeta.label}
                  </span>
                  <h3 className="mt-2 text-lg font-bold text-cl-ink">
                    {ppResult.draftTitle}
                  </h3>
                  <p className="text-xs text-cl-ink-secondary">
                    Compared against {ppResult.comparedVideosCount} recent uploads on{' '}
                    {ppResult.channel.title}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs font-medium text-cl-ink-secondary">
                    Flight Score
                  </div>
                  <div className={`text-3xl font-extrabold ${ppMeta.scoreCls}`}>
                    {ppResult.flightScore}/100
                  </div>
                </div>
              </div>

              {(ppResult.closestTitleMatch || ppResult.closestThumbnailMatch) && (
                <div className="grid gap-3 text-xs md:grid-cols-2">
                  {ppResult.closestTitleMatch && (
                    <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                      <div className="text-cl-ink-secondary">Closest Recent Title</div>
                      <div className="mt-1 font-semibold text-cl-ink">
                        {ppResult.closestTitleMatch.title}
                      </div>
                      <div className="mt-1 font-semibold tabular-nums text-cl-warning">
                        {Math.round(ppResult.closestTitleMatch.similarity * 100)}% word overlap
                      </div>
                    </div>
                  )}
                  {ppResult.closestThumbnailMatch && (
                    <div className="flex items-center gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                      <img
                        src={ppResult.closestThumbnailMatch.thumbnailUrl}
                        alt={ppResult.closestThumbnailMatch.title}
                        width={96}
                        height={56}
                        className="h-14 w-24 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <div className="text-cl-ink-secondary">
                          Closest Thumbnail Match
                        </div>
                        <div className="mt-0.5 line-clamp-1 font-semibold text-cl-ink">
                          {ppResult.closestThumbnailMatch.title}
                        </div>
                        <div className="mt-0.5 font-semibold tabular-nums text-cl-danger">
                          {Math.round(
                            ppResult.closestThumbnailMatch.similarity * 100,
                          )}
                          % visual similarity
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid gap-3 text-xs md:grid-cols-2 lg:grid-cols-3">
                {ppResult.checks.map((chk) => {
                  const isUnmeasured = chk.dataQuality === 'insufficient';
                  const badge = signalStatusMeta(chk.status, chk.dataQuality);
                  const Icon = badge.Icon;
                  return (
                    <div
                      key={chk.id}
                      className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-cl-ink">{chk.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                        >
                          <Icon className="h-3 w-3" aria-hidden="true" />
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-2 font-mono text-[11px] font-semibold tabular-nums text-cl-accent">
                        {isUnmeasured
                          ? `${chk.metricValue} · Not measured`
                          : `${chk.metricValue} · Risk ${chk.riskScore}/100`}
                      </div>
                      <p className="mt-2 text-cl-ink-secondary">{chk.evidence}</p>
                      <p className="mt-2 text-[11px] text-cl-ink">
                        <strong className="text-cl-accent">Fix: </strong>
                        {chk.recommendation}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: PORTFOLIO MONITOR */}
      {activeTab === 'portfolio' && (
        <div className="space-y-6">
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-cl-ink">
                  Multi-Channel Portfolio Monitor
                </h2>
                <p className="mt-1 text-xs text-cl-ink-secondary">
                  Track all your channels in one view and spot rising repetition risk before it affects monetization.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAuditAllPortfolio}
                disabled={portfolioLoading || portfolioChannels.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover disabled:opacity-50"
              >
                {portfolioLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {portfolioLoading && portfolioProgress
                  ? `Audited ${portfolioProgress.completed} / ${portfolioProgress.total}…`
                  : `Audit All Channels (${portfolioChannels.length})`}
              </button>
            </div>

            {portfolioLoading && portfolioProgress && (
              <div className="mt-4 rounded-xl border border-cl-accent/25 bg-cl-accent-soft px-3.5 py-2.5 text-xs font-medium text-cl-accent-ink">
                Audited {portfolioProgress.completed} of {portfolioProgress.total} channels…
              </div>
            )}

            <form
              onSubmit={handleAddPortfolioChannel}
              className="mt-4 flex flex-col gap-2 text-xs sm:flex-row"
            >
              <input
                type="text"
                aria-label="Channel to add to portfolio"
                value={portfolioInput}
                onChange={(e) => setPortfolioInput(e.target.value)}
                placeholder="Add channel @handle, URL, or UC… ID…"
                className="h-10 flex-1 rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={portfolioLoading || !portfolioInput.trim()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 font-semibold text-cl-ink transition-colors hover:bg-cl-surface-subtle disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Channel
              </button>
            </form>
          </section>

          {portfolioError && (
            <div
              role="alert"
              className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft px-4 py-3 text-xs text-cl-danger"
            >
              {portfolioError}
            </div>
          )}

          {batchSummary && (
            <div className="grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
              <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                <div className="text-cl-ink-secondary">Audited</div>
                <div className="mt-1 text-xl font-bold text-cl-ink">
                  {batchSummary.auditedCount}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                <div className="text-cl-ink-secondary">Avg Safety Score</div>
                <div className="mt-1 text-xl font-bold text-cl-accent">
                  {Math.max(0, 100 - batchSummary.avgRiskScore)}/100
                </div>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                <div className="text-rose-800/80">Needs Attention</div>
                <div className="mt-1 text-xl font-bold text-rose-700">
                  {batchSummary.highRiskChannelsCount}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                <div className="text-cl-ink-secondary">Skipped</div>
                <div className="mt-1 text-xl font-bold text-cl-ink-secondary">
                  {batchSummary.failedCount}
                </div>
              </div>
            </div>
          )}

          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            {portfolioChannels.length === 0 ? (
              <div className="py-8 text-center text-xs text-cl-ink-muted">
                No channels in your portfolio yet. Add channels above to audit and track safety changes over time.
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                {portfolioChannels.map((ch) => {
                  const vMeta = ch.lastVerdict
                    ? getTrafficLightMeta(ch.lastVerdict)
                    : null;
                  const safetyScore =
                    ch.lastRiskScore !== null
                      ? Math.max(0, 100 - ch.lastRiskScore)
                      : null;
                  return (
                    <div
                      key={ch.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
                    >
                      <div className="flex items-center gap-3">
                        {ch.avatarUrl ? (
                          <img
                            src={ch.avatarUrl}
                            alt={ch.channelTitle}
                            width={40}
                            height={40}
                            className="h-10 w-10 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cl-accent-soft font-bold text-cl-accent-ink">
                            {ch.channelTitle.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-cl-ink">
                            {ch.channelTitle}
                          </div>
                          <div className="text-[11px] text-cl-ink-muted">
                            {ch.channelHandle || ch.channelId} ·{' '}
                            {ch.lastAuditedAt
                              ? `Checked ${formatRelativeAge(ch.lastAuditedAt)}`
                              : 'Not checked yet'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {safetyScore !== null && (
                          <span className="font-mono text-sm font-bold tabular-nums text-cl-ink">
                            {safetyScore}/100
                          </span>
                        )}
                        {ch.riskDelta !== null && ch.riskDelta !== 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                              ch.riskDelta > 0
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {ch.riskDelta > 0
                              ? `Risk +${ch.riskDelta}%`
                              : `Risk ${ch.riskDelta}%`}
                          </span>
                        )}
                        {vMeta && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${vMeta.pillClass}`}
                          >
                            {vMeta.label}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setInput(ch.channelHandle || ch.channelId);
                            setActiveTab('audit');
                            runAudit(ch.channelHandle || ch.channelId, false, false);
                          }}
                          className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] font-semibold text-cl-accent hover:bg-cl-accent-soft"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePortfolioChannel(ch.channelId)}
                          aria-label={`Remove ${ch.channelTitle} from portfolio`}
                          className="rounded-lg p-1.5 text-cl-ink-muted hover:text-cl-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function YppShieldPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading YPP Safety Check…
        </div>
      }
    >
      <YppShieldInner />
    </Suspense>
  );
}
