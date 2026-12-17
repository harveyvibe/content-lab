import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { Toaster } from '@content-lab/ui';
import { OssSidebar } from '@/components/OssSidebar';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-cl-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-cl-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Content Lab — Open-Source YouTube Outlier & YPP Dev Workbench',
  description:
    'Local-first, zero-key YouTube Outlier Finder, Channel Breakdown, 9-Signal YPP Shield, Keyword Explorer, BYOK AI & Ollama Studio, and stdio MCP server.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-cl-canvas font-sans text-cl-ink antialiased selection:bg-cl-accent/30 selection:text-white">
        <div className="flex min-h-screen flex-col lg:flex-row">
          <OssSidebar />
          <main className="flex-1 overflow-x-hidden">
            <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              {children}
            </div>
          </main>
        </div>
        <Toaster theme="dark" />
      </body>
    </html>
  );
}
