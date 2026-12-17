'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Flame, LayoutDashboard } from 'lucide-react';
import type { AuthMeSnapshot } from '@/lib/saas-bus';

export function PublicTopbar({
  initialAuthenticated = false,
}: {
  initialAuthenticated?: boolean;
}) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthMeSnapshot | null) => {
        if (active && data) {
          setAuthenticated(Boolean(data.authenticated));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-cl-border bg-cl-surface/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href={authenticated ? '/discover' : '/'}
          className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 rounded-lg"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cl-accent text-white shadow-xs">
            <Flame className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-base font-bold tracking-tight text-cl-ink" translate="no">
            Content Lab
          </span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-6 text-sm font-medium text-cl-ink-secondary md:flex">
          <Link href="/#features" className="transition-colors hover:text-cl-ink">
            Features
          </Link>
          <Link href="/#ypp-safety" className="transition-colors hover:text-cl-ink">
            YPP Safety
          </Link>
          <Link href="/pricing" className="transition-colors hover:text-cl-ink">
            Pricing
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          {authenticated ? (
            <Link
              href="/discover"
              className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
            >
              <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
              Open Workspace
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-cl-ink-secondary transition-colors hover:bg-cl-surface-subtle hover:text-cl-ink"
              >
                Sign In
              </Link>
              <Link
                href="/login?mode=signup"
                className="rounded-xl bg-cl-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
              >
                Start Free
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
