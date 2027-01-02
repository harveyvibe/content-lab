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
  HelpCircle,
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
  Badge,
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from '@content-lab/ui';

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
        cls: 'border-cl-danger/50 bg-cl-danger-soft text-cl-danger',
        ring: '#f43f5e',
      };
    case 'high_risk':
      return {
        label: 'High Risk',
        cls: 'border-cl-danger/40 bg-cl-danger-soft text-cl-danger',
        ring: '#fb7185',
      };
    case 'moderate_risk':
      return {
        label: 'Moderate Risk',
        cls: 'border-cl-warning/40 bg-cl-warning-soft text-cl-warning',
        ring: '#f59e0b',
      };
    case 'low_risk':
    default:
      return {
        label: 'Low Risk (Safe)',
        cls: 'border-cl-success/40 bg-cl-success-soft text-cl-success',
        ring: '#10b981',
      };
  }
}

function signalStatusBadge(status: RiskLevel, dataQuality?: string) {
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
      label: 'Red Flag',
      cls: 'border-cl-danger/40 bg-cl-danger-soft text-cl-danger',
      bar: 'bg-rose-500',
      Icon: XCircle,
    };
  }
  if (status === 'warning') {
    return {
      label: 'Warning',
      cls: 'border-cl-warning/40 bg-cl-warning-soft text-cl-warning',
      bar: 'bg-amber-500',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Safe',
    cls: 'border-cl-success/40 bg-cl-success-soft text-cl-success',
    bar: 'bg-emerald-500',
    Icon: CheckCircle2,
  };
}

function flightVerdictMeta(verdict: PrePublishFlightResult['verdict']) {
  switch (verdict) {
    case 'clear_for_takeoff':
      return {
        label: 'Clear for Takeoff',
        cls: 'border-cl-success/40 bg-cl-success-soft text-cl-success',
        color: '#10b981',
      };
    case 'hold_high_risk':
      return {
        label: 'Hold — High Risk',
        cls: 'border-cl-danger/40 bg-cl-danger-soft text-cl-danger',
        color: '#f43f5e',
      };
    case 'caution_revise':
    default:
      return {
        label: 'Caution — Revise Draft',
        cls: 'border-cl-warning/40 bg-cl-warning-soft text-cl-warning',
        color: '#f59e0b',
      };
  }
}

function DemonetizationAuditInner() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [activeTab, setActiveTab] = useState<string>('audit');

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
        throw new Error(json.error || 'Demonetization risk check failed');
      }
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
        throw new Error(json.error || 'Failed to publish report');
      }
      setSharedSlug(json.slug);
      toast.success('Published shareable report');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to publish shareable report',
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
        err instanceof Error
          ? err.message
          : 'Failed to process thumbnail image',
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
        throw new Error(json.error || 'Pre-publish check failed');
      }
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
        throw new Error(json.error || 'Failed to add channel');
      }
      setPortfolioChannels(json.channels ?? []);
      setPortfolioInput('');
      toast.success('Added channel to Portfolio Monitor');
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
      toast.success(`Audited ${totalAudited} portfolio channel(s)`);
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
      setPortfolioError(json.error || 'Failed to remove channel');
      return;
    }
    if (Array.isArray(json.channels)) {
      setPortfolioChannels(json.channels);
      toast.success('Removed channel from portfolio');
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
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
      {/* YPP Shield Header & Mode Switcher */}
      <section className="relative overflow-hidden rounded-3xl border border-cl-border bg-gradient-to-br from-cl-surface-subtle via-cl-surface to-cl-canvas p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-cl-danger/10 blur-3xl" />
        <div className="relative max-w-4xl">
          <Badge variant="danger" className="rounded-full px-3 py-1">
            <ShieldAlert className="h-3.5 w-3.5" />
            YPP Shield — Inauthentic &amp; Repetitive Content Compliance
          </Badge>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
            Channel Demonetization Shield &amp; Pre-Publish Check
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-cl-ink-secondary">
            Audit YouTube Partner Program compliance across 9 empirical signals, test draft titles/thumbnails/scripts before hitting Publish, and monitor entire channel portfolios locally.
          </p>

          <TabsList className="mt-5">
            <TabsTrigger value="audit">
              <ShieldCheck className="h-3.5 w-3.5" />
              9-Signal Channel Audit
            </TabsTrigger>
            <TabsTrigger value="prepublish">
              <PlaneTakeoff className="h-3.5 w-3.5" />
              Pre-Publish Flight Check
            </TabsTrigger>
            <TabsTrigger value="portfolio">
              <FolderKanban className="h-3.5 w-3.5" />
              Batch Portfolio Monitor ({portfolioChannels.length})
            </TabsTrigger>
          </TabsList>
        </div>
      </section>

      {/* TAB 1: 9-SIGNAL AUDIT */}
      <TabsContent value="audit" className="mt-0 space-y-6">
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAudit(undefined, false, false);
            }}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted" />
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Enter @handle, YouTube channel URL, or UC... ID..."
                className="w-full rounded-2xl border border-cl-border-strong bg-cl-canvas py-3 pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
              />
            </div>
            <Button
              type="submit"
              size="lg"
              disabled={loading || !input.trim()}
              className="rounded-2xl px-6"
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
            </Button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-cl-ink-muted">
              Test a channel:
            </span>
            {SAMPLE_CHANNELS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => {
                  setInput(ch);
                  runAudit(ch, false, false);
                }}
                className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 font-mono text-xs text-cl-ink-secondary hover:border-cl-accent/50 hover:text-cl-accent-ink"
              >
                {ch}
              </button>
            ))}
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-cl-danger/40 bg-cl-danger-soft p-4 text-sm text-cl-danger">
            {error}
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-3 rounded-2xl border border-cl-border bg-cl-surface p-8 text-sm text-cl-accent-ink">
            <Loader2 className="h-5 w-5 animate-spin" />
            Sampling recent videos, computing thumbnail dHash + color histograms, inspecting transcript hooks &amp; calculating 9-signal risk...
          </div>
        )}

        {!loading && result && verdictMeta && (
          <>
            <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {result.channel.avatarUrl ? (
                    <img
                      src={result.channel.avatarUrl}
                      alt={result.channel.title}
                      className="h-14 w-14 rounded-2xl border border-cl-border object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cl-accent-soft text-lg font-bold text-cl-accent-ink">
                      {result.channel.title.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/channel?q=${encodeURIComponent(result.channel.handle || result.channel.id)}`}
                        className="text-lg font-bold text-cl-ink hover:text-cl-accent-ink"
                      >
                        {result.channel.title}
                      </Link>
                      <span
                        className={`rounded-full border px-3 py-0.5 text-xs font-bold ${verdictMeta.cls}`}
                      >
                        {verdictMeta.label}
                      </span>
                    </div>
                    <div className="mt-1 text-xs tabular-nums text-cl-ink-secondary">
                      {formatCompactNumber(result.channel.subscriberCount)} subs
                      · Audited {result.sampledVideosCount} videos,{' '}
                      {result.sampledThumbnailsCount} thumbnails,{' '}
                      {result.sampledTranscriptsCount} transcripts
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-right tabular-nums">
                    <div className="text-[11px] uppercase tracking-wider text-cl-ink-secondary">
                      Overall Risk Score
                    </div>
                    <div
                      className="text-3xl font-extrabold"
                      style={{ color: verdictMeta.ring }}
                    >
                      {result.overallRiskScore}%
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={handleShareReport}
                    disabled={sharing}
                  >
                    {sharing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5 text-cl-success" />
                    )}
                    Share Report
                  </Button>
                  <Button
                    onClick={() => runAudit(result.channel.id, true, false)}
                    disabled={aiLoading}
                  >
                    {aiLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiLoading ? 'Reviewing...' : 'Deep AI Review (BYOK)'}
                  </Button>
                </div>
              </div>

              {sharedSlug && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cl-success/40 bg-cl-success-soft p-3 text-xs">
                  <div className="text-cl-success">
                    Shareable report published:{' '}
                    <code className="font-mono text-cl-ink">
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
                          toast.success('Copied shareable audit link');
                          setTimeout(() => setCopiedReport(false), 1500);
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-cl-success/40 bg-cl-canvas px-2.5 py-1 text-cl-success"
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

              <div className="mt-5 grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
                <div className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft p-3.5">
                  <div className="text-cl-ink-secondary">Red Flags</div>
                  <div className="mt-1 text-xl font-bold text-cl-danger">
                    {result.redFlagCount} / 9
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-warning/25 bg-cl-warning-soft p-3.5">
                  <div className="text-cl-ink-secondary">Warnings</div>
                  <div className="mt-1 text-xl font-bold text-cl-warning">
                    {result.warningCount} / 9
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-success/25 bg-cl-success-soft p-3.5">
                  <div className="text-cl-ink-secondary">Safe Signals</div>
                  <div className="mt-1 text-xl font-bold text-cl-success">
                    {result.safeCount} / 9
                  </div>
                </div>
                <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
                  <div className="text-cl-ink-secondary">
                    Thumb Visual Similarity
                  </div>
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
              <div className="rounded-2xl border border-cl-warning/40 bg-cl-warning-soft p-4 text-xs text-cl-warning">
                {aiError}{' '}
                <Link href="/settings" className="font-semibold underline">
                  Open BYOK &amp; Ollama Settings
                </Link>
              </div>
            )}

            {result.aiDeepReview && (
              <section className="space-y-3 rounded-3xl border border-cl-accent/40 bg-cl-accent-soft p-6 text-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-cl-accent-ink">
                  <Sparkles className="h-4 w-4 text-cl-accent" />
                  YPP Reviewer Perspective (BYOK AI)
                </div>
                <p className="text-sm leading-relaxed text-cl-ink">
                  {result.aiDeepReview.reviewerPerspective}
                </p>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-cl-danger/25 bg-cl-surface p-3">
                    <div className="font-semibold text-cl-danger">
                      Top Triggers
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
                      {result.aiDeepReview.topTriggers.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-cl-success/25 bg-cl-surface p-3">
                    <div className="font-semibold text-cl-success">
                      Channel Strengths
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
                      {result.aiDeepReview.channelStrengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-cl-accent/25 bg-cl-surface p-3">
                    <div className="font-semibold text-cl-accent-ink">
                      30-Day Action Plan
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
                      {result.aiDeepReview.thirtyDayActionPlan.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            )}

            {result.thumbnailSamples.length > 0 && (
              <section className="rounded-3xl border border-cl-border bg-cl-surface p-5">
                <h2 className="text-sm font-semibold text-cl-ink">
                  Recent Thumbnail Visual Consistency Strip
                </h2>
                <p className="mb-3 text-xs text-cl-ink-secondary">
                  Inspect visually side-by-side: identical colors, layouts, or repeated faces trigger algorithmic repetitive-content flags.
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {result.thumbnailSamples.map((thumb) => (
                    <Link
                      key={thumb.videoId}
                      href={`/video/${thumb.videoId}`}
                      className="group overflow-hidden rounded-xl border border-cl-border bg-cl-canvas"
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
              <h2 className="text-base font-semibold text-cl-ink">
                9-Signal Breakdown
              </h2>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {result.signals.map((sig) => {
                  const isUnmeasured = sig.dataQuality === 'insufficient';
                  const badge = signalStatusBadge(sig.status, sig.dataQuality);
                  const StatusIcon = badge.Icon;
                  return (
                    <div
                      key={sig.id}
                      className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-4 text-xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-cl-ink">
                            {sig.name}
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                          >
                            <StatusIcon className="h-3 w-3" />
                            {badge.label}
                          </span>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] tabular-nums text-cl-ink-secondary">
                          <span className="font-medium text-cl-ink">
                            {sig.metricValue}
                          </span>
                          <span>
                            {isUnmeasured ? 'Not measured' : `Risk ${sig.riskScore}/100`}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-cl-border">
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
                        <span className="font-semibold text-cl-accent-ink">
                          Fix:{' '}
                        </span>
                        {sig.recommendation}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
              <h2 className="text-base font-semibold text-cl-ink">
                Top 5 Protective Moves to Keep Monetization Safe
              </h2>
              <div className="mt-4 space-y-2.5">
                {result.protectiveMoves.map((move) => (
                  <div
                    key={move.priority}
                    className="flex items-start gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4 text-xs"
                  >
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cl-accent-soft font-mono font-bold text-cl-accent-ink ring-1 ring-cl-accent/40">
                      {move.priority}
                    </div>
                    <div>
                      <div className="font-semibold text-cl-ink">
                        {move.title}
                      </div>
                      <p className="mt-1 leading-relaxed text-cl-ink-secondary">
                        {move.action}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </TabsContent>

      {/* TAB 2: PRE-PUBLISH FLIGHT CHECK */}
      <TabsContent value="prepublish" className="mt-0 space-y-6">
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          <h2 className="text-base font-bold text-cl-ink">
            Pre-Publish YPP Flight Check
          </h2>
          <p className="mt-1 text-xs text-cl-ink-secondary">
            Test your next video&apos;s title, thumbnail, script, and duration against your channel&apos;s recent catalog before publishing.
          </p>

          <form onSubmit={runPrePublish} className="mt-4 space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block font-medium text-cl-ink">
                  Channel (@handle or UC... ID)
                </label>
                <input
                  type="text"
                  value={ppChannel}
                  onChange={(e) => setPpChannel(e.target.value)}
                  placeholder="@Fireship"
                  className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2.5 text-cl-ink focus:border-cl-accent focus:outline-none"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-cl-ink">
                  Draft Video Title
                </label>
                <input
                  type="text"
                  value={ppTitle}
                  onChange={(e) => setPpTitle(e.target.value)}
                  placeholder="I Tested 7 Self-Hosted MCP Tools for 30 Days..."
                  className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2.5 text-cl-ink focus:border-cl-accent focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-medium text-cl-ink">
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
                      ? 'border-cl-accent bg-cl-accent-soft'
                      : 'border-cl-border-strong bg-cl-canvas/70 hover:border-cl-ink-muted'
                  }`}
                >
                  <input
                    ref={thumbFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) =>
                      void handleThumbnailFile(e.target.files?.[0])
                    }
                    className="sr-only"
                    id="clab-prepublish-thumb-upload"
                  />
                  {ppThumbBase64 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={ppThumbBase64}
                          alt="Uploaded draft thumbnail preview"
                          className="h-16 w-28 rounded-xl border border-cl-border object-cover"
                        />
                        <div>
                          <div className="font-semibold text-cl-ink">
                            {ppThumbFileName || 'Uploaded draft thumbnail'}
                          </div>
                          <div className="mt-0.5 text-[11px] text-cl-success">
                            Ready (JPEG normalized ≤ 320×180)
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={clearUploadedThumbnail}
                        className="inline-flex items-center gap-1 rounded-xl border border-cl-border bg-cl-surface-subtle px-3 py-1.5 text-xs font-medium text-cl-danger hover:border-cl-danger/40"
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
                      <ImagePlus className="h-5 w-5 text-cl-accent" />
                      <span className="font-medium text-cl-ink">
                        Drop a PNG, WebP, or JPEG thumbnail here, or click to browse
                      </span>
                      <span className="text-[11px] text-cl-ink-muted">
                        Resized locally in your browser before visual similarity comparison
                      </span>
                    </label>
                  )}
                </div>
                {ppThumbError && (
                  <p className="mt-1.5 text-[11px] text-cl-danger">
                    {ppThumbError}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-cl-ink">
                    Or Draft Thumbnail JPEG URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={ppThumbUrl}
                    onChange={(e) => setPpThumbUrl(e.target.value)}
                    placeholder="https://example.com/draft-thumb.jpg"
                    className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2.5 text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-cl-ink">
                    Planned Duration (minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="600"
                    value={ppDurationMin}
                    onChange={(e) => setPpDurationMin(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2.5 font-mono text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block font-medium text-cl-ink">
                Draft Script / First 60s Hook (Optional)
              </label>
              <textarea
                rows={4}
                value={ppScript}
                onChange={(e) => setPpScript(e.target.value)}
                placeholder="Paste your opening hook or full script to audit for boilerplate intros, AI clichés, and opinion density..."
                className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas p-3 text-cl-ink focus:border-cl-accent focus:outline-none"
              />
            </div>

            <Button
              type="submit"
              disabled={ppLoading || !ppChannel.trim() || !ppTitle.trim()}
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
            </Button>
          </form>
        </section>

        {ppError && (
          <div className="rounded-2xl border border-cl-danger/40 bg-cl-danger-soft p-4 text-xs text-cl-danger">
            {ppError}
          </div>
        )}

        {ppResult && ppMeta && (
          <section className="space-y-5 rounded-3xl border border-cl-border bg-cl-surface p-6">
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
                  Compared against {ppResult.comparedVideosCount} recent uploads
                  on {ppResult.channel.title}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[11px] uppercase tracking-wider text-cl-ink-secondary">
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
              <div className="grid gap-3 text-xs md:grid-cols-2">
                {ppResult.closestTitleMatch && (
                  <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                    <div className="text-cl-ink-secondary">
                      Closest Recent Title
                    </div>
                    <div className="mt-1 font-semibold text-cl-ink">
                      {ppResult.closestTitleMatch.title}
                    </div>
                    <div className="mt-1 font-mono text-cl-warning">
                      {Math.round(ppResult.closestTitleMatch.similarity * 100)}%
                      token overlap
                    </div>
                  </div>
                )}
                {ppResult.closestThumbnailMatch && (
                  <div className="flex items-center gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-3">
                    <img
                      src={ppResult.closestThumbnailMatch.thumbnailUrl}
                      alt={ppResult.closestThumbnailMatch.title}
                      className="h-14 w-24 rounded-lg object-cover"
                    />
                    <div>
                      <div className="text-cl-ink-secondary">
                        Closest Thumbnail Match
                      </div>
                      <div className="mt-0.5 line-clamp-1 font-semibold text-cl-ink">
                        {ppResult.closestThumbnailMatch.title}
                      </div>
                      <div className="mt-0.5 font-mono text-cl-danger">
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
                const badge = signalStatusBadge(chk.status, chk.dataQuality);
                const Icon = badge.Icon;
                return (
                  <div
                    key={chk.id}
                    className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-cl-ink">
                        {chk.name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                      >
                        <Icon className="h-3 w-3" /> {badge.label}
                      </span>
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-cl-accent-ink">
                      {isUnmeasured
                        ? `${chk.metricValue} (not measured)`
                        : `${chk.metricValue} (risk ${chk.riskScore}/100)`}
                    </div>
                    <p className="mt-2 text-cl-ink-secondary">{chk.evidence}</p>
                    <p className="mt-2 text-[11px] text-cl-ink">
                      <strong className="text-cl-accent-ink">Action: </strong>
                      {chk.recommendation}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </TabsContent>

      {/* TAB 3: BATCH PORTFOLIO MONITOR */}
      <TabsContent value="portfolio" className="mt-0 space-y-6">
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-cl-ink">
                Channel Fleet Portfolio Monitor
              </h2>
              <p className="mt-1 text-xs text-cl-ink-secondary">
                Track multiple YouTube channels together and detect rising repetitive-content risk deltas across local SQLite snapshots.
              </p>
            </div>
            <Button
              onClick={handleAuditAllPortfolio}
              disabled={portfolioLoading || portfolioChannels.length === 0}
            >
              {portfolioLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {portfolioLoading && portfolioProgress
                ? `Audited ${portfolioProgress.completed} / ${portfolioProgress.total} channels...`
                : `Audit All Channels (${portfolioChannels.length})`}
            </Button>
          </div>

          {portfolioLoading && portfolioProgress && (
            <div className="mt-4 rounded-xl border border-cl-accent/30 bg-cl-accent-soft px-3.5 py-2.5 text-xs text-cl-accent-ink">
              Audited {portfolioProgress.completed} / {portfolioProgress.total}{' '}
              channels (running in batches of 2)...
            </div>
          )}

          <form
            onSubmit={handleAddPortfolioChannel}
            className="mt-4 flex flex-col gap-2 text-xs sm:flex-row"
          >
            <input
              type="text"
              value={portfolioInput}
              onChange={(e) => setPortfolioInput(e.target.value)}
              placeholder="Add channel @handle, URL, or UC... ID to portfolio..."
              className="flex-1 rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2.5 text-cl-ink focus:border-cl-accent focus:outline-none"
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={portfolioLoading || !portfolioInput.trim()}
            >
              <Plus className="h-3.5 w-3.5" /> Add Channel
            </Button>
          </form>
        </section>

        {portfolioError && (
          <div className="rounded-2xl border border-cl-danger/40 bg-cl-danger-soft p-4 text-xs text-cl-danger">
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
              <div className="text-cl-ink-secondary">Portfolio Avg Risk</div>
              <div className="mt-1 text-xl font-bold text-cl-accent-ink">
                {batchSummary.avgRiskScore}%
              </div>
            </div>
            <div className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft p-4">
              <div className="text-cl-ink-secondary">High / Critical Risk</div>
              <div className="mt-1 text-xl font-bold text-cl-danger">
                {batchSummary.highRiskChannelsCount}
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
              <div className="text-cl-ink-secondary">Failed Lookups</div>
              <div className="mt-1 text-xl font-bold text-cl-ink-secondary">
                {batchSummary.failedCount}
              </div>
            </div>
          </div>
        )}

        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          {portfolioChannels.length === 0 ? (
            <div className="py-8 text-center text-xs text-cl-ink-muted">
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
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
                  >
                    <div className="flex items-center gap-3">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt={ch.channelTitle}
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
                        <div className="font-mono text-[11px] text-cl-ink-secondary">
                          {ch.channelHandle || ch.channelId} ·{' '}
                          {ch.lastAuditedAt
                            ? `Audited ${formatRelativeAge(ch.lastAuditedAt)}`
                            : 'Not audited yet'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {ch.lastRiskScore !== null && (
                        <span className="font-mono text-sm font-bold tabular-nums text-cl-ink">
                          {ch.lastRiskScore}%
                        </span>
                      )}
                      {ch.riskDelta !== null && ch.riskDelta !== 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            ch.riskDelta > 0
                              ? 'bg-cl-danger-soft text-cl-danger'
                              : 'bg-cl-success-soft text-cl-success'
                          }`}
                        >
                          {ch.riskDelta > 0 ? `+${ch.riskDelta}` : ch.riskDelta}
                          %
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
                        className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] text-cl-accent-ink hover:border-cl-accent/40"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleRemovePortfolioChannel(ch.channelId)
                        }
                        className="text-cl-danger hover:opacity-80"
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
      </TabsContent>
    </Tabs>
  );
}

export default function DemonetizationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading YPP Shield...
        </div>
      }
    >
      <DemonetizationAuditInner />
    </Suspense>
  );
}
