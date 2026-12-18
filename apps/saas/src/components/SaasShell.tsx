'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { PublicTopbar } from './PublicTopbar';
import { SaasSidebar } from './SaasSidebar';
import { UpgradeModal } from './UpgradeModal';

function isPublicShellRoute(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/pricing' ||
    pathname === '/terms' ||
    pathname === '/privacy' ||
    pathname.startsWith('/audit/')
  );
}

export function SaasShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const isLanding = pathname === '/';
  const isPublic = isPublicShellRoute(pathname);

  if (isLanding) {
    return (
      <>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-cl-accent focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        {children}
        <UpgradeModal />
      </>
    );
  }

  if (isPublic) {
    return (
      <div className="min-h-screen bg-cl-canvas text-cl-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-cl-accent focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        <PublicTopbar />
        <main
          id="main-content"
          className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10"
        >
          {children}
        </main>
        <UpgradeModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cl-canvas text-cl-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-cl-accent focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <SaasSidebar />
      <div className="lg:pl-[240px]">
        <main
          id="main-content"
          className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>
      <UpgradeModal />
    </div>
  );
}
