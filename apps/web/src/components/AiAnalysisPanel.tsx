'use client';

import Link from 'next/link';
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
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
  useCloudMode,
} from '@/components/PaywallModal';

interface AiAnalysisPanelProps {
  videoId: string;
  initialAnalyses: AiAnalysisRecord[];
  aiConfigured: boolean;
  aiProvider: string;
  aiModel: string;
  cloudMode?: boolean;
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
  cloudMode,
}: AiAnalysisPanelProps) {
  const ctxCloudMode = useCloudMode();
  const resolvedCloudMode = cloudMode ?? ctxCloudMode;
  const [activeTask, setActiveTask] = useState<AiTaskType>('outlier_breakdown');
  const [analyses, setAnalyses] = useState<AiAnalysisRecord[]>(initialAnalyses);
  const [userNiche, setUserNiche] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const currentAnalysis = analyses.find((a) => a.taskType === activeTask);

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
          userNiche: activeTask === 'packaging_remix' ? userNiche.trim() || undefined : undefined,
          forceRefresh,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notifyPaywallFromResponse(res.status, data);
        throw new Error(data.error || 'AI analysis failed');
      }
      dispatchQuotaRefresh();
      const next = data.analysis as AiAnalysisRecord;
      setAnalyses((prev) => [
        next,
        ...prev.filter((a) => a.taskType !== next.taskType),
      ]);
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
                  ? 'border-indigo-500/60 bg-indigo-600/15 text-indigo-200'
                  : 'border-[#232329] bg-[#141419] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <Icon className="h-4 w-4" />
                {hasResult && (
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                )}
              </div>
              <span className="mt-2 text-xs font-semibold">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#232329] bg-zinc-950/60 p-3.5">
        <div className="text-xs text-zinc-400">
          {TASKS.find((t) => t.id === activeTask)?.desc}
        </div>
        <div className="flex items-center gap-2">
          {aiConfigured ? (
            <span className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-300 ring-1 ring-zinc-800">
              {resolvedCloudMode
                ? `BYOK Vault · ${aiProvider} ($0)`
                : `${aiProvider} · ${aiModel}`}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => runTask(Boolean(currentAnalysis))}
            disabled={loading || (!resolvedCloudMode && !aiConfigured)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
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
        <div className="flex flex-col gap-2 rounded-xl border border-[#232329] bg-[#141419] p-3 sm:flex-row sm:items-center">
          <label className="shrink-0 text-xs font-medium text-zinc-300">
            Adapt to your niche / topic (optional):
          </label>
          <input
            type="text"
            value={userNiche}
            onChange={(e) => setUserNiche(e.target.value)}
            placeholder="e.g., Personal Finance for Developers, Solo Indie SaaS..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      )}

      {!aiConfigured && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-5 text-sm">
          {resolvedCloudMode ? (
            <>
              <div className="font-semibold text-indigo-200">
                Zero-Markup BYOK ($0/call) or Prepaid Credits
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                Add your own Gemini, OpenAI, Anthropic Claude, or OpenRouter key
                in the encrypted Console BYOK Vault to run AI Studio at{' '}
                <strong>$0 platform fee</strong>, or run analyses using prepaid
                credits ($0.02/call) or Creator Pro.
              </p>
              <Link
                href="/console"
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Settings className="h-3.5 w-3.5" />
                Open BYOK Vault &amp; Credits
              </Link>
            </>
          ) : (
            <>
              <div className="font-semibold text-indigo-200">
                Configure Your Own AI Provider (BYOK — Zero Markup)
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                Outlier math, SEO audits, and transcripts work 100% free with zero keys. To unlock AI breakdowns, multimodal Thumbnail Vision audits, and Title/Hook Remixes, plug in OpenAI, Gemini, Anthropic Claude, OpenRouter, or <strong>100% free local Ollama</strong>.
              </p>
              <Link
                href="/settings"
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Settings className="h-3.5 w-3.5" />
                Open BYOK Settings
              </Link>
            </>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Result Renderer */}
      {currentAnalysis && (
        <div className="space-y-4 rounded-2xl border border-[#232329] bg-[#141419] p-5">
          {'rawMarkdown' in currentAnalysis.result ? (
            <pre className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">
              {currentAnalysis.result.rawMarkdown}
            </pre>
          ) : activeTask === 'outlier_breakdown' ? (
            <OutlierBreakdownView
              data={currentAnalysis.result as OutlierBreakdownAi}
            />
          ) : activeTask === 'thumbnail_audit' ? (
            <ThumbnailAuditView data={currentAnalysis.result as ThumbnailAuditAi} />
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
        <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
          Executive Diagnosis
        </div>
        <p className="mt-1 text-sm leading-relaxed text-zinc-100">{data.summary}</p>
      </div>

      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
          Why It Broke Out
        </div>
        <ul className="mt-1.5 space-y-1.5">
          {data.whyItBlewUp?.map((point, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-zinc-200"
            >
              {point}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="font-semibold text-zinc-200">Topic vs. Packaging</div>
          <p className="mt-1 leading-relaxed text-zinc-400">
            {data.topicVsPackagingSplit}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="font-semibold text-zinc-200">Curiosity Gap Mechanism</div>
          <p className="mt-1 leading-relaxed text-zinc-400">
            {data.curiosityGapMechanism}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
          Repeatable Formula
        </div>
        <p className="mt-1 font-mono text-xs text-indigo-100">
          {data.repeatableFramework}
        </p>
      </div>

      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
          Actionable Takeaways
        </div>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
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
      <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
        <div>
          <div className="text-zinc-400">Visual CTR Score</div>
          <div className="text-2xl font-bold text-zinc-100">
            {data.overallScore}
            <span className="text-sm font-normal text-zinc-500"> / 100</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-3">
          {scoreEntries.map(([k, v]) => (
            <div key={k}>
              <div className="capitalize text-zinc-400">{k}</div>
              <div className="font-semibold text-indigo-300">{v}/100</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
          <div className="font-semibold text-emerald-300">Strengths</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
            {data.strengths?.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
          <div className="font-semibold text-amber-300">Risks / Weaknesses</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
            {data.weaknesses?.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
        <div className="font-semibold text-zinc-200">Title + Thumbnail Synergy</div>
        <p className="mt-1 leading-relaxed text-zinc-400">
          {data.titleThumbnailSynergy}
        </p>
      </div>

      <div>
        <div className="font-semibold text-indigo-300">A/B Redesign Ideas</div>
        <ul className="mt-1.5 space-y-1.5">
          {data.redesignIdeas?.map((idea, i) => (
            <li
              key={i}
              className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-zinc-200"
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
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
          Remixed Titles (8 Archetypes)
        </div>
        <div className="space-y-2">
          {data.remixedTitles?.map((item, idx) => (
            <div
              key={idx}
              className="flex items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
            >
              <div>
                <div className="font-semibold text-zinc-100">{item.title}</div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  <span className="mr-2 rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-300">
                    {item.archetype}
                  </span>
                  {item.reasoning}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCopy(item.title)}
                className="shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:text-zinc-100"
                title="Copy title"
              >
                {copiedText === item.title ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
          Thumbnail Concepts
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {data.thumbnailConcepts?.map((c, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
            >
              <div className="inline-block rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                Overlay: &ldquo;{c.textOverlay}&rdquo;
              </div>
              <p className="mt-2 leading-relaxed text-zinc-200">{c.concept}</p>
              <ul className="mt-2 list-disc pl-4 text-[11px] text-zinc-400">
                {c.visualElements?.map((el, j) => <li key={j}>{el}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
          Opening 20s Hooks
        </div>
        <div className="space-y-2">
          {data.openingHooks?.map((h, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
            >
              <div className="font-semibold text-emerald-300">{h.style}</div>
              <p className="mt-1 leading-relaxed text-zinc-200">{h.script}</p>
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
      <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
        <div>
          <div className="text-zinc-400">Hook Pattern</div>
          <div className="text-sm font-semibold text-zinc-100">{data.hookType}</div>
        </div>
        <div className="text-right">
          <div className="text-zinc-400">Hook Score</div>
          <div className="text-xl font-bold text-emerald-400">
            {data.hookScore}/100
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
        <div className="font-semibold text-zinc-200">First 30 Seconds Breakdown</div>
        <p className="mt-1 leading-relaxed text-zinc-300">
          {data.first30SecondsBreakdown}
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="font-semibold text-indigo-300">Open Loops</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
            {data.openLoops?.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="font-semibold text-amber-300">Pacing Insights</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-300">
            {data.pacingInsights?.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-indigo-300">
            Reusable 30s Intro Template
          </span>
          <button
            type="button"
            onClick={() => onCopy(data.scriptTemplate)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600/20 px-2 py-1 text-[11px] text-indigo-200 hover:bg-indigo-600/30"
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
        <p className="mt-2 whitespace-pre-wrap leading-relaxed text-zinc-100">
          {data.scriptTemplate}
        </p>
      </div>
    </div>
  );
}
