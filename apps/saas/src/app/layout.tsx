import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { Toaster } from '@content-lab/ui';
import { SaasShell } from '@/components/SaasShell';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-cl-sans',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-cl-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Content Lab — YouTube Outlier Discovery & YPP Monetization Shield',
  description:
    'Find breakout YouTube video ideas before your niche catches on, run 9-signal YPP safety checks before publishing, and remix winning titles and thumbnails with AI.',
};

export const viewport: Viewport = {
  themeColor: '#F8FAFC',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetBrainsMono.variable}`}
    >
      <body className="antialiased">
        <SaasShell>{children}</SaasShell>
        <Toaster theme="light" richColors />
      </body>
    </html>
  );
}
