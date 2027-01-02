import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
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

function statusMeta(status: RiskLevel, dataQuality?: string) {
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
      <section className="rounded-3xl border border-cl-border bg-gradient-to-br from-cl-surface-subtle via-cl-surface to-cl-canvas p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {audit.channel.avatarUrl && (
              <img
                src={audit.channel.avatarUrl}
                alt={audit.channel.title}
                className="h-14 w-14 rounded-2xl border border-cl-border object-cover"
              />
            )}
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cl-danger">
                <ShieldAlert className="h-3.5 w-3.5" />
                YPP Repetitive &amp; AI-Slop Risk Report
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-cl-ink">
                  {audit.channel.title}
                </h1>
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-bold ${vMeta.cls}`}
                >
                  {vMeta.label}
                </span>
              </div>
              <div className="mt-1 text-xs tabular-nums text-cl-ink-secondary">
                {formatCompactNumber(audit.channel.subscriberCount)} subs ·
                Audited {audit.sampledVideosCount} videos · Published{' '}
                {formatRelativeAge(report.createdAt)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right tabular-nums">
              <div className="text-[11px] uppercase tracking-wider text-cl-ink-secondary">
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-cl-accent-hover"
            >
              Audit Another Channel <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
          <div className="rounded-2xl border border-cl-danger/25 bg-cl-danger-soft p-3.5">
            <div className="text-cl-ink-secondary">Red Flags</div>
            <div className="mt-1 text-xl font-bold text-cl-danger">
              {audit.redFlagCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-cl-warning/25 bg-cl-warning-soft p-3.5">
            <div className="text-cl-ink-secondary">Warnings</div>
            <div className="mt-1 text-xl font-bold text-cl-warning">
              {audit.warningCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-cl-success/25 bg-cl-success-soft p-3.5">
            <div className="text-cl-ink-secondary">Safe Signals</div>
            <div className="mt-1 text-xl font-bold text-cl-success">
              {audit.safeCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
            <div className="text-cl-ink-secondary">Thumb Similarity</div>
            <div className="mt-1 text-xl font-bold text-cl-ink">
              {audit.thumbnailSimilarityAvg !== null
                ? `${Math.round(audit.thumbnailSimilarityAvg * 100)}%`
                : 'N/A'}
            </div>
          </div>
        </div>

        <p className="mt-4 text-[11px] text-cl-ink-muted">{audit.disclaimer}</p>
      </section>

      {audit.thumbnailSamples.length > 0 && (
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-cl-ink">
            Sampled Thumbnails ({audit.thumbnailSamples.length})
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {audit.thumbnailSamples.map((thumb) => (
              <div
                key={thumb.videoId}
                className="overflow-hidden rounded-xl border border-cl-border bg-cl-canvas"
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
          const isUnmeasured = sig.dataQuality === 'insufficient';
          const badge = statusMeta(sig.status, sig.dataQuality);
          const StatusIcon = badge.Icon;
          return (
            <div
              key={sig.id}
              className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-4 text-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-cl-ink">{sig.name}</div>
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
                <span className="font-semibold text-cl-accent-ink">Fix: </span>
                {sig.recommendation}
              </div>
            </div>
          );
        })}
      </section>

      {audit.protectiveMoves.length > 0 && (
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          <h2 className="text-base font-semibold text-cl-ink">
            Top 5 Protective Moves
          </h2>
          <div className="mt-4 space-y-2.5 text-xs">
            {audit.protectiveMoves.map((move) => (
              <div
                key={move.priority}
                className="flex items-start gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cl-accent-soft font-mono font-bold text-cl-accent-ink ring-1 ring-cl-accent/40">
                  {move.priority}
                </div>
                <div>
                  <div className="font-semibold text-cl-ink">{move.title}</div>
                  <p className="mt-1 leading-relaxed text-cl-ink-secondary">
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
