'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Coffee,
  Flame,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

interface HealthStatus {
  ok: boolean;
  dataMode: string;
  hasYoutubeApiKey: boolean;
  aiProvider: string;
  aiModel: string;
  aiConfigured: boolean;
}

const NAV_ITEMS = [
  { href: '/', label: 'Outlier Finder', icon: Flame },
  { href: '/channel', label: 'Channel Breakdown', icon: BarChart3 },
  { href: '/demonetization', label: 'YPP Shield', icon: ShieldAlert },
  { href: '/keywords', label: 'Keyword Explorer', icon: Search },
  { href: '/library', label: 'Swipe File & Watchlist', icon: Bookmark },
  { href: '/mcp', label: 'MCP & CLI', icon: Terminal },
  { href: '/settings', label: 'BYOK & Ollama Settings', icon: Settings },
];

export function OssSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: HealthStatus | null) => {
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
          className="mb-6 flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-cl-surface-subtle"
        >
          <img
            src="/icon.svg"
            alt="Content Lab"
            className="h-9 w-9 rounded-lg"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-cl-ink">
              Content Lab
            </div>
            <div className="font-mono text-[11px] font-medium text-cl-accent-ink">
              OSS Dev Edition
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
                    ? 'bg-cl-accent-soft text-cl-accent-ink ring-1 ring-cl-accent/40'
                    : 'text-cl-ink-secondary hover:bg-cl-surface-subtle hover:text-cl-ink'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-cl-accent' : 'text-cl-ink-muted'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5 border-t border-cl-border pt-4">
        <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3 text-xs">
          <div className="mb-1.5 flex items-center justify-between text-cl-ink-secondary">
            <span>YouTube Engine</span>
            <span className="rounded-full bg-cl-success-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-cl-success">
              {health?.hasYoutubeApiKey ? 'Hybrid + Key' : 'Zero-Key'}
            </span>
          </div>
          <div className="flex items-center justify-between text-cl-ink-secondary">
            <span className="flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-cl-accent" />
              AI Provider
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                health?.aiConfigured
                  ? 'bg-cl-accent-soft text-cl-accent-ink'
                  : 'bg-cl-surface text-cl-ink-muted'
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
          className="flex items-center justify-center gap-2 rounded-xl border border-cl-warning/30 bg-cl-warning-soft px-3 py-2 text-xs font-medium text-cl-warning transition hover:opacity-90"
        >
          <Coffee className="h-3.5 w-3.5" />
          <span>Buy me a coffee</span>
        </a>

        <div className="px-2 font-mono text-[11px] text-cl-ink-muted">
          Local SQLite · Stdio MCP Ready
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-cl-border bg-cl-canvas/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2.5">
          <img
            src="/icon.svg"
            alt="Content Lab"
            className="h-7 w-7 rounded-md"
          />
          <span className="text-sm font-semibold text-cl-ink">Content Lab</span>
          <span className="rounded-md bg-cl-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cl-accent-ink">
            OSS
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg border border-cl-border bg-cl-surface p-2 text-cl-ink-secondary hover:bg-cl-surface-subtle hover:text-cl-ink"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <Menu className="h-4 w-4" />
          )}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-cl-border bg-cl-surface">
            {navContent}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-cl-border bg-cl-surface lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>
    </>
  );
}
