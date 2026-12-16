'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Coffee,
  Cpu,
  Flame,
  KeyRound,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';

interface HealthStatus {
  dataMode: string;
  hasYoutubeApiKey: boolean;
  aiProvider: string;
  aiModel: string;
  aiConfigured: boolean;
}

const NAV_ITEMS = [
  { href: '/', label: 'Outlier Finder', icon: Flame },
  { href: '/channel', label: 'Channel Breakdown', icon: BarChart3 },
  { href: '/demonetization', label: 'YPP Shield Pro', icon: ShieldAlert },
  { href: '/keywords', label: 'Keyword Explorer', icon: Search },
  { href: '/library', label: 'Swipe File & Watchlist', icon: Bookmark },
  { href: '/catalog', label: 'Tool Catalog & API', icon: Cpu },
  { href: '/console', label: 'API Keys & Credits', icon: KeyRound },
  { href: '/settings', label: 'BYOK Settings & MCP', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        if (active && d?.ok) {
          setHealth(d);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="mb-6 flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-zinc-900/70"
        >
          <img src="/icon.svg" alt="Content Lab" className="h-9 w-9 rounded-lg" />
          <div>
            <div className="text-sm font-semibold tracking-tight text-zinc-100">
              Content Lab
            </div>
            <div className="text-[11px] font-medium text-indigo-400">
              Open-Source BYOK
            </div>
          </div>
        </Link>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/40'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${active ? 'text-indigo-400' : 'text-zinc-500'}`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5 border-t border-zinc-800/80 pt-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs">
          <div className="mb-1.5 flex items-center justify-between text-zinc-400">
            <span>YouTube Engine</span>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              {health?.hasYoutubeApiKey ? 'Hybrid + Key' : 'Zero-Key'}
            </span>
          </div>
          <div className="flex items-center justify-between text-zinc-400">
            <span className="flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-indigo-400" />
              AI Studio
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                health?.aiConfigured
                  ? 'bg-indigo-500/20 text-indigo-300'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {health?.aiConfigured ? health.aiProvider : 'Not set'}
            </span>
          </div>
        </div>
        <a
          href="https://ko-fi.com/harveyhuang0112"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 transition hover:border-amber-400/40 hover:bg-amber-500/20 hover:text-amber-100"
        >
          <Coffee className="h-3.5 w-3.5 text-amber-400" />
          <span>Buy me a coffee</span>
        </a>
        <div className="px-2 text-[11px] text-zinc-500">
          Local SQLite + MCP Ready
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-800/80 bg-[#09090b]/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="Content Lab" className="h-7 w-7 rounded-md" />
          <span className="text-sm font-semibold text-zinc-100">Content Lab</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-zinc-800 bg-[#0d0d11]">
            {navContent}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-zinc-800/80 bg-[#0d0d11] lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>
    </>
  );
}
