'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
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
  Terminal,
  X,
} from 'lucide-react';
import {
  BrandMark,
  CommandPalette,
  type CommandPaletteItem,
} from '@content-lab/ui';

interface HealthStatus {
  ok: boolean;
  dataMode: string;
  hasYoutubeApiKey: boolean;
  aiProvider: string;
  aiModel: string;
  aiConfigured: boolean;
}

const NAV_ITEMS = [
  { href: '/', label: 'Outlier Finder', icon: Flame, hint: 'Search' },
  { href: '/channel', label: 'Channel Breakdown', icon: BarChart3, hint: 'Baseline' },
  { href: '/demonetization', label: 'YPP Shield', icon: ShieldAlert, hint: '9 Signals' },
  { href: '/keywords', label: 'Keyword Explorer', icon: Search, hint: 'SEO' },
  { href: '/library', label: 'Swipe File & Watchlist', icon: Bookmark, hint: 'Saved' },
  { href: '/mcp', label: 'MCP & CLI', icon: Terminal, hint: 'Stdio' },
  { href: '/settings', label: 'BYOK & Ollama', icon: Settings, hint: 'Local' },
];

export function OssSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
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

  const paletteItems: CommandPaletteItem[] = NAV_ITEMS.map((item) => ({
    id: item.href,
    label: item.label,
    hint: item.hint,
    group: 'Workbench',
    icon: item.icon,
    onSelect: () => router.push(item.href),
  }));

  function handlePaletteSearch(rawQuery: string) {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    const isChannel =
      trimmed.startsWith('@') ||
      trimmed.includes('youtube.com/') ||
      /^UC[A-Za-z0-9_-]{22}$/.test(trimmed);
    if (isChannel) {
      router.push(`/channel?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push(`/?q=${encodeURIComponent(trimmed)}`);
    }
  }

  const navContent = (
    <div className="flex h-full flex-col justify-between p-3.5">
      <div>
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="mb-3 flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-cl-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
        >
          <BrandMark size={30} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-cl-ink">
              Content Lab
            </div>
            <div className="font-mono text-[10px] font-medium text-cl-ink-muted">
              OSS Workbench · AGPL
            </div>
          </div>
        </Link>

        {/* Quick Command Trigger */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setPaletteOpen(true);
          }}
          className="mb-4 flex w-full items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-canvas px-2.5 py-2 text-xs text-cl-ink-muted transition-[border-color,color] duration-150 hover:border-cl-border-strong hover:text-cl-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Quick jump or search…</span>
          </span>
          <kbd className="shrink-0 rounded border border-cl-border bg-cl-surface px-1.5 py-0.5 font-mono text-[10px] text-cl-ink-secondary">
            ⌘K
          </kbd>
        </button>

        <nav aria-label="Workbench navigation" className="space-y-0.5">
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
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
                  active
                    ? 'bg-cl-surface-subtle font-semibold text-cl-ink'
                    : 'text-cl-ink-secondary hover:bg-cl-surface-subtle/60 hover:text-cl-ink'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-cl-accent' : 'text-cl-ink-muted'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5 border-t border-cl-border pt-3.5">
        <div className="rounded-xl border border-cl-border bg-cl-canvas p-3 text-xs">
          <div className="flex items-center justify-between text-cl-ink-secondary">
            <span>Engine</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-cl-ink">
              <span
                className="h-1.5 w-1.5 rounded-full bg-cl-success"
                aria-hidden="true"
              />
              {health?.hasYoutubeApiKey ? 'Hybrid + Key' : 'Zero-Key'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-cl-ink-secondary">
            <span>AI Studio</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-cl-ink">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health?.aiConfigured ? 'bg-cl-accent' : 'bg-cl-ink-muted'
                }`}
                aria-hidden="true"
              />
              {health?.aiConfigured ? health.aiProvider : 'Not set'}
            </span>
          </div>
        </div>

        <a
          href="https://ko-fi.com/harveyhuang0112"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle px-3 py-2 text-xs font-medium text-cl-ink-secondary transition-colors hover:border-cl-border-strong hover:text-cl-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
        >
          <Coffee className="h-3.5 w-3.5 text-cl-warm" aria-hidden="true" />
          <span>Support OSS on Ko-fi</span>
        </a>

        <div className="px-1.5 font-mono text-[10px] text-cl-ink-muted">
          SQLite Local · Stdio MCP Ready
        </div>
      </div>
    </div>
  );

  return (
    <>
      <CommandPalette
        items={paletteItems}
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onSearchSubmit={handlePaletteSearch}
        emptyActionLabel={(q) =>
          q.startsWith('@') || q.includes('youtube.com/')
            ? `Inspect channel “${q}”`
            : `Find niche outliers for “${q}”`
        }
      />

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-cl-border bg-cl-canvas/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark size={26} />
          <span className="text-sm font-semibold text-cl-ink">Content Lab</span>
          <span className="rounded-md border border-cl-border bg-cl-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cl-ink-secondary">
            OSS
          </span>
        </Link>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="rounded-lg border border-cl-border bg-cl-surface p-2 text-cl-ink-secondary hover:border-cl-border-strong hover:text-cl-ink"
            aria-label="Open command palette"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="rounded-lg border border-cl-border bg-cl-surface p-2 text-cl-ink-secondary hover:border-cl-border-strong hover:text-cl-ink"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-64 overscroll-contain border-r border-cl-border bg-cl-surface">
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
