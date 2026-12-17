'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Coffee,
  Cpu,
  CreditCard,
  Flame,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  formatMicroUsd,
  type GatewayWorkspaceRecord,
} from '@content-lab/core/client';
import { signOut } from '@/lib/auth-client';
import { dispatchQuotaRefresh } from '@/components/PaywallModal';

interface HealthStatus {
  dataMode: string;
  hasYoutubeApiKey: boolean;
  aiProvider: string;
  aiModel: string;
  aiConfigured: boolean;
}

interface AuthMeWorkspace extends GatewayWorkspaceRecord {
  freeAuditsRemaining: number;
  freeTrialsRemaining: number;
}

interface AuthMeState {
  cloudMode: boolean;
  authenticated: boolean;
  user: { id: string; email: string; name: string } | null;
  workspace: AuthMeWorkspace | null;
}

const BASE_NAV_ITEMS = [
  { href: '/', label: 'Outlier Finder', icon: Flame },
  { href: '/channel', label: 'Channel Breakdown', icon: BarChart3 },
  { href: '/demonetization', label: 'YPP Shield Pro', icon: ShieldAlert },
  { href: '/keywords', label: 'Keyword Explorer', icon: Search },
  { href: '/library', label: 'Swipe File & Watchlist', icon: Bookmark },
  { href: '/catalog', label: 'Tool Catalog & API', icon: Cpu },
  { href: '/console', label: 'API Keys & Credits', icon: KeyRound },
];

export function Sidebar({ cloudMode = false }: { cloudMode?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [authMe, setAuthMe] = useState<AuthMeState | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const refreshAuthMe = useCallback(async () => {
    if (!cloudMode) return;
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as AuthMeState;
      setAuthMe(data);
    } catch {
      // Non-fatal
    }
  }, [cloudMode]);

  useEffect(() => {
    let active = true;
    if (!cloudMode) {
      fetch('/api/health')
        .then((r) => r.json())
        .then((d) => {
          if (active && d?.ok) {
            setHealth(d);
          }
        })
        .catch(() => {});
    } else {
      refreshAuthMe();
    }
    return () => {
      active = false;
    };
  }, [pathname, cloudMode, refreshAuthMe]);

  useEffect(() => {
    if (!cloudMode) return;
    function onQuotaUpdated() {
      void refreshAuthMe();
    }
    window.addEventListener('clab:quota-updated', onQuotaUpdated);
    return () => {
      window.removeEventListener('clab:quota-updated', onQuotaUpdated);
    };
  }, [cloudMode, refreshAuthMe]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      setAuthMe({
        cloudMode: true,
        authenticated: false,
        user: null,
        workspace: null,
      });
      dispatchQuotaRefresh();
      setMobileOpen(false);
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const navItems = cloudMode
    ? [...BASE_NAV_ITEMS, { href: '/pricing', label: 'Pricing', icon: CreditCard }]
    : [
        ...BASE_NAV_ITEMS,
        { href: '/settings', label: 'BYOK Settings & MCP', icon: Settings },
      ];

  const workspace = authMe?.workspace ?? null;
  const isPro =
    workspace?.plan === 'pro' &&
    (!workspace.proExpiresAt || Date.parse(workspace.proExpiresAt) > Date.now());
  const auditsLimit = workspace?.freeAuditsLimit ?? 1;
  const auditsRemaining =
    workspace?.freeAuditsRemaining ??
    Math.max(0, auditsLimit - (workspace?.freeAuditsUsed ?? 0));
  const trialsLimit = workspace?.freeTrialsLimit ?? 3;
  const trialsRemaining =
    workspace?.freeTrialsRemaining ??
    Math.max(0, trialsLimit - (workspace?.freeTrialsUsed ?? 0));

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
              {cloudMode ? 'Cloud Intelligence' : 'Open-Source BYOK'}
            </div>
          </div>
        </Link>

        <nav className="space-y-1">
          {navItems.map((item) => {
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
        {cloudMode ? (
          <>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs">
              {authMe?.authenticated && authMe.user ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5 text-zinc-200">
                      <User className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                      <span className="truncate font-semibold">
                        {authMe.user.name || authMe.user.email}
                      </span>
                    </div>
                    {isPro && (
                      <span className="shrink-0 rounded-full border border-indigo-400/40 bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                        PRO
                      </span>
                    )}
                  </div>

                  {workspace && (
                    <div className="space-y-1 text-[11px] text-zinc-400">
                      {!isPro && (
                        <div className="font-medium text-zinc-300">
                          Audits: {auditsRemaining}/{auditsLimit} · Trials:{' '}
                          {trialsRemaining}/{trialsLimit}
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span>Balance</span>
                        <span className="font-mono font-semibold text-emerald-300">
                          {formatMicroUsd(workspace.balanceMicros)}
                        </span>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
                  >
                    <LogOut className="h-3 w-3" />
                    {signingOut ? 'Signing out...' : 'Sign Out'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] text-zinc-300">
                    1 Free Audit · 3 Free Trials
                  </div>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In / Start Free
                  </Link>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-2 text-[11px] text-zinc-500">
              <Link href="/pricing" className="hover:text-zinc-300">
                Pricing
              </Link>
              <span>·</span>
              <Link href="/terms" className="hover:text-zinc-300">
                Terms
              </Link>
              <span>·</span>
              <Link href="/privacy" className="hover:text-zinc-300">
                Privacy
              </Link>
            </div>
          </>
        ) : (
          <>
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
          </>
        )}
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
