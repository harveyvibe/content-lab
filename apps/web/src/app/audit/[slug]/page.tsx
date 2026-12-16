import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatRelativeAge,
  getPublishedAuditReport,
  type DemonetizationVerdict,
  type RiskLevel,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

function verdictMeta(verdict: DemonetizationVerdict) {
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

function statusMeta(status: RiskLevel) {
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

export default async function PublicAuditReportPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const report = await getPublishedAuditReport(slug);
  if (!report) {
    notFound();
  }

  const audit = report.audit;
  const vMeta = verdictMeta(audit.verdict);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#232329] bg-gradient-to-br from-[#161118] via-[#111115] to-[#0b0b0f] p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {audit.channel.avatarUrl && (
              <img
                src={audit.channel.avatarUrl}
                alt={audit.channel.title}
                className="h-14 w-14 rounded-2xl border border-zinc-800 object-cover"
              />
            )}
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Public YPP Repetitive & AI-Slop Risk Report
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-zinc-50">
                  {audit.channel.title}
                </h1>
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-bold ${vMeta.cls}`}
                >
                  {vMeta.label}
                </span>
              </div>
              <div className="mt-1 text-xs text-zinc-400">
                {formatCompactNumber(audit.channel.subscriberCount)} subs ·
                Audited {audit.sampledVideosCount} videos · Published{' '}
                {formatRelativeAge(report.createdAt)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                Risk Score
              </div>
              <div
                className="text-3xl font-extrabold"
                style={{ color: vMeta.ring }}
              >
                {audit.overallRiskScore}%
              </div>
            </div>
            <Link
              href="/demonetization"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Audit Your Channel <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3.5">
            <div className="text-zinc-400">Red Flags</div>
            <div className="mt-1 text-xl font-bold text-rose-300">
              {audit.redFlagCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3.5">
            <div className="text-zinc-400">Warnings</div>
            <div className="mt-1 text-xl font-bold text-amber-300">
              {audit.warningCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
            <div className="text-zinc-400">Safe Signals</div>
            <div className="mt-1 text-xl font-bold text-emerald-300">
              {audit.safeCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="text-zinc-400">Thumb Similarity</div>
            <div className="mt-1 text-xl font-bold text-zinc-100">
              {audit.thumbnailSimilarityAvg !== null
                ? `${Math.round(audit.thumbnailSimilarityAvg * 100)}%`
                : 'N/A'}
            </div>
          </div>
        </div>

        <p className="mt-4 text-[11px] text-zinc-500">{audit.disclaimer}</p>
      </section>

      {audit.thumbnailSamples.length > 0 && (
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-100">
            Sampled Thumbnails ({audit.thumbnailSamples.length})
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {audit.thumbnailSamples.map((thumb) => (
              <div
                key={thumb.videoId}
                className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
              >
                <div className="aspect-video overflow-hidden">
                  <img
                    src={thumb.thumbnailUrl}
                    alt={thumb.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {audit.signals.map((sig) => {
          const badge = statusMeta(sig.status);
          const StatusIcon = badge.Icon;
          return (
            <div
              key={sig.id}
              className="flex flex-col justify-between rounded-2xl border border-[#232329] bg-[#111115] p-4 text-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-zinc-100">{sig.name}</div>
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
      </section>

      {audit.protectiveMoves.length > 0 && (
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <h2 className="text-base font-semibold text-zinc-100">
            Top 5 Protective Moves
          </h2>
          <div className="mt-4 space-y-2.5 text-xs">
            {audit.protectiveMoves.map((move) => (
              <div
                key={move.priority}
                className="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4"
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
      )}
    </div>
  );
}
