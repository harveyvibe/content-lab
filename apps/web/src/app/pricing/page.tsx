'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  startPolarCheckout,
  useCloudMode,
  type CheckoutPackId,
} from '@/components/PaywallModal';

const TOOL_RATES: Array<{
  toolId: string;
  label: string;
  price: string;
  notes: string;
}> = [
  {
    toolId: 'ypp.audit_channel',
    label: '9-Signal YPP Demonetization Audit',
    price: '$0.015',
    notes: '1 lifetime free audit included',
  },
  {
    toolId: 'ypp.pre_publish_check',
    label: 'Pre-Publish YPP Flight Check',
    price: '$0.012',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'ypp.audit_portfolio',
    label: 'Batch Channel Portfolio Audit',
    price: '$0.010',
    notes: 'Credits, Pro, or Local self-hosted',
  },
  {
    toolId: 'youtube.search_niche_outliers',
    label: 'Search Niche Outliers',
    price: '$0.008',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'youtube.research_keywords',
    label: 'Research YouTube Keywords',
    price: '$0.006',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'youtube.analyze_channel_outliers',
    label: 'Analyze Channel Outliers',
    price: '$0.005',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'youtube.mine_comments',
    label: 'Comment Pain-Point & Idea Miner',
    price: '$0.005',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'youtube.retention_heatmap',
    label: 'Most Replayed Retention Heatmap',
    price: '$0.004',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'youtube.sponsor_intel',
    label: 'SponsorBlock & Brand Intelligence',
    price: '$0.004',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'youtube.get_video_breakdown',
    label: 'Get Video Breakdown & Transcript',
    price: '$0.003',
    notes: 'Eligible for 3 lifetime free trials',
  },
  {
    toolId: 'workspace.manage_watchlist',
    label: 'Watchlist Refresh (list/add/remove = $0)',
    price: '$0.002',
    notes: 'List, add & remove always free',
  },
  {
    toolId: 'ai.analyze_outlier',
    label: 'AI Packaging & Outlier Studio',
    price: '$0.020',
    notes: '$0 with BYOK key in Console Vault',
  },
  {
    toolId: 'workspace.manage_swipe_file',
    label: 'Manage Outlier Swipe File',
    price: '$0.00',
    notes: 'Always free for signed-in workspaces',
  },
];

export default function PricingPage() {
  const cloudMode = useCloudMode();
  const [busyPack, setBusyPack] = useState<CheckoutPackId | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCheckout(packId: CheckoutPackId) {
    setBusyPack(packId);
    setError(null);
    try {
      const checkoutUrl = await startPolarCheckout(packId);
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Polar checkout',
      );
      setBusyPack(null);
    }
  }

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl border border-[#232329] bg-gradient-to-br from-[#141422] via-[#111115] to-[#0b0b0f] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-600/15 blur-3xl" />
        <div className="relative max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            <Zap className="h-3.5 w-3.5" />
            Pay-Per-Call Creator Gateway · Miss = $0 · BYOK = $0
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Simple, Transparent Pricing — Cloud or Self-Hosted
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Start with our lifetime Cloud starter allowance (no credit card),
            top up non-expiring micro-credits, subscribe to Creator Pro, or run
            Content Lab free forever on your own machine under AGPL-3.0.
          </p>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 4-Tier Grid */}
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {/* Free Trial */}
        <div className="flex flex-col justify-between rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Free Trial (Cloud)
            </div>
            <div className="mt-2 text-3xl font-extrabold text-zinc-50">$0</div>
            <p className="mt-1 text-xs text-zinc-400">
              No credit card required · Never resets daily
            </p>
            <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>1 lifetime free 9-Signal YPP Channel Audit</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>3 lifetime free research &amp; pre-publish trials</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Unlimited Swipe File &amp; Watchlist list/add/remove</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>BYOK Vault encryption ($0 on matched AI calls)</span>
              </li>
            </ul>
          </div>
          <Link
            href={cloudMode ? '/login' : '/'}
            className="mt-6 inline-flex items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-100 hover:border-indigo-500/50"
          >
            {cloudMode ? 'Create Free Account' : 'Open Outlier Finder'}
          </Link>
        </div>

        {/* Pay-As-You-Go Credits */}
        <div className="flex flex-col justify-between rounded-3xl border border-emerald-500/35 bg-[#111115] p-6">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Pay-As-You-Go
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                Non-Expiring
              </span>
            </div>
            <div className="mt-2 text-3xl font-extrabold text-zinc-50">
              $5 / $20 / $50
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Micro-credits · Miss = $0 · BYOK = $0
            </p>
            <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>$5 buys ~333 YPP audits or 625+ outlier searches</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Automatic refund on misses or upstream errors</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Works across Web UI, REST API &amp; Remote MCP</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Configurable daily spend cap in Console</span>
              </li>
            </ul>
          </div>

          <div className="mt-6 space-y-2">
            {cloudMode ? (
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { packId: 'pack_5', label: '$5' },
                    { packId: 'pack_20', label: '$20' },
                    { packId: 'pack_50', label: '$50' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.packId}
                    type="button"
                    disabled={busyPack !== null}
                    onClick={() => handleCheckout(p.packId)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {busyPack === p.packId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="h-3.5 w-3.5" />
                    )}
                    {p.label}
                  </button>
                ))}
              </div>
            ) : (
              <Link
                href="/console"
                className="inline-flex w-full items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                Open Credit Console
              </Link>
            )}
          </div>
        </div>

        {/* Creator Pro */}
        <div className="flex flex-col justify-between rounded-3xl border border-indigo-500/50 bg-gradient-to-b from-indigo-950/30 to-[#111115] p-6">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Creator Pro
              </span>
              <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                Popular
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold text-zinc-50">$15</span>
              <span className="text-xs text-zinc-400">/ month</span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Billed via Polar.sh · Cancel anytime
            </p>
            <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
              <li className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>Included runs across all YouTube &amp; YPP Shield tools</span>
              </li>
              <li className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>Includes Batch Portfolio Audits &amp; Pre-Publish Checks</span>
              </li>
              <li className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>Remote MCP &amp; REST API access (fair-use rate limits)</span>
              </li>
              <li className="flex items-start gap-2">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>Full AES-256-GCM BYOK Vault support</span>
              </li>
            </ul>
          </div>

          {cloudMode ? (
            <button
              type="button"
              disabled={busyPack !== null}
              onClick={() => handleCheckout('pro_monthly')}
              className="mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {busyPack === 'pro_monthly' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Upgrade to Pro ($15/mo)
            </button>
          ) : (
            <Link
              href="/console"
              className="mt-6 inline-flex w-full items-center justify-center rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Manage in Console
            </Link>
          )}
        </div>

        {/* Self-Hosted Open Source */}
        <div className="flex flex-col justify-between rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Open-Source Local
              </span>
              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                AGPL-3.0
              </span>
            </div>
            <div className="mt-2 text-3xl font-extrabold text-zinc-50">
              Free Forever
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Self-hosted on your own machine
            </p>
            <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
              <li className="flex items-start gap-2">
                <Server className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>Local SQLite database (`data/content-lab.db`)</span>
              </li>
              <li className="flex items-start gap-2">
                <Server className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>Zero-Key YouTube Engine + local Ollama AI support</span>
              </li>
              <li className="flex items-start gap-2">
                <Server className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>Unlimited local execution + stdio MCP server</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>No login, zero external telemetry</span>
              </li>
            </ul>
          </div>
          <Link
            href="/catalog"
            className="mt-6 inline-flex items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-100 hover:border-zinc-600"
          >
            Inspect Tool Catalog
          </Link>
        </div>
      </section>

      {/* Per-Tool Rates */}
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Per-Call Micro-Credit Rate Schedule
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Applies to Pay-As-You-Go balances after your 1 free YPP audit and
              3 free research trials are used.
            </p>
          </div>
          <Link
            href="/catalog"
            className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
          >
            View Live Tool Catalog →
          </Link>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400">
                <th className="py-2.5 pr-4">Tool</th>
                <th className="py-2.5 pr-4">ID</th>
                <th className="py-2.5 pr-4">Per Call</th>
                <th className="py-2.5">Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {TOOL_RATES.map((row) => (
                <tr key={row.toolId} className="hover:bg-zinc-900/40">
                  <td className="py-2.5 pr-4 font-medium text-zinc-100">
                    {row.label}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-indigo-300">
                    {row.toolId}
                  </td>
                  <td className="py-2.5 pr-4 font-mono font-bold text-emerald-300">
                    {row.price}
                  </td>
                  <td className="py-2.5 text-zinc-400">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4 text-xs text-zinc-500">
        <span>
          Payments and tax compliance are processed by Polar.sh.
        </span>
        <div className="flex items-center gap-4">
          <Link href="/console" className="hover:text-zinc-300">
            Console &amp; Vault
          </Link>
          <Link href="/terms" className="hover:text-zinc-300">
            Terms of Service
          </Link>
          <Link href="/privacy" className="hover:text-zinc-300">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </div>
  );
}
