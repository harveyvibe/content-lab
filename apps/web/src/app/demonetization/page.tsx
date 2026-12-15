'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  formatCompactNumber,
  type DemonetizationAuditResult,
  type DemonetizationQuizInput,
  type DemonetizationVerdict,
  type RiskLevel,
} from '@content-lab/core/client';

const SAMPLE_CHANNELS = ['@Fireship', '@veritasium', '@AliAbdaal'];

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

function DemonetizationAuditInner() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [input, setInput] = useState(initialQ);
  const [auditMode, setAuditMode] = useState<'public' | 'self'>('public');
  const [quiz, setQuiz] = useState<DemonetizationQuizInput>({
    voiceSource: 'human',
    humanPresence: 'on_camera_or_cameo',
    scriptProcess: 'human_or_deep_edit',
    visualVariety: 'mixed_original_styles',
    footageOriginality: 'original',
  });

  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [result, setResult] = useState<DemonetizationAuditResult | null>(null);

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
    }

    try {
      const res = await fetch('/api/demonetization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: q,
          quiz: auditMode === 'self' ? quiz : undefined,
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

  useEffect(() => {
    if (initialQ) {
      setInput(initialQ);
      runAudit(initialQ, false, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  const verdictMeta = result ? verdictBadgeMeta(result.verdict) : null;

  return (
    <div className="space-y-6">
      {/* Header & Input */}
      <section className="relative overflow-hidden rounded-3xl border border-[#232329] bg-gradient-to-br from-[#161118] via-[#111115] to-[#0b0b0f] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-rose-600/10 blur-3xl" />
        <div className="relative max-w-4xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            9-Signal YPP Repetitive & AI-Slop Risk Checker
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Channel Demonetization Risk Audit
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            Scans thumbnail visual similarity (dHash + color histogram), title formula repetition, duration monotony, upload cadence, script opener overlap, opinion/AI cliché cues, format diversity, and brand identity across recent uploads.
          </p>

          {/* Mode Toggle */}
          <div className="mt-5 inline-flex rounded-xl border border-[#232329] bg-zinc-950/80 p-1">
            <button
              type="button"
              onClick={() => setAuditMode('public')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                auditMode === 'public'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              Competitor / Public Signals Only
            </button>
            <button
              type="button"
              onClick={() => setAuditMode('self')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                auditMode === 'self'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              My Channel Self-Check (+ 5-Question Quiz)
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAudit(undefined, false, false);
            }}
            className="mt-3 flex flex-col gap-2.5 sm:flex-row"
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

          {/* 5-Question Self-Check Quiz */}
          {auditMode === 'self' && (
            <div className="mt-5 grid gap-3 rounded-2xl border border-indigo-500/30 bg-zinc-950/75 p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block font-medium text-zinc-300">
                  1. Voiceover Source
                </label>
                <select
                  value={quiz.voiceSource}
                  onChange={(e) =>
                    setQuiz({
                      ...quiz,
                      voiceSource: e.target.value as DemonetizationQuizInput['voiceSource'],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                >
                  <option value="human">Real Human Voiceover</option>
                  <option value="custom_edited_ai">
                    Custom AI Voice (Silence & Pauses Trimmed)
                  </option>
                  <option value="stock_ai">
                    Stock / Default AI Voice (Unedited TTS)
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-zinc-300">
                  2. Human / Brand Presence
                </label>
                <select
                  value={quiz.humanPresence}
                  onChange={(e) =>
                    setQuiz({
                      ...quiz,
                      humanPresence: e.target.value as DemonetizationQuizInput['humanPresence'],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                >
                  <option value="on_camera_or_cameo">
                    On-Camera Host / 15s Human Cameo
                  </option>
                  <option value="brand_character">
                    Recurring Character / Brand Persona
                  </option>
                  <option value="none">No Face, No Cameo, No Persona</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-zinc-300">
                  3. Script Writing Process
                </label>
                <select
                  value={quiz.scriptProcess}
                  onChange={(e) =>
                    setQuiz({
                      ...quiz,
                      scriptProcess: e.target.value as DemonetizationQuizInput['scriptProcess'],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                >
                  <option value="human_or_deep_edit">
                    Human Written or Heavily Edited
                  </option>
                  <option value="ai_with_community_opinions">
                    AI + Real Community/Reddit Opinions
                  </option>
                  <option value="one_shot_ai">
                    One-Shot AI Prompt Without Review
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-zinc-300">
                  4. Visual & Editing Variety
                </label>
                <select
                  value={quiz.visualVariety}
                  onChange={(e) =>
                    setQuiz({
                      ...quiz,
                      visualVariety: e.target.value as DemonetizationQuizInput['visualVariety'],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                >
                  <option value="mixed_original_styles">
                    Mixed Motion Graphics, Clips & Styles
                  </option>
                  <option value="semi_varied_stock">
                    Varied Stock / B-Roll Editing
                  </option>
                  <option value="single_template_ai">
                    Single Repetitive AI Slideshow Template
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-zinc-300">
                  5. Footage Originality
                </label>
                <select
                  value={quiz.footageOriginality}
                  onChange={(e) =>
                    setQuiz({
                      ...quiz,
                      footageOriginality: e.target.value as DemonetizationQuizInput['footageOriginality'],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                >
                  <option value="original">Original Screen / Camera Footage</option>
                  <option value="transformative_licensed">
                    Transformative Commentary / Licensed Clips
                  </option>
                  <option value="reused_clips">
                    Minimally Edited Reused Clips
                  </option>
                </select>
              </div>
            </div>
          )}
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
          Sampling recent videos, computing thumbnail dHash + color histograms, inspecting transcript hooks & calculating 9-signal risk...
        </div>
      )}

      {!loading && result && verdictMeta && (
        <>
          {/* Summary Gauge Card */}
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

              <div className="flex items-center gap-4">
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

            <p className="mt-4 text-[11px] text-zinc-500">{result.disclaimer}</p>
          </section>

          {aiError && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
              {aiError}{' '}
              <Link href="/settings" className="font-semibold underline">
                Open Settings
              </Link>
            </div>
          )}

          {/* Optional BYOK AI Reviewer Perspective */}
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
                  <div className="font-semibold text-rose-300">Top Triggers</div>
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

          {/* Thumbnail Consistency Strip */}
          {result.thumbnailSamples.length > 0 && (
            <section className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Recent Thumbnail Visual Consistency Strip
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Inspect visually side-by-side: identical colors, layouts, or repeated faces trigger algorithmic repetitive-content flags.
                  </p>
                </div>
              </div>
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

          {/* 9-Signal Breakdown Grid */}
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
                      <span className="font-semibold text-indigo-300">Fix: </span>
                      {sig.recommendation}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Top 5 Protective Moves */}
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
    </div>
  );
}

export default function DemonetizationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Demonetization Risk Checker...
        </div>
      }
    >
      <DemonetizationAuditInner />
    </Suspense>
  );
}
