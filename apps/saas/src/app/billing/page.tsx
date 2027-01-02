'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Gauge,
  Loader2,
  ShieldCheck,
  Sparkles,
  Zap,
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
  CREDIT_PACKS,
  formatCredits,
  getToolCreditCost,
  type CheckoutPackId,
  type CreditLedgerRecord,
  type GatewayCallLogRecord,
  type GatewayWorkspaceRecord,
  type UsageAnalyticsSummary,
} from '@content-lab/cloud/client';
import { toast } from '@content-lab/ui';
import {
  CheckoutConfirmModal,
  isCheckoutPackId,
} from '@/components/CheckoutConfirmModal';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
  openPolarPortal,
  type AuthMeSnapshot,
} from '@/lib/saas-bus';

interface BillingPayload {
  workspace: GatewayWorkspaceRecord & {
    freeAuditsRemaining: number;
    freeTrialsRemaining: number;
  };
  todaySpendMicros: number;
  ledger: CreditLedgerRecord[];
  callLogs: GatewayCallLogRecord[];
  usageAnalytics?: UsageAnalyticsSummary;
}

const TOOL_DISPLAY_NAMES: Record<string, string> = {
  'ypp.audit_channel': '9-Signal YPP Safety Audit',
  'ypp.ai_review': 'YPP AI Policy Review',
  'ypp.pre_publish_check': 'Pre-Publish Flight Check',
  'ypp.audit_portfolio': 'Portfolio Monitor Audit',
  'youtube.search_niche_outliers': 'Outlier Niche Search',
  'youtube.analyze_channel_outliers': 'Channel Explorer',
  'youtube.get_video_breakdown': 'Video Deep Breakdown',
  'youtube.research_keywords': 'Keyword Ideas & Competition',
  'youtube.retention_heatmap': 'Retention Heatmap',
  'youtube.mine_comments': 'Comment Mining',
  'youtube.sponsor_intel': 'Sponsor Intelligence',
  'ai.analyze_outlier': 'AI Packaging Studio',
  'ai.coach_chat': 'AI Growth Coach',
  'workspace.manage_watchlist': 'Watchlist Manager',
  'workspace.manage_swipe_file': 'Swipe File',
};

function formatShortDay(ymd: string): string {
  try {
    const [y, m, d] = ymd.split('-').map(Number);
    if (!y || !m || !d) return ymd;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return ymd;
  }
}

function buildDailySeries(
  points: UsageAnalyticsSummary['daily'],
  days: number,
): Array<{
  date: string;
  label: string;
  calls: number;
  creditsUsed: number;
  errors: number;
}> {
  const byDate = new Map(points.map((p) => [p.date, p]));
  const now = new Date();
  const out: Array<{
    date: string;
    label: string;
    calls: number;
    creditsUsed: number;
    errors: number;
  }> = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const dt = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - offset,
      ),
    );
    const ymd = dt.toISOString().slice(0, 10);
    const existing = byDate.get(ymd);
    out.push({
      date: ymd,
      label: formatShortDay(ymd),
      calls: existing?.calls ?? 0,
      creditsUsed: existing?.creditsUsed ?? 0,
      errors: existing?.errors ?? 0,
    });
  }
  return out;
}

function getUsageBarColor(pct: number): string {
  if (pct >= 95) return 'bg-cl-danger';
  if (pct >= 75) return 'bg-cl-warm';
  return 'bg-cl-accent';
}

const PACK_ORDER: CheckoutPackId[] = [
  'pack_5',
  'pack_20',
  'pack_50',
  'pro_monthly',
];

const ACTION_CREDIT_ROWS = [
  {
    label: '9-Signal YPP Safety Audit',
    detail: 'Full channel audit across thumbnails, titles, cadence, and hooks',
    credits: getToolCreditCost('ypp.audit_channel'),
  },
  {
    label: 'Pre-Publish Flight Check',
    detail: 'Compare your draft title, thumbnail, and script before upload',
    credits: getToolCreditCost('ypp.pre_publish_check'),
  },
  {
    label: 'Outlier Niche Search',
    detail: 'Score breakout videos across a niche against channel baselines',
    credits: getToolCreditCost('youtube.search_niche_outliers'),
  },
  {
    label: 'Channel Explorer',
    detail: 'Trimmed median baseline, breakout chart, and title pattern lift',
    credits: getToolCreditCost('youtube.analyze_channel_outliers'),
  },
  {
    label: 'Keyword Ideas & Competition',
    detail: 'Autocomplete expansion plus top-10 small-channel breakthrough score',
    credits: getToolCreditCost('youtube.research_keywords'),
  },
  {
    label: 'AI Packaging Studio',
    detail: 'Why it blew up, thumbnail vision audit, 8 title remixes, 30s hooks',
    credits: getToolCreditCost('ai.analyze_outlier'),
  },
  {
    label: 'Watchlist Refresh',
    detail: 'Check tracked channels for new breakouts and title/thumbnail swaps',
    credits: getToolCreditCost('workspace.manage_watchlist'),
  },
  {
    label: 'Empty or Failed Runs',
    detail: 'Miss = 0 Credits — refunded automatically on empty or errored calls',
    credits: 0,
  },
];

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function BillingInner() {
  const searchParams = useSearchParams();
  const checkoutStatus = searchParams.get('checkout');
  const initialPackParam = searchParams.get('pack');

  const [data, setData] = useState<BillingPayload | null>(null);
  const [authMe, setAuthMe] = useState<AuthMeSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPack, setSelectedPack] = useState<CheckoutPackId | null>(() =>
    isCheckoutPackId(initialPackParam) ? initialPackParam : null,
  );
  const [portalBusy, setPortalBusy] = useState(false);
  const [chartWindowDays, setChartWindowDays] = useState<14 | 30>(14);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meRes, consoleRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }),
        fetch('/api/console', { cache: 'no-store' }),
      ]);
      const meJson = (await meRes.json().catch(() => null)) as AuthMeSnapshot | null;
      if (meJson) {
        setAuthMe(meJson);
      }

      const json = await consoleRes.json();
      if (!consoleRes.ok) {
        notifyUpgradeFromResponse(consoleRes.status, json);
        throw new Error(json.error || 'Sign in to view your credits and plan.');
      }
      setData(json as BillingPayload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load billing details.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  useEffect(() => {
    if (isCheckoutPackId(initialPackParam)) {
      setSelectedPack(initialPackParam);
    }
  }, [initialPackParam]);

  useEffect(() => {
    if (checkoutStatus === 'success') {
      toast.success('Checkout complete! Your credits or Pro plan will reflect shortly.');
      dispatchQuotaRefresh();
    }
  }, [checkoutStatus]);

  async function handlePortal() {
    setPortalBusy(true);
    try {
      const url = await openPolarPortal();
      window.location.assign(url);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Unable to open subscription portal.',
      );
      setPortalBusy(false);
    }
  }

  const workspace = data?.workspace ?? null;
  const isPro = workspace?.plan === 'pro';
  const usageAnalytics = data?.usageAnalytics ?? null;

  const dailyChartData = useMemo(() => {
    if (!usageAnalytics) return [];
    return buildDailySeries(usageAnalytics.daily, chartWindowDays);
  }, [usageAnalytics, chartWindowDays]);

  const proFairUse = usageAnalytics?.proFairUse ?? null;
  const monthlyFairUsePct =
    proFairUse && proFairUse.monthlyBudgetCredits > 0
      ? Math.min(
          100,
          Math.round(
            (proFairUse.monthlyUsedCredits / proFairUse.monthlyBudgetCredits) *
              100,
          ),
        )
      : 0;
  const dailyAiFairUsePct =
    proFairUse && proFairUse.dailyAiBudgetCredits > 0
      ? Math.min(
          100,
          Math.round(
            (proFairUse.dailyAiUsedCredits / proFairUse.dailyAiBudgetCredits) *
              100,
          ),
        )
      : 0;

  return (
    <div className="space-y-6">
      {checkoutStatus === 'success' && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          Payment received. Your updated Creator Credits balance or Creator Pro access is active now.
        </div>
      )}

      {/* Plan Summary Header */}
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-7"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
              Plan &amp; Credits
            </h1>
            <p className="mt-1.5 text-sm text-cl-ink-secondary">
              Top up non-expiring Creator Credits or subscribe to Creator Pro for 50,000 monthly fair-use credits (5,000 managed AI credits/day; BYOK exempt).
            </p>
          </div>
          {workspace && (
            <button
              type="button"
              onClick={handlePortal}
              disabled={portalBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2.5 text-xs font-semibold text-cl-ink transition-colors hover:bg-cl-surface-subtle disabled:opacity-50"
            >
              {portalBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Manage Subscription
            </button>
          )}
        </div>

        {loading ? (
          <div className="mt-5 flex items-center gap-2 text-xs text-cl-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading your balance…
          </div>
        ) : error ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4 text-xs text-cl-ink-secondary">
            <span>{error}</span>
            <Link
              href="/login?next=%2Fbilling"
              className="rounded-xl bg-cl-accent px-4 py-2 font-semibold text-white hover:bg-cl-accent-hover"
            >
              Sign In
            </Link>
          </div>
        ) : workspace ? (
          <div className="mt-6 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
              <div className="text-xs text-cl-ink-secondary">Current Plan</div>
              <div className="mt-1 flex items-center gap-2 text-lg font-bold text-cl-ink">
                {isPro ? 'Creator Pro' : 'Starter'}
                {isPro && (
                  <span className="rounded-full bg-cl-accent px-2 py-0.5 text-[10px] font-bold text-white">
                    Active
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
              <div className="text-xs text-cl-ink-secondary">Available Balance</div>
              <div className="mt-1 text-lg font-bold text-cl-accent">
                {formatCredits(workspace.balanceMicros)}
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
              <div className="text-xs text-cl-ink-secondary">Free YPP Audits</div>
              <div className="mt-1 text-lg font-bold text-cl-ink">
                {workspace.freeAuditsRemaining} / {workspace.freeAuditsLimit}
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
              <div className="text-xs text-cl-ink-secondary">Free Research Trials</div>
              <div className="mt-1 text-lg font-bold text-cl-ink">
                {workspace.freeTrialsRemaining} / {workspace.freeTrialsLimit}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Credit Packs & Creator Pro */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-cl-ink">
            Creator Credit Packs &amp; Pro Plan
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-cl-ink-secondary">
            <ShieldCheck className="h-4 w-4 text-cl-success" aria-hidden="true" />
            Credits never expire · Miss = 0 Credits
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PACK_ORDER.map((packId) => {
            const pack = CREDIT_PACKS[packId];
            const isProPack = pack.interval === 'monthly';
            const isSelected = selectedPack === pack.id;

            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => setSelectedPack(pack.id)}
                className={`group flex flex-col items-stretch justify-between rounded-3xl border p-5 text-left transition-[transform,border-color,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
                  isProPack
                    ? isSelected
                      ? 'border-2 border-cl-accent bg-cl-surface ring-2 ring-cl-accent/25'
                      : 'border-2 border-cl-accent bg-cl-surface'
                    : isSelected
                      ? 'border-cl-accent bg-cl-surface ring-2 ring-cl-accent/25'
                      : 'border-cl-border bg-cl-surface hover:border-cl-border-strong'
                }`}
                style={{ boxShadow: 'var(--cl-card-shadow)' }}
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-cl-ink">
                      {pack.name}
                    </span>
                    {isProPack ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-cl-accent-soft px-2 py-0.5 text-[10px] font-bold text-cl-accent-ink">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Best Value
                      </span>
                    ) : pack.highlight ? (
                      <span className="rounded-full bg-cl-warm-soft px-2 py-0.5 text-[10px] font-bold text-cl-warm">
                        Popular
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-3 flex items-baseline gap-1 font-mono text-3xl font-extrabold tabular-nums text-cl-ink">
                    ${pack.priceUsd}
                    {isProPack && (
                      <span className="font-sans text-xs font-medium text-cl-ink-muted">
                        / month
                      </span>
                    )}
                  </div>

                  <div className="mt-1 text-xs font-semibold text-cl-accent">
                    {pack.credits !== null
                      ? `${pack.credits.toLocaleString('en-US')} Credits`
                      : '50,000 Fair-Use Credits / mo + AI'}
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-cl-ink-secondary">
                    {pack.tagline}
                  </p>
                </div>

                <span
                  className={`mt-6 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-[background-color] duration-150 ease-[var(--cl-ease-out)] ${
                    isProPack
                      ? 'bg-cl-accent text-white group-hover:bg-cl-accent-hover'
                      : 'border border-cl-border-strong bg-cl-surface-subtle text-cl-ink group-hover:bg-cl-surface'
                  }`}
                >
                  {isProPack ? (
                    <>
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      Upgrade to Creator Pro
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                      Buy {pack.credits?.toLocaleString('en-US')} Credits
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Plain-English Per-Action Credit Table */}
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <h2 className="text-base font-bold text-cl-ink">
          What Each Action Costs
        </h2>
        <p className="mt-1 text-xs text-cl-ink-secondary">
          Clear, predictable credits per run. Creator Pro includes standard research and AI Packaging Studio automatically.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-cl-border text-cl-ink-secondary">
                <th className="py-2.5 pr-4 font-semibold">Action</th>
                <th className="py-2.5 pr-4 font-semibold">What You Get</th>
                <th className="py-2.5 text-right font-semibold">Credits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cl-border">
              {ACTION_CREDIT_ROWS.map((row) => (
                <tr key={row.label}>
                  <td className="py-3 pr-4 font-semibold text-cl-ink">
                    {row.label}
                  </td>
                  <td className="py-3 pr-4 text-cl-ink-secondary">
                    {row.detail}
                  </td>
                  <td className="py-3 text-right font-mono font-bold tabular-nums text-cl-ink">
                    {row.credits === 0 ? (
                      <span className="rounded-full bg-cl-success-soft px-2.5 py-0.5 text-[11px] text-cl-success">
                        0 Credits
                      </span>
                    ) : (
                      `${row.credits} Credits`
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Usage Analytics (Last 30 Days) */}
      {usageAnalytics && (
        <section
          className="rounded-3xl border border-cl-border bg-cl-surface p-6"
          style={{ boxShadow: 'var(--cl-card-shadow)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3
                  className="h-4 w-4 text-cl-accent"
                  aria-hidden="true"
                />
                <h2 className="text-base font-bold text-cl-ink">
                  Usage Analytics (Last {usageAnalytics.windowDays} Days)
                </h2>
              </div>
              <p className="mt-1 text-xs text-cl-ink-secondary">
                Track daily tool executions, credit consumption, latency, and
                Creator Pro fair-use headroom.
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-cl-border bg-cl-surface-subtle p-0.5 text-xs">
              {([14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setChartWindowDays(days)}
                  className={`rounded-lg px-3 py-1 font-semibold transition-colors ${
                    chartWindowDays === days
                      ? 'bg-cl-surface text-cl-ink shadow-xs'
                      : 'text-cl-ink-secondary hover:text-cl-ink'
                  }`}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>

          {/* Pro Fair-Use Progress Meters */}
          {proFairUse?.isPro && (
            <div className="mt-5 grid gap-3 rounded-2xl border border-cl-accent/25 bg-cl-accent-soft/30 p-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-cl-ink">
                    <Gauge
                      className="h-3.5 w-3.5 text-cl-accent"
                      aria-hidden="true"
                    />
                    Creator Pro Monthly Fair-Use
                  </span>
                  <span className="font-mono font-bold tabular-nums text-cl-ink">
                    {proFairUse.monthlyUsedCredits.toLocaleString('en-US')} /{' '}
                    {proFairUse.monthlyBudgetCredits.toLocaleString('en-US')} cr
                  </span>
                </div>
                <div
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-cl-surface"
                  role="progressbar"
                  aria-valuenow={monthlyFairUsePct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Creator Pro monthly fair-use credits"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getUsageBarColor(monthlyFairUsePct)}`}
                    style={{ width: `${monthlyFairUsePct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-cl-ink-secondary">
                  <span>
                    {proFairUse.monthlyRemainingCredits.toLocaleString('en-US')}{' '}
                    credits left · Resets 1st 00:00 UTC · Credits cover overage
                  </span>
                  <span>{monthlyFairUsePct}% used</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-cl-ink">
                    <Sparkles
                      className="h-3.5 w-3.5 text-cl-accent"
                      aria-hidden="true"
                    />
                    Daily AI Studio Fair-Use
                  </span>
                  <span className="font-mono font-bold tabular-nums text-cl-ink">
                    {proFairUse.dailyAiUsedCredits.toLocaleString('en-US')} /{' '}
                    {proFairUse.dailyAiBudgetCredits.toLocaleString('en-US')} cr
                  </span>
                </div>
                <div
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-cl-surface"
                  role="progressbar"
                  aria-valuenow={dailyAiFairUsePct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Creator Pro daily AI fair-use credits"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getUsageBarColor(dailyAiFairUsePct)}`}
                    style={{ width: `${dailyAiFairUsePct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-cl-ink-secondary">
                  <span>Resets daily at 00:00 UTC · BYOK exempt</span>
                  <span>{dailyAiFairUsePct}% used</span>
                </div>
              </div>
            </div>
          )}

          {/* Summary KPI Strip */}
          <div className="mt-5 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
              <div className="text-[11px] text-cl-ink-secondary">Tool Runs</div>
              <div className="mt-1 font-mono text-lg font-bold text-cl-ink">
                {usageAnalytics.totalCalls.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
              <div className="text-[11px] text-cl-ink-secondary">
                Success Rate
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-cl-success">
                {usageAnalytics.successRatePct}%
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
              <div className="text-[11px] text-cl-ink-secondary">
                Credits Used
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-cl-accent">
                {usageAnalytics.totalCreditsUsed.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
              <div className="text-[11px] text-cl-ink-secondary">
                Avg Latency
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-cl-ink">
                {usageAnalytics.avgLatencyMs.toLocaleString('en-US')} ms
              </div>
            </div>
          </div>

          {/* Daily Runs & Credits BarChart */}
          <div className="mt-5 rounded-2xl border border-cl-border bg-cl-canvas p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-cl-ink">
                <Activity
                  className="h-3.5 w-3.5 text-cl-accent"
                  aria-hidden="true"
                />
                Daily Runs &amp; Credits ({chartWindowDays} Days)
              </span>
              <div className="flex items-center gap-4 text-[11px] text-cl-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-cl-accent" />
                  Credits Used
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Tool Runs
                </span>
              </div>
            </div>

            {usageAnalytics.totalCalls === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-cl-ink-muted">
                No tool runs recorded in the last {usageAnalytics.windowDays}{' '}
                days yet. Run an audit or outlier search to populate your usage
                chart.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dailyChartData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--cl-chart-grid)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: 'var(--cl-chart-axis)', fontSize: 11 }}
                      axisLine={{ stroke: 'var(--cl-chart-grid)' }}
                      tickLine={false}
                      interval={chartWindowDays === 30 ? 3 : 1}
                    />
                    <YAxis
                      yAxisId="credits"
                      tick={{ fill: 'var(--cl-chart-axis)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={42}
                    />
                    <YAxis
                      yAxisId="calls"
                      orientation="right"
                      allowDecimals={false}
                      tick={{ fill: 'var(--cl-chart-axis)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--cl-chart-cursor)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.[0]) return null;
                        const point = payload[0].payload as {
                          date: string;
                          label: string;
                          calls: number;
                          creditsUsed: number;
                          errors: number;
                        };
                        return (
                          <div className="rounded-xl border border-cl-border bg-cl-surface p-3 text-xs shadow-lg">
                            <div className="font-semibold text-cl-ink">
                              {point.label} ({point.date})
                            </div>
                            <div className="mt-1.5 space-y-0.5 tabular-nums text-cl-ink-secondary">
                              <div className="flex items-center justify-between gap-4">
                                <span>Tool Runs:</span>
                                <strong className="font-mono text-cl-ink">
                                  {point.calls}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span>Credits Used:</span>
                                <strong className="font-mono text-cl-accent">
                                  {point.creditsUsed.toLocaleString('en-US')} cr
                                </strong>
                              </div>
                              {point.errors > 0 && (
                                <div className="flex items-center justify-between gap-4 text-cl-danger">
                                  <span>Errors / Blocked:</span>
                                  <strong className="font-mono">
                                    {point.errors}
                                  </strong>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      yAxisId="credits"
                      dataKey="creditsUsed"
                      name="Credits"
                      fill="var(--cl-accent, #2563eb)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      yAxisId="calls"
                      dataKey="calls"
                      name="Runs"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Per-Tool Usage Breakdown Table */}
          {usageAnalytics.byTool.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cl-ink-secondary">
                Per-Tool Breakdown
              </h3>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-cl-border text-cl-ink-secondary">
                      <th className="py-2 pr-4 font-semibold">Tool</th>
                      <th className="py-2 pr-4 text-right font-semibold">
                        Calls
                      </th>
                      <th className="py-2 pr-4 text-right font-semibold">
                        Success Rate
                      </th>
                      <th className="py-2 pr-4 text-right font-semibold">
                        Avg Latency
                      </th>
                      <th className="py-2 text-right font-semibold">Credits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cl-border tabular-nums">
                    {usageAnalytics.byTool.map((row) => {
                      const successPct =
                        row.calls > 0
                          ? Math.round((row.successCalls / row.calls) * 100)
                          : 100;
                      const displayName =
                        TOOL_DISPLAY_NAMES[row.toolId] ?? row.toolId;
                      return (
                        <tr key={row.toolId}>
                          <td className="py-2.5 pr-4">
                            <div className="font-semibold text-cl-ink">
                              {displayName}
                            </div>
                            <div className="font-mono text-[10px] text-cl-ink-muted">
                              {row.toolId}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono font-semibold text-cl-ink">
                            {row.calls.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono">
                            <span
                              className={
                                successPct >= 90
                                  ? 'text-cl-success'
                                  : successPct >= 70
                                    ? 'text-cl-warm'
                                    : 'text-cl-danger'
                              }
                            >
                              {successPct}%
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono text-cl-ink-secondary">
                            {row.avgLatencyMs.toLocaleString('en-US')} ms
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold text-cl-ink">
                            {row.creditsUsed.toLocaleString('en-US')} cr
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Recent Activity History */}
      {data && (
        <section
          className="rounded-3xl border border-cl-border bg-cl-surface p-6"
          style={{ boxShadow: 'var(--cl-card-shadow)' }}
        >
          <h2 className="text-base font-bold text-cl-ink">
            Recent Credit Activity
          </h2>
          {data.ledger.length === 0 ? (
            <p className="mt-3 text-xs text-cl-ink-muted">
              No credit transactions yet. Top up credits or run a tool to see your history here.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-cl-border text-cl-ink-secondary">
                    <th className="py-2 pr-4 font-semibold">Date</th>
                    <th className="py-2 pr-4 font-semibold">Activity</th>
                    <th className="py-2 pr-4 text-right font-semibold">Change</th>
                    <th className="py-2 text-right font-semibold">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cl-border tabular-nums">
                  {data.ledger.slice(0, 20).map((entry) => {
                    const isCredit = entry.amountMicros >= 0;
                    return (
                      <tr key={entry.id}>
                        <td className="py-2.5 pr-4 text-cl-ink-muted">
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4 font-medium text-cl-ink">
                          {entry.description}
                        </td>
                        <td
                          className={`py-2.5 pr-4 text-right font-mono font-semibold ${
                            isCredit ? 'text-cl-success' : 'text-cl-ink'
                          }`}
                        >
                          {isCredit ? '+' : ''}
                          {formatCredits(entry.amountMicros)}
                        </td>
                        <td className="py-2.5 text-right font-mono text-cl-ink-secondary">
                          {formatCredits(entry.balanceAfterMicros)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <CheckoutConfirmModal
        packId={selectedPack}
        onOpenChange={(open) => {
          if (!open) setSelectedPack(null);
        }}
        onSelectPack={setSelectedPack}
        authMe={
          authMe
            ? {
                ...authMe,
                workspace: workspace ?? authMe.workspace,
              }
            : workspace
              ? {
                  authenticated: true,
                  googleEnabled: false,
                  user: null,
                  workspace,
                }
              : null
        }
      />
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading Plan &amp; Credits…
        </div>
      }
    >
      <BillingInner />
    </Suspense>
  );
}
