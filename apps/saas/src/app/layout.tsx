import type { Metadata, Viewport } from 'next';
import {
  Bricolage_Grotesque,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import type { ReactNode } from 'react';
import { Toaster } from '@content-lab/ui';
import { SaasShell } from '@/components/SaasShell';
import './globals.css';

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-cl-display',
  display: 'swap',
});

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
    'Spot 10x YouTube outliers scored against each channel baseline, run 9-signal YPP demonetization checks before publishing, and generate winning titles and hooks.',
};

export const viewport: Viewport = {
  themeColor: '#FAF9F6',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bricolageGrotesque.variable} ${plusJakartaSans.variable} ${jetBrainsMono.variable}`}
    >
      <body className="antialiased selection:bg-cl-accent/15 selection:text-cl-ink">
        <SaasShell>{children}</SaasShell>
        <Toaster theme="light" richColors />
      </body>
    </html>
  );
}
