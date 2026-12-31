'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  CreditCard,
  Flame,
  Hash,
  LogIn,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  Tv,
  User,
  X,
} from 'lucide-react';
import { formatCredits } from '@content-lab/cloud/client';
import { signOut } from '@content-lab/cloud/auth-client';
import {
  BrandMark,
  CommandPalette,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toast,
  type CommandPaletteItem,
} from '@content-lab/ui';
import { dispatchQuotaRefresh, type AuthMeSnapshot } from '@/lib/saas-bus';

const NAV_ITEMS = [
  {
    href: '/discover',
    label: 'Discover Outliers',
    icon: Flame,
    match: (p: string) => p === '/discover' || p.startsWith('/video/'),
  },
  { href: '/creator', label: 'Creator Desk', icon: Sparkles, match: (p: string) => p.startsWith('/creator') },
  {
    href: '/channel',
    label: 'Channel Explorer',
    icon: Tv,
    match: (p: string) => p.startsWith('/channel'),
  },
  {
    href: '/ypp-shield',
    label: 'YPP Safety Check',
    icon: ShieldCheck,
    match: (p: string) =>
      p.startsWith('/ypp-shield') || p.startsWith('/demonetization'),
  },
  {
    href: '/keywords',
    label: 'Keyword Ideas',
    icon: Hash,
    match: (p: string) => p.startsWith('/keywords'),
  },
  {
    href: '/saved',
    label: 'Saved & Watchlist',
    icon: Bookmark,
    match: (p: string) => p.startsWith('/saved') || p.startsWith('/library'),
  },
  {
    href: '/billing',
    label: 'Plan & Credits',
    icon: CreditCard,
    match: (p: string) => p.startsWith('/billing'),
  },
];

export function SaasSidebar() {
  const pathname = usePathname() || '/discover';
  const router = useRouter();
  const [authMe, setAuthMe] = useState<AuthMeSnapshot | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const paletteItems: CommandPaletteItem[] = NAV_ITEMS.map((item) => ({
    id: item.href,
    label: item.label,
    group: 'Workspace',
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
      router.push(`/ypp-shield?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push(`/discover?q=${encodeURIComponent(trimmed)}`);
    }
  }

  const loadAuth = useCallback(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthMeSnapshot | null) => {
        if (data) setAuthMe(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadAuth();
    window.addEventListener('clab:quota-updated', loadAuth);
    return () => {
      window.removeEventListener('clab:quota-updated', loadAuth);
    };
  }, [loadAuth]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  async function handleSignOut() {
    try {
      await signOut();
      dispatchQuotaRefresh();
      toast.success('Signed out.');
      router.push('/');
      router.refresh();
    } catch {
      toast.error('Unable to sign out right now.');
    }
  }

  const workspace = authMe?.workspace ?? null;
  const user = authMe?.user ?? null;
  const isPro = workspace?.plan === 'pro';

  const sidebarBody = (
    <div className="flex h-full flex-col bg-cl-surface">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-cl-border px-4">
        <Link
          href="/discover"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
        >
          <BrandMark size={30} />
          <span className="text-[15px] font-bold tracking-tight text-cl-ink" translate="no">
            Content Lab
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-cl-ink-muted hover:bg-cl-surface-subtle hover:text-cl-ink lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Primary Creator Navigation */}
      <nav aria-label="Workspace navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-3.5">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setPaletteOpen(true);
          }}
          className="mb-3 flex w-full items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-canvas px-2.5 py-2 text-xs text-cl-ink-muted transition-[border-color,color] duration-150 hover:border-cl-border-strong hover:text-cl-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Quick jump…</span>
          </span>
          <kbd className="shrink-0 rounded border border-cl-border bg-cl-surface px-1.5 py-0.5 font-mono text-[10px] text-cl-ink-secondary">
            ⌘K
          </kbd>
        </button>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
                active
                  ? 'bg-cl-accent-soft font-semibold text-cl-accent-ink'
                  : 'text-cl-ink-secondary hover:bg-cl-surface-subtle hover:text-cl-ink'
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

      {/* Footer: Credits & Account Card */}
      <div className="border-t border-cl-border p-3.5">
        {authMe?.authenticated && user && workspace ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-cl-ink-secondary">
                  Creator Credits
                </span>
                {isPro ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-cl-accent px-2 py-0.5 text-[10px] font-bold text-white">
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    PRO
                  </span>
                ) : (
                  <span className="rounded-full border border-cl-border bg-cl-surface px-2 py-0.5 text-[10px] font-semibold text-cl-ink-secondary">
                    Starter
                  </span>
                )}
              </div>

              <div className="mt-1 text-lg font-bold tabular-nums text-cl-ink">
                {formatCredits(workspace.balanceMicros)}
              </div>

              {!isPro && (
                <div className="mt-1.5 text-[11px] tabular-nums text-cl-ink-secondary">
                  {workspace.freeAuditsRemaining} Free Audit ·{' '}
                  {workspace.freeTrialsRemaining} Free Trials
                </div>
              )}

              <Link
                href="/billing"
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-cl-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
              >
                {isPro ? 'Manage Plan' : 'Add Credits / Upgrade'}
              </Link>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-surface px-3 py-2 text-left transition-colors hover:bg-cl-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {user.image ? (
                      <img
                        src={user.image}
                        alt={user.name || user.email}
                        referrerPolicy="no-referrer"
                        className="h-7 w-7 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cl-accent-soft text-xs font-bold text-cl-accent-ink">
                        {(user.name || user.email || 'C').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-cl-ink">
                        {user.name || 'Creator'}
                      </div>
                      <div className="truncate text-[11px] text-cl-ink-muted">
                        {user.email}
                      </div>
                    </div>
                  </div>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-cl-ink-muted"
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="top" className="w-52">
                <DropdownMenuLabel>Workspace Account</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => router.push('/account')}>
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  Account &amp; Plan
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => router.push('/billing')}>
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  Credits &amp; Billing
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={handleSignOut}
                  className="text-cl-danger focus:text-cl-danger"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5">
            <div className="text-xs font-semibold text-cl-ink">
              Claim your free starter pack
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-cl-ink-secondary">
              1 free YPP Safety Audit + 3 free research credits.
            </p>
            <div className="mt-3 flex flex-col gap-1.5">
              <Link
                href={`/login?mode=signup&next=${encodeURIComponent(pathname)}`}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-cl-accent px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-cl-accent-hover"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Start Free
              </Link>
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className="flex items-center justify-center rounded-xl border border-cl-border bg-cl-surface px-3 py-1.5 text-xs font-semibold text-cl-ink-secondary transition-colors hover:text-cl-ink"
              >
                Sign In
              </Link>
            </div>
          </div>
        )}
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
            ? `Run YPP Safety Check on “${q}”`
            : `Discover outliers for “${q}”`
        }
      />

      {/* Mobile Header Bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-cl-border bg-cl-surface px-4 lg:hidden">
        <Link href="/discover" className="flex items-center gap-2">
          <BrandMark size={26} />
          <span className="text-sm font-bold text-cl-ink" translate="no">
            Content Lab
          </span>
        </Link>
        <div className="flex items-center gap-2">
          {authMe?.authenticated && workspace && (
            <Link
              href="/billing"
              className="rounded-lg border border-cl-border bg-cl-surface-subtle px-2.5 py-1 text-[11px] font-semibold tabular-nums text-cl-ink"
            >
              {isPro ? 'PRO' : formatCredits(workspace.balanceMicros, { compact: true })}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg border border-cl-border bg-cl-surface p-1.5 text-cl-ink-secondary hover:text-cl-ink"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Desktop Fixed Sidebar (240px) */}
      <aside className="hidden w-[240px] shrink-0 border-r border-cl-border bg-cl-surface lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block">
        {sidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-[260px] max-w-[82vw] shadow-xl">
            {sidebarBody}
          </div>
        </div>
      )}
    </>
  );
}
