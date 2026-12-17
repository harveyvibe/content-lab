'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderKanban,
  ImagePlus,
  Loader2,
  PlaneTakeoff,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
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
  type DemonetizationVerdict,
  type PortfolioAuditBatchResult,
  type PortfolioChannelRecord,
  type PrePublishFlightResult,
  type RiskLevel,
} from '@content-lab/core/client';
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
  useCloudMode,
} from '@/components/PaywallModal';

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
    throw new Error('Please upload a PNG, JPEG, or WebP image file.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image file must be 20 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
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
      throw new Error('Browser canvas 2D context is unavailable.');
    }
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function verdictBadgeMeta(verdict: DemonetizationVerdict) {
  switch (verdict) {
    case 'critical_risk':
      return {
        label: 'Critical Risk',
        cls: 'border-rose-500/50 bg-rose-500/20 text-rose-200',
        ring: '#f43f5e',
      };
    case 'high_risk':
      return {
        label: 'High Risk',
        cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        ring: '#fb7185',
      };
    case 'moderate_risk':
      return {
        label: 'Moderate Risk',
        cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
        ring: '#f59e0b',
      };
    case 'low_risk':
    default:
      return {
        label: 'Low Risk (Safe)',
        cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
        ring: '#10b981',
      };
  }
}

function signalStatusBadge(status: RiskLevel) {
  if (status === 'high_risk') {
    return {
      label: 'Red Flag',
      cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
      bar: 'bg-rose-500',
      Icon: XCircle,
    };
  }
  if (status === 'warning') {
    return {
      label: 'Warning',
      cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
      bar: 'bg-amber-500',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Safe',
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    bar: 'bg-emerald-500',
    Icon: CheckCircle2,
  };
}

function flightVerdictMeta(verdict: PrePublishFlightResult['verdict']) {
  switch (verdict) {
    case 'clear_for_takeoff':
      return {
        label: 'Clear for Takeoff',
        cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
        color: '#10b981',
      };
    case 'hold_high_risk':
      return {
        label: 'Hold — High Risk',
        cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        color: '#f43f5e',
      };
    case 'caution_revise':
    default:
      return {
        label: 'Caution — Revise Draft',
        cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
        color: '#f59e0b',
      };
  }
}

function DemonetizationAuditInner() {
  const cloudMode = useCloudMode();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [activeTab, setActiveTab] = useState<'audit' | 'prepublish' | 'portfolio'>(
    'audit',
  );

  // Tab 1: 9-Signal Channel Audit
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

  // Tab 3: Batch Portfolio Monitor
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
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Demonetization risk check failed');
      }
      dispatchQuotaRefresh();
      setResult(json as DemonetizationAuditResult);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Demonetization risk check failed';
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
      setError(
        'This audit does not have a server auditRunId. Please re-run the risk audit to share.',
      );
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
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to publish report');
      }
      setSharedSlug(json.slug);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to publish shareable report',
      );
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
    } catch (err) {
      setPpThumbError(
        err instanceof Error ? err.message : 'Failed to process thumbnail image',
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
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Pre-publish check failed');
      }
      dispatchQuotaRefresh();
      setPpResult(json as PrePublishFlightResult);
    } catch (err) {
      setPpError(
        err instanceof Error ? err.message : 'Pre-publish check failed',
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
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to add channel');
      }
      setPortfolioChannels(json.channels ?? []);
      setPortfolioInput('');
    } catch (err) {
      setPortfolioError(
        err instanceof Error ? err.message : 'Failed to add channel',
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
          notifyPaywallFromResponse(res.status, json);
          throw new Error(json.error || 'Batch audit failed');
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
    } catch (err) {
      setPortfolioError(
        err instanceof Error ? err.message : 'Batch audit failed',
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
      notifyPaywallFromResponse(res.status, json);
      setPortfolioError(json.error || 'Failed to remove channel');
      return;
    }
    if (Array.isArray(json.channels)) {
      setPortfolioChannels(json.channels);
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

  const verdictMeta = result ? verdictBadgeMeta(result.verdict) : null;
  const ppMeta = ppResult ? flightVerdictMeta(ppResult.verdict) : null;

  return (
    <div className="space-y-6">
      {/* YPP Shield Pro Header & Mode Switcher */}
      <section className="relative overflow-hidden rounded-3xl border border-[#232329] bg-gradient-to-br from-[#161118] via-[#111115] to-[#0b0b0f] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-rose-600/10 blur-3xl" />
        <div className="relative max-w-4xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            YPP Shield Pro — Inauthentic &amp; AI-Slop Monetization Compliance
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Channel Demonetization Shield &amp; Pre-Publish Check
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            Protect YouTube Partner Program revenue across 9 empirical signals, test draft uploads before hitting Publish, and monitor entire faceless or agency channel portfolios.
          </p>

          {/* 3-Tab Switcher */}
          <div className="mt-5 inline-flex flex-wrap gap-1 rounded-2xl border border-[#232329] bg-zinc-950/80 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'audit'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              9-Signal Channel Audit
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('prepublish')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'prepublish'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <PlaneTakeoff className="h-3.5 w-3.5" />
              Pre-Publish Flight Check
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('portfolio')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === 'portfolio'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              Batch Portfolio Monitor ({portfolioChannels.length})
            </button>
          </div>
        </div>
      </section>

      {/* TAB 1: 9-SIGNAL AUDIT */}
      {activeTab === 'audit' && (
        <>
          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAudit(undefined, false, false);
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Enter @handle, YouTube channel URL, or UC... ID..."
                  className="w-full rounded-2xl border border-[#2a2a33] bg-zinc-950/90 py-3 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Auditing 9 Signals...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Run Risk Audit
                  </>
                )}
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-zinc-500">Test a channel:</span>
              {SAMPLE_CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    setInput(ch);
                    runAudit(ch, false, false);
                  }}
                  className="rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-300 hover:border-indigo-500/40 hover:text-indigo-200"
                >
                  {ch}
                </button>
              ))}
            </div>
          </section>

          {error && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-3 rounded-2xl border border-[#232329] bg-[#111115] p-8 text-sm text-indigo-300">
              <Loader2 className="h-5 w-5 animate-spin" />
              Sampling recent videos, computing thumbnail dHash + color histograms, inspecting transcript hooks &amp; calculating 9-signal risk...
            </div>
          )}

          {!loading && result && verdictMeta && (
            <>
              <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    {result.channel.avatarUrl ? (
                      <img
                        src={result.channel.avatarUrl}
                        alt={result.channel.title}
                        className="h-14 w-14 rounded-2xl border border-zinc-800 object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600/20 text-lg font-bold text-indigo-300">
                        {result.channel.title.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/channel?q=${encodeURIComponent(result.channel.handle || result.channel.id)}`}
                          className="text-lg font-bold text-zinc-50 hover:text-indigo-300"
                        >
                          {result.channel.title}
                        </Link>
                        <span
                          className={`rounded-full border px-3 py-0.5 text-xs font-bold ${verdictMeta.cls}`}
                        >
                          {verdictMeta.label}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-zinc-400">
                        {formatCompactNumber(result.channel.subscriberCount)} subs ·
                        Audited {result.sampledVideosCount} videos,{' '}
                        {result.sampledThumbnailsCount} thumbnails,{' '}
                        {result.sampledTranscriptsCount} transcripts
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                        Overall Risk Score
                      </div>
                      <div
                        className="text-3xl font-extrabold"
                        style={{ color: verdictMeta.ring }}
                      >
                        {result.overallRiskScore}%
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleShareReport}
                      disabled={sharing}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-100 hover:border-indigo-500/50 disabled:opacity-50"
                    >
                      {sharing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Share2 className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      Share Public Report
                    </button>
                    <button
                      type="button"
                      onClick={() => runAudit(result.channel.id, true, false)}
                      disabled={aiLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {aiLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiLoading ? 'Reviewing...' : 'Deep AI Review (BYOK)'}
                    </button>
                  </div>
                </div>

                {sharedSlug && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                    <div className="text-emerald-200">
                      Shareable report published:{' '}
                      <code className="font-mono text-emerald-100">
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
                            setTimeout(() => setCopiedReport(false), 1500);
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-zinc-950 px-2.5 py-1 text-emerald-200"
                      >
                        {copiedReport ? (
                          <>
                            <Check className="h-3 w-3" /> Copied URL
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy Link
                          </>
                        )}
                      </button>
                      <Link
                        href={`/audit/${sharedSlug}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                      >
                        Open Report <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3.5">
                    <div className="text-zinc-400">Red Flags</div>
                    <div className="mt-1 text-xl font-bold text-rose-300">
                      {result.redFlagCount} / 9
                    </div>
                  </div>
                  <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3.5">
                    <div className="text-zinc-400">Warnings</div>
                    <div className="mt-1 text-xl font-bold text-amber-300">
                      {result.warningCount} / 9
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                    <div className="text-zinc-400">Safe Signals</div>
                    <div className="mt-1 text-xl font-bold text-emerald-300">
                      {result.safeCount} / 9
                    </div>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                    <div className="text-zinc-400">Thumb Visual Similarity</div>
                    <div className="mt-1 text-xl font-bold text-zinc-100">
                      {result.thumbnailSimilarityAvg !== null
                        ? `${Math.round(result.thumbnailSimilarityAvg * 100)}%`
                        : 'N/A'}
                    </div>
                  </div>
                </div>

                <p className="mt-4 text-[11px] text-zinc-500">
                  {result.disclaimer}
                </p>
              </section>

              {aiError && (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
                  {aiError}{' '}
                  <Link
                    href={cloudMode ? '/console' : '/settings'}
                    className="font-semibold underline"
                  >
                    {cloudMode ? 'Open BYOK Vault' : 'Open Settings'}
                  </Link>
                </div>
              )}

              {result.aiDeepReview && (
                <section className="space-y-3 rounded-3xl border border-indigo-500/40 bg-indigo-950/15 p-6 text-xs">
                  <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
                    <Sparkles className="h-4 w-4 text-indigo-400" />
                    YPP Reviewer Perspective (BYOK AI)
                  </div>
                  <p className="text-sm leading-relaxed text-zinc-100">
                    {result.aiDeepReview.reviewerPerspective}
                  </p>
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-xl border border-rose-500/20 bg-zinc-950/70 p-3">
                      <div className="font-semibold text-rose-300">
                        Top Triggers
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
                        {result.aiDeepReview.topTriggers.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-emerald-500/20 bg-zinc-950/70 p-3">
                      <div className="font-semibold text-emerald-300">
                        Channel Strengths
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
                        {result.aiDeepReview.channelStrengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-indigo-500/20 bg-zinc-950/70 p-3">
                      <div className="font-semibold text-indigo-300">
                        30-Day Action Plan
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
                        {result.aiDeepReview.thirtyDayActionPlan.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
              )}

              {result.thumbnailSamples.length > 0 && (
                <section className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Recent Thumbnail Visual Consistency Strip
                  </h2>
                  <p className="mb-3 text-xs text-zinc-400">
                    Inspect visually side-by-side: identical colors, layouts, or repeated faces trigger algorithmic repetitive-content flags.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {result.thumbnailSamples.map((thumb) => (
                      <Link
                        key={thumb.videoId}
                        href={`/video/${thumb.videoId}`}
                        className="group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
                        title={thumb.title}
                      >
                        <div className="aspect-video overflow-hidden">
                          <img
                            src={thumb.thumbnailUrl}
                            alt={thumb.title}
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-3">
                <h2 className="text-base font-semibold text-zinc-100">
                  9-Signal Breakdown
                </h2>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {result.signals.map((sig) => {
                    const badge = signalStatusBadge(sig.status);
                    const StatusIcon = badge.Icon;
                    return (
                      <div
                        key={sig.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#232329] bg-[#111115] p-4 text-xs"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-zinc-100">
                              {sig.name}
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              <StatusIcon className="h-3 w-3" />
                              {badge.label}
                            </span>
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-400">
                            <span className="font-medium text-zinc-200">
                              {sig.metricValue}
                            </span>
                            <span>Risk {sig.riskScore}/100</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className={`h-full rounded-full ${badge.bar}`}
                              style={{ width: `${Math.max(5, sig.riskScore)}%` }}
                            />
                          </div>
                          <p className="mt-3 leading-relaxed text-zinc-400">
                            {sig.evidence}
                          </p>
                        </div>
                        <div className="mt-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-2.5 text-[11px] leading-relaxed text-zinc-300">
                          <span className="font-semibold text-indigo-300">
                            Fix:{' '}
                          </span>
                          {sig.recommendation}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
                <h2 className="text-base font-semibold text-zinc-100">
                  Top 5 Protective Moves to Keep Monetization Safe
                </h2>
                <div className="mt-4 space-y-2.5">
                  {result.protectiveMoves.map((move) => (
                    <div
                      key={move.priority}
                      className="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4 text-xs"
                    >
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600/25 font-bold text-indigo-300 ring-1 ring-indigo-500/40">
                        {move.priority}
                      </div>
                      <div>
                        <div className="font-semibold text-zinc-100">
                          {move.title}
                        </div>
                        <p className="mt-1 leading-relaxed text-zinc-400">
                          {move.action}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* TAB 2: PRE-PUBLISH FLIGHT CHECK */}
      {activeTab === 'prepublish' && (
        <div className="space-y-6">
          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <h2 className="text-base font-bold text-zinc-100">
              Pre-Publish YPP Flight Check
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Test your next video&apos;s title, thumbnail, script, and duration against your channel&apos;s recent catalog before publishing.
            </p>

            <form onSubmit={runPrePublish} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-medium text-zinc-300">
                    Channel (@handle or UC... ID)
                  </label>
                  <input
                    type="text"
                    value={ppChannel}
                    onChange={(e) => setPpChannel(e.target.value)}
                    placeholder="@Fireship"
                    className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-zinc-300">
                    Draft Video Title
                  </label>
                  <input
                    type="text"
                    value={ppTitle}
                    onChange={(e) => setPpTitle(e.target.value)}
                    placeholder="I Tested 7 Self-Hosted MCP Tools for 30 Days..."
                    className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-medium text-zinc-300">
                    Upload Draft Thumbnail (PNG, WebP, or JPEG — normalized in browser)
                  </label>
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
                    className={`mt-1.5 rounded-2xl border border-dashed p-4 transition ${
                      ppDragActive
                        ? 'border-indigo-400 bg-indigo-500/10'
                        : 'border-zinc-700 bg-zinc-950/70 hover:border-zinc-600'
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
                            className="h-16 w-28 rounded-xl border border-zinc-800 object-cover"
                          />
                          <div>
                            <div className="font-semibold text-zinc-100">
                              {ppThumbFileName || 'Uploaded draft thumbnail'}
                            </div>
                            <div className="mt-0.5 text-[11px] text-emerald-300">
                              Ready (JPEG normalized ≤ 320×180)
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={clearUploadedThumbnail}
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-rose-300 hover:border-rose-500/40"
                        >
                          <X className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      </div>
                    ) : (
                      <label
                        htmlFor="clab-prepublish-thumb-upload"
                        className="flex cursor-pointer flex-col items-center justify-center gap-1.5 py-2 text-center"
                      >
                        <ImagePlus className="h-5 w-5 text-indigo-400" />
                        <span className="font-medium text-zinc-200">
                          Drop a PNG, WebP, or JPEG thumbnail here, or click to browse
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Resized locally in your browser before visual similarity comparison
                        </span>
                      </label>
                    )}
                  </div>
                  {ppThumbError && (
                    <p className="mt-1.5 text-[11px] text-rose-300">
                      {ppThumbError}
                    </p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-zinc-300">
                      Or Draft Thumbnail JPEG URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={ppThumbUrl}
                      onChange={(e) => setPpThumbUrl(e.target.value)}
                      placeholder="https://example.com/draft-thumb.jpg"
                      className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-300">
                      Planned Duration (minutes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="600"
                      value={ppDurationMin}
                      onChange={(e) => setPpDurationMin(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-zinc-300">
                  Draft Script / First 60s Hook (Optional)
                </label>
                <textarea
                  rows={4}
                  value={ppScript}
                  onChange={(e) => setPpScript(e.target.value)}
                  placeholder="Paste your opening hook or full script to audit for boilerplate intros, AI clichés, and opinion density..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={ppLoading || !ppChannel.trim() || !ppTitle.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {ppLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Running Pre-Publish Flight Check...
                  </>
                ) : (
                  <>
                    <PlaneTakeoff className="h-4 w-4" />
                    Run Flight Check
                  </>
                )}
              </button>
            </form>
          </section>

          {ppError && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              {ppError}
            </div>
          )}

          {ppResult && ppMeta && (
            <section className="space-y-5 rounded-3xl border border-[#232329] bg-[#111115] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span
                    className={`rounded-full border px-3 py-0.5 text-xs font-bold ${ppMeta.cls}`}
                  >
                    {ppMeta.label}
                  </span>
                  <h3 className="mt-2 text-lg font-bold text-zinc-50">
                    {ppResult.draftTitle}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Compared against {ppResult.comparedVideosCount} recent uploads on{' '}
                    {ppResult.channel.title}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                    Flight Score
                  </div>
                  <div
                    className="text-3xl font-extrabold"
                    style={{ color: ppMeta.color }}
                  >
                    {ppResult.flightScore}/100
                  </div>
                </div>
              </div>

              {(ppResult.closestTitleMatch || ppResult.closestThumbnailMatch) && (
                <div className="grid gap-3 md:grid-cols-2 text-xs">
                  {ppResult.closestTitleMatch && (
                    <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
                      <div className="text-zinc-400">Closest Recent Title</div>
                      <div className="mt-1 font-semibold text-zinc-100">
                        {ppResult.closestTitleMatch.title}
                      </div>
                      <div className="mt-1 text-amber-300">
                        {Math.round(ppResult.closestTitleMatch.similarity * 100)}
                        % token overlap
                      </div>
                    </div>
                  )}
                  {ppResult.closestThumbnailMatch && (
                    <div className="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3">
                      <img
                        src={ppResult.closestThumbnailMatch.thumbnailUrl}
                        alt={ppResult.closestThumbnailMatch.title}
                        className="h-14 w-24 rounded-lg object-cover"
                      />
                      <div>
                        <div className="text-zinc-400">
                          Closest Thumbnail Match
                        </div>
                        <div className="mt-0.5 font-semibold text-zinc-100 line-clamp-1">
                          {ppResult.closestThumbnailMatch.title}
                        </div>
                        <div className="mt-0.5 text-rose-300">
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

              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
                {ppResult.checks.map((chk) => {
                  const badge = signalStatusBadge(chk.status);
                  const Icon = badge.Icon;
                  return (
                    <div
                      key={chk.id}
                      className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-zinc-100">
                          {chk.name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                        >
                          <Icon className="h-3 w-3" /> {badge.label}
                        </span>
                      </div>
                      <div className="mt-2 font-mono text-[11px] text-indigo-300">
                        {chk.metricValue} (risk {chk.riskScore}/100)
                      </div>
                      <p className="mt-2 text-zinc-400">{chk.evidence}</p>
                      <p className="mt-2 text-[11px] text-zinc-300">
                        <strong className="text-indigo-300">Action: </strong>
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

      {/* TAB 3: BATCH PORTFOLIO MONITOR */}
      {activeTab === 'portfolio' && (
        <div className="space-y-6">
          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-zinc-100">
                  Agency &amp; Faceless Fleet Portfolio Monitor
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Track multiple YouTube channels together and detect rising repetitive-content risk deltas across weekly snapshots.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAuditAllPortfolio}
                disabled={portfolioLoading || portfolioChannels.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {portfolioLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {portfolioLoading && portfolioProgress
                  ? `Audited ${portfolioProgress.completed} / ${portfolioProgress.total} channels...`
                  : `Audit All Channels (${portfolioChannels.length})`}
              </button>
            </div>

            {portfolioLoading && portfolioProgress && (
              <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
                Audited {portfolioProgress.completed} / {portfolioProgress.total} channels (running in batches of 2)...
              </div>
            )}

            <form
              onSubmit={handleAddPortfolioChannel}
              className="mt-4 flex flex-col gap-2 sm:flex-row text-xs"
            >
              <input
                type="text"
                value={portfolioInput}
                onChange={(e) => setPortfolioInput(e.target.value)}
                placeholder="Add channel @handle, URL, or UC... ID to portfolio..."
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={portfolioLoading || !portfolioInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 font-semibold text-zinc-100 hover:border-indigo-500/50 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add Channel
              </button>
            </form>
          </section>

          {portfolioError && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              {portfolioError}
            </div>
          )}

          {batchSummary && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-2xl border border-[#232329] bg-[#111115] p-4">
                <div className="text-zinc-400">Audited</div>
                <div className="mt-1 text-xl font-bold text-zinc-100">
                  {batchSummary.auditedCount}
                </div>
              </div>
              <div className="rounded-2xl border border-[#232329] bg-[#111115] p-4">
                <div className="text-zinc-400">Portfolio Avg Risk</div>
                <div className="mt-1 text-xl font-bold text-indigo-300">
                  {batchSummary.avgRiskScore}%
                </div>
              </div>
              <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4">
                <div className="text-zinc-400">High / Critical Risk</div>
                <div className="mt-1 text-xl font-bold text-rose-300">
                  {batchSummary.highRiskChannelsCount}
                </div>
              </div>
              <div className="rounded-2xl border border-[#232329] bg-[#111115] p-4">
                <div className="text-zinc-400">Failed Lookups</div>
                <div className="mt-1 text-xl font-bold text-zinc-300">
                  {batchSummary.failedCount}
                </div>
              </div>
            </div>
          )}

          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            {portfolioChannels.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                No channels in your portfolio yet. Add channels above to audit and monitor risk deltas together.
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                {portfolioChannels.map((ch) => {
                  const vMeta = ch.lastVerdict
                    ? verdictBadgeMeta(ch.lastVerdict)
                    : null;
                  return (
                    <div
                      key={ch.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4"
                    >
                      <div className="flex items-center gap-3">
                        {ch.avatarUrl ? (
                          <img
                            src={ch.avatarUrl}
                            alt={ch.channelTitle}
                            className="h-10 w-10 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 font-bold text-indigo-300">
                            {ch.channelTitle.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-zinc-100">
                            {ch.channelTitle}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {ch.channelHandle || ch.channelId} ·{' '}
                            {ch.lastAuditedAt
                              ? `Audited ${formatRelativeAge(ch.lastAuditedAt)}`
                              : 'Not audited yet'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        {ch.lastRiskScore !== null && (
                          <span className="font-mono text-sm font-bold text-zinc-100">
                            {ch.lastRiskScore}%
                          </span>
                        )}
                        {ch.riskDelta !== null && ch.riskDelta !== 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              ch.riskDelta > 0
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {ch.riskDelta > 0 ? `+${ch.riskDelta}` : ch.riskDelta}%
                          </span>
                        )}
                        {vMeta && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${vMeta.cls}`}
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
                          className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-indigo-300 hover:border-indigo-500/40"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleRemovePortfolioChannel(ch.channelId)
                          }
                          className="text-rose-400 hover:text-rose-300"
                          title="Remove from portfolio"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

export default function DemonetizationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading YPP Shield Pro...
        </div>
      }
    >
      <DemonetizationAuditInner />
    </Suspense>
  );
}
