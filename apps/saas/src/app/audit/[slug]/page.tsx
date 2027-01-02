import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  formatCompactNumber,
  formatRelativeAge,
  getPublishedAuditReport,
  type RiskLevel,
} from '@content-lab/core';
import { SafetyScoreGauge } from '@/components/SafetyScoreGauge';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

function signalBadge(status: RiskLevel, dataQuality?: string) {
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

export default async function PublicAuditReportPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await ensureSaasReady();
  const { slug } = await params;
  const report = await getPublishedAuditReport(slug);
  if (!report) {
    notFound();
  }

  const audit = report.audit;

  return (
    <div className="space-y-6">
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-8"
        style={{ boxShadow: 'var(--cl-card-shadow-hover)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            {audit.channel.avatarUrl ? (
              <img
                src={audit.channel.avatarUrl}
                alt={audit.channel.title}
                width={60}
                height={60}
                className="h-15 w-15 rounded-2xl border border-cl-border object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cl-accent-soft text-lg font-bold text-cl-accent-ink">
                {audit.channel.title.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cl-accent">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                YPP Monetization Safety Report
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-cl-ink">
                {audit.channel.title}
              </h1>
              <div className="mt-1 text-xs tabular-nums text-cl-ink-secondary">
                {formatCompactNumber(audit.channel.subscriberCount)} subs ·
                Audited {audit.sampledVideosCount} videos · Shared{' '}
                {formatRelativeAge(report.createdAt)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <SafetyScoreGauge
              riskScore={audit.overallRiskScore}
              verdict={audit.verdict}
            />
            <Link
              href="/login?mode=signup&next=%2Fypp-shield"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-cl-accent px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover"
            >
              Check your channel free
            </Link>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5">
            <div className="text-rose-800/80">High Risk</div>
            <div className="mt-1 text-xl font-bold text-rose-700">
              {audit.redFlagCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="text-amber-800/80">Caution</div>
            <div className="mt-1 text-xl font-bold text-amber-800">
              {audit.warningCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="text-emerald-800/80">Safe Signals</div>
            <div className="mt-1 text-xl font-bold text-emerald-700">
              {audit.safeCount} / 9
            </div>
          </div>
          <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
            <div className="text-cl-ink-secondary">Thumbnail Overlap</div>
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
        <section
          className="rounded-3xl border border-cl-border bg-cl-surface p-6"
          style={{ boxShadow: 'var(--cl-card-shadow)' }}
        >
          <h2 className="mb-3 text-sm font-bold text-cl-ink">
            Sampled Thumbnails ({audit.thumbnailSamples.length})
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {audit.thumbnailSamples.map((thumb) => (
              <div
                key={thumb.videoId}
                className="overflow-hidden rounded-xl border border-cl-border bg-cl-surface-subtle"
              >
                <div className="aspect-video overflow-hidden">
                  <img
                    src={thumb.thumbnailUrl}
                    alt={thumb.title}
                    loading="lazy"
                    width={320}
                    height={180}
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
          const badge = signalBadge(sig.status, sig.dataQuality);
          const StatusIcon = badge.Icon;
          return (
            <div
              key={sig.id}
              className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-4 text-xs"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-cl-ink">{sig.name}</div>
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
      </section>

      {audit.protectiveMoves.length > 0 && (
        <section
          className="rounded-3xl border border-cl-border bg-cl-surface p-6"
          style={{ boxShadow: 'var(--cl-card-shadow)' }}
        >
          <h2 className="text-base font-bold text-cl-ink">
            Top Fixes to Protect Monetization
          </h2>
          <ol className="mt-4 space-y-2.5 text-xs">
            {audit.protectiveMoves.map((move) => (
              <li
                key={move.priority}
                className="flex items-start gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cl-accent text-[11px] font-bold tabular-nums text-white">
                  {move.priority}
                </span>
                <div>
                  <div className="font-semibold text-cl-ink">{move.title}</div>
                  <p className="mt-1 leading-relaxed text-cl-ink-secondary">
                    {move.action}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Viral Bottom Conversion Banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-cl-accent/30 bg-cl-accent-soft/60 p-6">
        <div>
          <h2 className="text-lg font-bold text-cl-ink">
            Want a safety report for your own channel?
          </h2>
          <p className="mt-1 text-xs text-cl-ink-secondary">
            Get 1 free full 9-signal YPP Safety Audit + 3 free research credits in 30 seconds.
          </p>
        </div>
        <Link
          href="/login?mode=signup&next=%2Fypp-shield"
          className="inline-flex h-11 items-center justify-center rounded-xl bg-cl-accent px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover"
        >
          Check your channel free
        </Link>
      </section>
    </div>
  );
}
