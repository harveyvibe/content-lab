import type { Metadata } from 'next';
import { isCloudMode } from '@content-lab/core';
import './globals.css';
import { Sidebar } from '@/components/Sidebar';
import { CloudModeProvider, PaywallModal } from '@/components/PaywallModal';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Content Lab — Open-Source YouTube Outlier & Creator Intelligence',
  description:
    'Free, local-first, BYOK alternative to YTOutlier, 1of10, and vidIQ. Find breakout YouTube outliers, analyze channels, research keywords, and run AI packaging audits.',
  icons: {
    icon: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cloudMode = isCloudMode();

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090b] text-zinc-100">
        <CloudModeProvider cloudMode={cloudMode}>
          <div className="flex min-h-screen flex-col lg:flex-row">
            <Sidebar cloudMode={cloudMode} />
            <main className="min-w-0 flex-1">
              <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                {children}
              </div>
            </main>
          </div>
          <PaywallModal cloudMode={cloudMode} />
        </CloudModeProvider>
      </body>
    </html>
  );
}
