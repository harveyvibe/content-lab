'use client';

import Link from 'next/link';
import * as React from 'react';
import { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Flame,
  Loader2,
  RefreshCw,
  Settings,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import type {
  AiAnalysisRecord,
  AiTaskType,
  HookPacingAi,
  OutlierBreakdownAi,
  PackagingRemixAi,
  ThumbnailAuditAi,
} from '@content-lab/core/client';

export interface AiAnalysisPanelProps {
  videoId: string;
  initialAnalyses: AiAnalysisRecord[];
  aiConfigured: boolean;
  aiProvider: string;
  aiModel: string;
  mode?: 'byok' | 'managed';
  settingsHref?: string;
  settingsLabel?: string;
  statusBadgeText?: string;
  renderActionBadge?: () => React.ReactNode;
  onApiError?: (status: number, payload: unknown) => void;
  onAnalysisComplete?: (record: AiAnalysisRecord) => void;
}

const TASKS: Array<{
  id: AiTaskType;
  label: string;
  desc: string;
  icon: typeof Flame;
}> = [
  {
    id: 'outlier_breakdown',
    label: 'Why It Blew Up',
    desc: 'Curiosity gap, topic vs. packaging split, repeatable formula',
    icon: Flame,
  },
  {
    id: 'thumbnail_audit',
    label: 'Thumbnail Vision Audit',
    desc: 'Multimodal visual critique: contrast, focal point, mobile legibility',
    icon: Eye,
  },
  {
    id: 'packaging_remix',
    label: 'Title & Hook Remix',
    desc: '8 title archetypes, 3 thumbnail briefs & 3 cold-open hooks',
    icon: Wand2,
  },
  {
    id: 'hook_pacing',
    label: 'Hook & Pacing',
    desc: 'First 30s transcript analysis, open loops & intro template',
    icon: Zap,
  },
];

export function AiAnalysisPanel({
  videoId,
  initialAnalyses,
  aiConfigured,
  aiProvider,
  aiModel,
  mode = 'byok',
  settingsHref = '/settings',
  settingsLabel = 'Open BYOK Settings',
  statusBadgeText,
  renderActionBadge,
  onApiError,
  onAnalysisComplete,
}: AiAnalysisPanelProps) {
  const [activeTask, setActiveTask] = useState<AiTaskType>('outlier_breakdown');
  const [analyses, setAnalyses] = useState<AiAnalysisRecord[]>(initialAnalyses);
  const [userNiche, setUserNiche] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const currentAnalysis = analyses.find((a) => a.taskType === activeTask);
  const canExecute = mode === 'managed' || aiConfigured;

  async function runTask(forceRefresh = false) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId,
          task: activeTask,
          userNiche:
            activeTask === 'packaging_remix'
              ? userNiche.trim() || undefined
              : undefined,
          forceRefresh,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onApiError?.(res.status, data);
        throw new Error(data.error || 'AI analysis failed');
      }
      const next = data.analysis as AiAnalysisRecord;
      setAnalyses((prev) => [
        next,
        ...prev.filter((a) => a.taskType !== next.taskType),
      ]);
      onAnalysisComplete?.(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed');
    } finally {
      setLoading(false);
    }
  }

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 1500);
    });
  }

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TASKS.map((t) => {
          const Icon = t.icon;
          const active = activeTask === t.id;
          const hasResult = analyses.some((a) => a.taskType === t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTask(t.id);
                setError(null);
              }}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                active
                  ? 'border-cl-accent/60 bg-cl-accent-soft text-cl-accent-ink'
                  : 'border-cl-border bg-cl-surface-subtle text-cl-ink-secondary hover:border-cl-border-strong hover:text-cl-ink'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <Icon className="h-4 w-4" />
                {hasResult && (
                  <span className="h-2 w-2 rounded-full bg-cl-success" />
                )}
              </div>
              <span className="mt-2 text-xs font-semibold">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cl-border bg-cl-surface-subtle p-3.5">
        <div className="text-xs text-cl-ink-secondary">
          {TASKS.find((t) => t.id === activeTask)?.desc}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusBadgeText ? (
            <span className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] font-medium text-cl-ink-secondary">
              {statusBadgeText}
            </span>
          ) : aiConfigured ? (
            <span className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] font-medium text-cl-ink-secondary">
              {aiProvider} · {aiModel}
            </span>
          ) : null}
          {renderActionBadge?.()}
          <button
            type="button"
            onClick={() => runTask(Boolean(currentAnalysis))}
            disabled={loading || !canExecute}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-cl-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : currentAnalysis ? (
              <RefreshCw className="h-3.5 w-3.5" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {loading
              ? 'Analyzing...'
              : currentAnalysis
                ? 'Regenerate'
                : 'Run AI Analysis'}
          </button>
        </div>
      </div>

      {activeTask === 'packaging_remix' && (
        <div className="flex flex-col gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle p-3 sm:flex-row sm:items-center">
          <label className="shrink-0 text-xs font-medium text-cl-ink-secondary">
            Adapt to your niche / topic (optional):
          </label>
          <input
            type="text"
            value={userNiche}
            onChange={(e) => setUserNiche(e.target.value)}
            placeholder="e.g., Personal Finance for Developers, Solo Indie SaaS..."
            className="w-full rounded-lg border border-cl-border-strong bg-cl-surface px-3 py-1.5 text-xs text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
          />
        </div>
      )}

      {mode === 'byok' && !aiConfigured && (
        <div className="rounded-2xl border border-cl-accent/30 bg-cl-accent-soft p-5 text-sm">
          <div className="font-semibold text-cl-accent-ink">
            Configure Your Own AI Provider (BYOK — Zero Markup)
          </div>
          <p className="mt-1 text-xs leading-relaxed text-cl-ink-secondary">
            Outlier math, SEO audits, and transcripts work 100% free with zero keys. To unlock AI breakdowns, multimodal Thumbnail Vision audits, and Title/Hook Remixes, plug in OpenAI, Gemini, Anthropic Claude, OpenRouter, or{' '}
            <strong className="text-cl-ink">100% free local Ollama</strong>.
          </p>
          <Link
            href={settingsHref}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-cl-accent-hover"
          >
            <Settings className="h-3.5 w-3.5" />
            {settingsLabel}
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-cl-danger/35 bg-cl-danger-soft p-3.5 text-xs text-cl-danger">
          {error}
        </div>
      )}

      {/* Result Renderer */}
      {currentAnalysis && (
        <div className="space-y-4 rounded-2xl border border-cl-border bg-cl-surface-subtle p-5">
          {'rawMarkdown' in currentAnalysis.result ? (
            <pre className="whitespace-pre-wrap text-xs leading-relaxed text-cl-ink">
              {currentAnalysis.result.rawMarkdown}
            </pre>
          ) : activeTask === 'outlier_breakdown' ? (
            <OutlierBreakdownView
              data={currentAnalysis.result as OutlierBreakdownAi}
            />
          ) : activeTask === 'thumbnail_audit' ? (
            <ThumbnailAuditView
              data={currentAnalysis.result as ThumbnailAuditAi}
            />
          ) : activeTask === 'packaging_remix' ? (
            <PackagingRemixView
              data={currentAnalysis.result as PackagingRemixAi}
              copiedText={copiedText}
              onCopy={handleCopy}
            />
          ) : (
            <HookPacingView
              data={currentAnalysis.result as HookPacingAi}
              copiedText={copiedText}
              onCopy={handleCopy}
            />
          )}
        </div>
      )}
    </div>
  );
}

function OutlierBreakdownView({ data }: { data: OutlierBreakdownAi }) {
  return (
    <div className="space-y-4 text-xs">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-cl-accent">
          Executive Diagnosis
        </div>
        <p className="mt-1 text-sm leading-relaxed text-cl-ink">{data.summary}</p>
      </div>

      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-cl-success">
          Why It Broke Out
        </div>
        <ul className="mt-1.5 space-y-1.5">
          {data.whyItBlewUp?.map((point, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-cl-border bg-cl-surface px-3 py-2 text-cl-ink"
            >
              {point}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-cl-border bg-cl-surface p-3">
          <div className="font-semibold text-cl-ink">Topic vs. Packaging</div>
          <p className="mt-1 leading-relaxed text-cl-ink-secondary">
            {data.topicVsPackagingSplit}
          </p>
        </div>
        <div className="rounded-xl border border-cl-border bg-cl-surface p-3">
          <div className="font-semibold text-cl-ink">Curiosity Gap Mechanism</div>
          <p className="mt-1 leading-relaxed text-cl-ink-secondary">
            {data.curiosityGapMechanism}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-cl-accent/30 bg-cl-accent-soft p-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-cl-accent-ink">
          Repeatable Formula
        </div>
        <p className="mt-1 font-mono text-xs text-cl-ink">
          {data.repeatableFramework}
        </p>
      </div>

      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-cl-warning">
          Actionable Takeaways
        </div>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
          {data.actionableTakeaways?.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ThumbnailAuditView({ data }: { data: ThumbnailAuditAi }) {
  const scoreEntries = Object.entries(data.scores || {});
  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cl-border bg-cl-surface p-3.5">
        <div>
          <div className="text-cl-ink-secondary">Visual CTR Score</div>
          <div className="text-2xl font-bold tabular-nums text-cl-ink">
            {data.overallScore}
            <span className="text-sm font-normal text-cl-ink-muted"> / 100</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-3">
          {scoreEntries.map(([k, v]) => (
            <div key={k}>
              <div className="capitalize text-cl-ink-secondary">{k}</div>
              <div className="font-semibold tabular-nums text-cl-accent">
                {v}/100
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-cl-success/25 bg-cl-success-soft p-3">
          <div className="font-semibold text-cl-success">Strengths</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
            {data.strengths?.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border border-cl-warning/25 bg-cl-warning-soft p-3">
          <div className="font-semibold text-cl-warning">Risks / Weaknesses</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
            {data.weaknesses?.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-cl-border bg-cl-surface p-3">
        <div className="font-semibold text-cl-ink">Title + Thumbnail Synergy</div>
        <p className="mt-1 leading-relaxed text-cl-ink-secondary">
          {data.titleThumbnailSynergy}
        </p>
      </div>

      <div>
        <div className="font-semibold text-cl-accent">A/B Redesign Ideas</div>
        <ul className="mt-1.5 space-y-1.5">
          {data.redesignIdeas?.map((idea, i) => (
            <li
              key={i}
              className="rounded-lg border border-cl-border bg-cl-surface px-3 py-2 text-cl-ink"
            >
              {idea}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PackagingRemixView({
  data,
  copiedText,
  onCopy,
}: {
  data: PackagingRemixAi;
  copiedText: string | null;
  onCopy: (text: string) => void;
}) {
  return (
    <div className="space-y-5 text-xs">
      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cl-accent">
          Remixed Titles (8 Archetypes)
        </div>
        <div className="space-y-2">
          {data.remixedTitles?.map((item, idx) => (
            <div
              key={idx}
              className="flex items-start justify-between gap-3 rounded-xl border border-cl-border bg-cl-surface p-3"
            >
              <div>
                <div className="font-semibold text-cl-ink">{item.title}</div>
                <div className="mt-1 text-[11px] text-cl-ink-secondary">
                  <span className="mr-2 rounded bg-cl-accent-soft px-1.5 py-0.5 font-medium text-cl-accent-ink">
                    {item.archetype}
                  </span>
                  {item.reasoning}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCopy(item.title)}
                className="shrink-0 rounded-lg border border-cl-border bg-cl-surface-subtle p-1.5 text-cl-ink-secondary hover:text-cl-ink"
                title="Copy title"
              >
                {copiedText === item.title ? (
                  <Check className="h-3.5 w-3.5 text-cl-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cl-warning">
          Thumbnail Concepts
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {data.thumbnailConcepts?.map((c, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-cl-border bg-cl-surface p-3"
            >
              <div className="inline-block rounded bg-cl-warning-soft px-2 py-0.5 text-[11px] font-bold text-cl-warning">
                Overlay: &ldquo;{c.textOverlay}&rdquo;
              </div>
              <p className="mt-2 leading-relaxed text-cl-ink">{c.concept}</p>
              <ul className="mt-2 list-disc pl-4 text-[11px] text-cl-ink-secondary">
                {c.visualElements?.map((el, j) => <li key={j}>{el}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cl-success">
          Opening 20s Hooks
        </div>
        <div className="space-y-2">
          {data.openingHooks?.map((h, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-cl-border bg-cl-surface p-3"
            >
              <div className="font-semibold text-cl-success">{h.style}</div>
              <p className="mt-1 leading-relaxed text-cl-ink">{h.script}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function HookPacingView({
  data,
  copiedText,
  onCopy,
}: {
  data: HookPacingAi;
  copiedText: string | null;
  onCopy: (text: string) => void;
}) {
  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between rounded-xl border border-cl-border bg-cl-surface p-3.5">
        <div>
          <div className="text-cl-ink-secondary">Hook Pattern</div>
          <div className="text-sm font-semibold text-cl-ink">{data.hookType}</div>
        </div>
        <div className="text-right">
          <div className="text-cl-ink-secondary">Hook Score</div>
          <div className="text-xl font-bold tabular-nums text-cl-success">
            {data.hookScore}/100
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-cl-border bg-cl-surface p-3.5">
        <div className="font-semibold text-cl-ink">First 30 Seconds Breakdown</div>
        <p className="mt-1 leading-relaxed text-cl-ink-secondary">
          {data.first30SecondsBreakdown}
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-cl-border bg-cl-surface p-3">
          <div className="font-semibold text-cl-accent">Open Loops</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
            {data.openLoops?.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border border-cl-border bg-cl-surface p-3">
          <div className="font-semibold text-cl-warning">Pacing Insights</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-cl-ink-secondary">
            {data.pacingInsights?.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-cl-accent/30 bg-cl-accent-soft p-3.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-cl-accent-ink">
            Reusable 30s Intro Template
          </span>
          <button
            type="button"
            onClick={() => onCopy(data.scriptTemplate)}
            className="inline-flex items-center gap-1 rounded-lg bg-cl-surface px-2 py-1 text-[11px] font-medium text-cl-accent-ink hover:opacity-90"
          >
            {copiedText === data.scriptTemplate ? (
              <>
                <Check className="h-3 w-3" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" /> Copy
              </>
            )}
          </button>
        </div>
        <p className="mt-2 whitespace-pre-wrap leading-relaxed text-cl-ink">
          {data.scriptTemplate}
        </p>
      </div>
    </div>
  );
}
