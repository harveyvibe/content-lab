'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  ExternalLink,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import type {
  ProxyPoolStats,
  ToolCatalogPublicEntry,
  ToolCategory,
} from '@content-lab/core/client';

interface CatalogClientProps {
  initialTools: ToolCatalogPublicEntry[];
  cloudMode: boolean;
  proxyPool: ProxyPoolStats;
}

const CATEGORY_TABS: Array<{ id: ToolCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Tools' },
  { id: 'ypp_shield', label: 'YPP Shield Pro' },
  { id: 'youtube_intel', label: 'YouTube Intel' },
  { id: 'ai_studio', label: 'AI Studio' },
  { id: 'workspace', label: 'Workspace' },
];

function categoryBadge(category: ToolCategory) {
  switch (category) {
    case 'ypp_shield':
      return {
        label: 'YPP Shield',
        cls: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
      };
    case 'youtube_intel':
      return {
        label: 'YouTube Intel',
        cls: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
      };
    case 'ai_studio':
      return {
        label: 'AI Studio',
        cls: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
      };
    case 'workspace':
    default:
      return {
        label: 'Workspace',
        cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      };
  }
}

export function CatalogClient({
  initialTools,
  cloudMode,
  proxyPool,
}: CatalogClientProps) {
  const [category, setCategory] = useState<ToolCategory | 'all'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialTools.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (q) {
        const hay =
          `${t.id} ${t.mcpName} ${t.name} ${t.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialTools, category, query]);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-[#232329] bg-gradient-to-br from-[#131424] via-[#111115] to-[#0b0b0f] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-600/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <Zap className="h-3.5 w-3.5" />
              Pay-Per-Call Creator Intelligence Gateway · Miss = $0 · BYOK = $0
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
              Creator Intelligence Tool Catalog
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              1 Token, 1 Remote MCP (<code className="text-indigo-300">/mcp</code>), CLI (
              <code className="text-indigo-300">clab</code>), and REST API. Run YPP compliance checks, outlier discovery, heatmaps, comment mining, and SponsorBlock forensics without monthly subscriptions.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <a
                href="/llms.txt"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-medium text-zinc-200 hover:border-indigo-500/50"
              >
                <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                /llms.txt
                <ExternalLink className="h-3 w-3 text-zinc-500" />
              </a>
              <a
                href="/skill.md"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-medium text-zinc-200 hover:border-indigo-500/50"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                /skill.md
                <ExternalLink className="h-3 w-3 text-zinc-500" />
              </a>
              <a
                href="/mcp"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-medium text-zinc-200 hover:border-indigo-500/50"
              >
                <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                /mcp Discovery
              </a>
              <Link
                href="/console"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                Open API & Credit Console
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs sm:min-w-[260px]">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Gateway Mode</div>
              <div className="mt-1 font-bold text-zinc-100">
                {cloudMode ? 'Cloud Metered' : 'Local Free + Sandbox'}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Catalog Tools</div>
              <div className="mt-1 font-bold text-indigo-300">
                {initialTools.length} endpoints
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Proxy Pool</div>
              <div className="mt-1 font-bold text-zinc-100">
                {proxyPool.enabled
                  ? `${proxyPool.healthyProxies}/${proxyPool.totalProxies} healthy`
                  : 'Direct IP'}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Billing Guarantee</div>
              <div className="mt-1 font-bold text-emerald-300">Miss = $0</div>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Category Tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                category === tab.id
                  ? 'border-indigo-500/60 bg-indigo-600/20 text-indigo-200'
                  : 'border-zinc-800 bg-[#111115] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tools by name or ID..."
            className="w-full rounded-xl border border-zinc-800 bg-[#111115] py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Tool Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((tool) => {
          const cat = categoryBadge(tool.category);
          return (
            <Link
              key={tool.id}
              href={`/catalog/${encodeURIComponent(tool.id)}`}
              className="group flex flex-col justify-between rounded-2xl border border-[#232329] bg-[#111115] p-5 transition hover:border-indigo-500/50 hover:bg-[#14141b]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${cat.cls}`}
                  >
                    {cat.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {tool.byokFree && (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        BYOK = $0
                      </span>
                    )}
                    <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-100">
                      {tool.priceUsdMicros === 0
                        ? 'FREE'
                        : `${tool.priceDisplay}/call`}
                    </span>
                  </div>
                </div>

                <h2 className="mt-3 text-base font-bold text-zinc-100 group-hover:text-indigo-300">
                  {tool.name}
                </h2>
                <div className="mt-0.5 font-mono text-[11px] text-indigo-300/90">
                  {tool.id}
                </div>
                <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-zinc-400">
                  {tool.description}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  {tool.telemetry.successRatePct}% ok ·{' '}
                  {tool.telemetry.totalCalls} calls
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-indigo-300 group-hover:translate-x-0.5 transition">
                  Try Live <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
