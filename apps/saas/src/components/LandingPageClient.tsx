'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  CheckCircle2,
  Flame,
  LayoutDashboard,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { PublicTopbar } from './PublicTopbar';

const QUICK_EXAMPLES = [
  { label: 'AI coding agents', mode: 'niche' as const },
  { label: '@Fireship', mode: 'audit' as const },
  { label: 'home gym setup', mode: 'niche' as const },
];

const MINI_BARS = [
  { label: '14d', height: 34, tone: 'bg-slate-200' },
  { label: '11d', height: 42, tone: 'bg-slate-200' },
  { label: '9d', height: 28, tone: 'bg-slate-200' },
  { label: '7d', height: 92, tone: 'bg-cl-warm' },
  { label: '4d', height: 48, tone: 'bg-emerald-500' },
  { label: '2d', height: 78, tone: 'bg-cl-accent' },
];

export function LandingPageClient({
  initialAuthenticated = false,
}: {
  initialAuthenticated?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [intent, setIntent] = useState<'niche' | 'audit'>('niche');

  function navigateWithQuery(rawQuery: string, targetIntent: 'niche' | 'audit') {
    const trimmed = rawQuery.trim();
    const looksLikeChannel =
      trimmed.startsWith('@') ||
      trimmed.includes('youtube.com/') ||
      /^UC[A-Za-z0-9_-]{22}$/.test(trimmed);

    const effectiveIntent = looksLikeChannel ? 'audit' : targetIntent;
    const basePath = effectiveIntent === 'audit' ? '/ypp-shield' : '/discover';
    const destination = trimmed
      ? `${basePath}?q=${encodeURIComponent(trimmed)}`
      : basePath;

    if (initialAuthenticated) {
      router.push(destination);
    } else {
      router.push(
        `/login?mode=signup&next=${encodeURIComponent(destination)}`,
      );
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    navigateWithQuery(query, intent);
  }

  return (
    <div className="min-h-screen bg-cl-canvas text-cl-ink">
      <PublicTopbar initialAuthenticated={initialAuthenticated} />

      <main id="main-content">
        {/* Hero */}
        <section className="border-b border-cl-border bg-cl-surface">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div className="lg:col-span-7">
              {initialAuthenticated && (
                <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cl-accent/25 bg-cl-accent-soft px-3.5 py-1.5 text-xs font-semibold text-cl-accent-ink">
                  <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                  You are signed in.
                  <Link href="/discover" className="underline">
                    Jump into your workspace
                  </Link>
                </div>
              )}

              <h1 className="max-w-xl text-4xl font-extrabold tracking-tight text-cl-ink sm:text-5xl sm:leading-[1.08]">
                Find breakout YouTube ideas and protect your monetization
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-cl-ink-secondary">
                Score every video against its own channel baseline to uncover true 3x to 50x outliers, run 9-signal YPP safety checks before publishing, and generate winning title and thumbnail angles in minutes.
              </p>

              {/* Interactive Try-Now Search Bar */}
              <div className="mt-7 max-w-xl">
                <div className="mb-2.5 inline-flex rounded-xl border border-cl-border bg-cl-surface-subtle p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setIntent('niche')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                      intent === 'niche'
                        ? 'bg-cl-surface text-cl-ink shadow-xs'
                        : 'text-cl-ink-secondary hover:text-cl-ink'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5 text-cl-warm" aria-hidden="true" />
                    Find Niche Outliers
                  </button>
                  <button
                    type="button"
                    onClick={() => setIntent('audit')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                      intent === 'audit'
                        ? 'bg-cl-surface text-cl-ink shadow-xs'
                        : 'text-cl-ink-secondary hover:text-cl-ink'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                    Check Channel YPP Safety
                  </button>
                </div>

                <form
                  onSubmit={handleSubmit}
                  className="flex flex-col gap-2.5 sm:flex-row"
                >
                  <div className="relative flex-1">
                    <label htmlFor="hero-try-search" className="sr-only">
                      Enter a YouTube niche or channel handle
                    </label>
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cl-ink-muted"
                      aria-hidden="true"
                    />
                    <input
                      id="hero-try-search"
                      name="q"
                      type="text"
                      autoComplete="off"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={
                        intent === 'niche'
                          ? 'Try a niche like “personal finance” or “home espresso”…'
                          : 'Paste a channel @handle or YouTube URL…'
                      }
                      className="h-12 w-full rounded-xl border border-cl-border-strong bg-cl-surface pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl bg-cl-accent px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
                  >
                    {intent === 'niche' ? 'Explore Outliers' : 'Run Free Audit'}
                  </button>
                </form>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-cl-ink-muted">Try now:</span>
                  {QUICK_EXAMPLES.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigateWithQuery(item.label, item.mode)}
                      className="rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 font-medium text-cl-ink-secondary transition-colors hover:border-cl-border-strong hover:text-cl-ink"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-cl-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                  1 free YPP Safety Audit included
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                  3 free research credits on signup
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                  No credit card required
                </span>
              </div>
            </div>

            {/* Hero Right: Crisp Studio Preview Composition */}
            <div className="lg:col-span-5">
              <div
                className="rounded-3xl border border-cl-border bg-cl-canvas p-4 sm:p-5"
                style={{ boxShadow: 'var(--cl-card-shadow-hover)' }}
              >
                {/* Live-feel Outlier Card Preview */}
                <div className="rounded-2xl border border-cl-border bg-cl-surface p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-cl-warm-soft px-2.5 py-0.5 text-xs font-bold tabular-nums text-cl-warm ring-1 ring-cl-warm/25">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      8.4x Breakout
                    </span>
                    <span className="text-xs font-medium tabular-nums text-cl-ink-muted">
                      Rank 1 of 10
                    </span>
                  </div>

                  <p className="mt-3 text-sm font-bold leading-snug text-cl-ink">
                    I Rebuilt My Entire Desk Setup With $300 — Here&apos;s What Actually Mattered
                  </p>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle p-2.5 text-xs tabular-nums">
                    <div>
                      <div className="text-[11px] text-cl-ink-muted">Views</div>
                      <div className="mt-0.5 font-bold text-cl-ink">412K</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-cl-ink-muted">Channel Median</div>
                      <div className="mt-0.5 font-semibold text-cl-ink-secondary">49K</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-cl-ink-muted">Velocity</div>
                      <div className="mt-0.5 font-bold text-cl-success">3.2K/hr</div>
                    </div>
                  </div>
                </div>

                {/* Compact YPP Safety Preview */}
                <div className="mt-3 flex items-center justify-between gap-4 rounded-2xl border border-cl-border bg-cl-surface p-4">
                  <div className="flex items-center gap-3">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                      <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90" aria-hidden="true">
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          fill="none"
                          stroke="#E2E8F0"
                          strokeWidth="4.5"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          fill="none"
                          stroke="#059669"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeDasharray="125.6"
                          strokeDashoffset="7.5"
                        />
                      </svg>
                      <span className="absolute text-xs font-extrabold tabular-nums text-cl-ink">
                        94
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-cl-ink">
                          YPP Safety Score
                        </span>
                        <span className="rounded-full bg-cl-success-soft px-2 py-0.5 text-[10px] font-bold text-cl-success">
                          Safe
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-cl-ink-secondary">
                        9 of 9 signals clear for publishing
                      </p>
                    </div>
                  </div>
                  <ShieldCheck className="h-5 w-5 shrink-0 text-cl-success" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Product Showcase Panels */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
              Built for creators who want repeatable hits without risking revenue
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-cl-ink-secondary">
              Every tool is designed around real publishing decisions: what topic to film next, how to package the title and thumbnail, and whether your draft passes YouTube&apos;s monetization checks.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {/* Panel 1: Outlier Multipliers */}
            <article
              className="flex flex-col justify-between rounded-3xl border border-cl-border bg-cl-surface p-6"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cl-warm-soft text-cl-warm">
                  <TrendingUp className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-cl-ink">
                  Outlier Multipliers
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-cl-ink-secondary">
                  Stop chasing raw view counts from massive channels. Compare every upload against its creator&apos;s trimmed median baseline to find formats that punch above their weight.
                </p>
              </div>

              <div className="mt-6 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="mb-3 flex items-center justify-between text-[11px] font-medium text-cl-ink-secondary">
                  <span>Recent uploads vs. median</span>
                  <span className="font-semibold text-cl-accent">1.0x baseline</span>
                </div>
                <div className="relative flex h-24 items-end gap-2 pt-4">
                  <div className="pointer-events-none absolute inset-x-0 bottom-10 border-t border-dashed border-cl-accent/70" />
                  {MINI_BARS.map((bar) => (
                    <div key={bar.label} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className={`w-full rounded-t-md ${bar.tone}`}
                        style={{ height: `${bar.height}%` }}
                      />
                      <span className="text-[10px] tabular-nums text-cl-ink-muted">
                        {bar.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </article>

            {/* Panel 2: 9-Signal YPP Safety Gauge */}
            <article
              id="ypp-safety"
              className="flex flex-col justify-between rounded-3xl border border-cl-border bg-cl-surface p-6 scroll-mt-24"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cl-success-soft text-cl-success">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-cl-ink">
                  9-Signal YPP Safety Gauge
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-cl-ink-secondary">
                  Detect repetitive thumbnails, templated titles, boilerplate hooks, and cadence spikes before YouTube flags your channel—plus flight-check drafts prior to upload.
                </p>
              </div>

              <div className="mt-6 space-y-2 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-cl-surface px-3 py-2">
                  <span className="font-medium text-cl-ink">Thumbnail variety</span>
                  <span className="rounded-full bg-cl-success-soft px-2 py-0.5 text-[10px] font-bold text-cl-success">
                    Safe
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-cl-surface px-3 py-2">
                  <span className="font-medium text-cl-ink">Title pattern overlap</span>
                  <span className="rounded-full bg-cl-warning-soft px-2 py-0.5 text-[10px] font-bold text-cl-warning">
                    Caution
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-cl-surface px-3 py-2">
                  <span className="font-medium text-cl-ink">Opening script originality</span>
                  <span className="rounded-full bg-cl-success-soft px-2 py-0.5 text-[10px] font-bold text-cl-success">
                    Safe
                  </span>
                </div>
              </div>
            </article>

            {/* Panel 3: AI Packaging Studio */}
            <article
              className="flex flex-col justify-between rounded-3xl border border-cl-border bg-cl-surface p-6"
              style={{ boxShadow: 'var(--cl-card-shadow)' }}
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cl-accent-soft text-cl-accent">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-cl-ink">
                  AI Packaging Studio
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-cl-ink-secondary">
                  Understand why an outlier clicked in seconds. Get visual thumbnail critiques, 8 adapted title archetypes for your niche, and 30-second opening hook templates—ready out of the box.
                </p>
              </div>

              <div className="mt-6 space-y-2 rounded-2xl border border-cl-border bg-cl-surface-subtle p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-cl-ink">Thumbnail CTR Audit</span>
                  <span className="font-mono text-xs font-bold tabular-nums text-cl-accent">
                    91 / 100
                  </span>
                </div>
                <div className="rounded-xl border border-cl-border bg-cl-surface p-2.5">
                  <span className="rounded bg-cl-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-cl-accent-ink">
                    Contrarian Angle
                  </span>
                  <p className="mt-1 font-medium text-cl-ink">
                    Why 90% of Budget Home Studios Sound Worse After Upgrading
                  </p>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Clean Pricing Preview */}
        <section className="border-t border-cl-border bg-cl-surface py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
                  Simple creator pricing with zero surprises
                </h2>
                <p className="mt-2 text-sm text-cl-ink-secondary">
                  Start free, top up non-expiring Creator Credits whenever you need, or go unlimited with Creator Pro. Empty results cost 0 credits.
                </p>
              </div>
              <Link
                href="/pricing"
                className="text-sm font-semibold text-cl-accent hover:underline"
              >
                See full credit breakdown
              </Link>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              <div className="flex flex-col justify-between rounded-3xl border border-cl-border bg-cl-canvas p-6">
                <div>
                  <div className="text-sm font-semibold text-cl-ink">Free Starter</div>
                  <div className="mt-2 text-3xl font-extrabold tabular-nums text-cl-ink">
                    $0
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    1 full YPP Safety Audit plus 3 free research credits to test your niche and competitors immediately.
                  </p>
                </div>
                <Link
                  href="/login?mode=signup"
                  className="mt-6 inline-flex items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2.5 text-xs font-semibold text-cl-ink transition-colors hover:bg-cl-surface-subtle"
                >
                  Start Free
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-3xl border border-cl-border bg-cl-canvas p-6">
                <div>
                  <div className="text-sm font-semibold text-cl-ink">Credit Packs</div>
                  <div className="mt-2 flex items-baseline gap-1 text-3xl font-extrabold tabular-nums text-cl-ink">
                    From $5
                    <span className="text-xs font-medium text-cl-ink-muted">
                      / 5,000 credits
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    Pay only when you research. 5,000 credits cover ~330 YPP safety audits or 625 outlier searches and never expire.
                  </p>
                </div>
                <Link
                  href="/pricing"
                  className="mt-6 inline-flex items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2.5 text-xs font-semibold text-cl-ink transition-colors hover:bg-cl-surface-subtle"
                >
                  View Credit Packs
                </Link>
              </div>

              <div
                className="flex flex-col justify-between rounded-3xl border-2 border-cl-accent bg-cl-surface p-6"
                style={{ boxShadow: 'var(--cl-card-shadow)' }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-cl-ink">Creator Pro</span>
                    <span className="rounded-full bg-cl-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-cl-accent-ink">
                      Most Popular
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1 text-3xl font-extrabold tabular-nums text-cl-ink">
                    $15
                    <span className="text-xs font-medium text-cl-ink-muted">/ month</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    Unlimited outlier searches, channel deep dives, pre-publish YPP flight checks, and included AI Packaging Studio.
                  </p>
                </div>
                <Link
                  href="/login?mode=signup&next=%2Fbilling"
                  className="mt-6 inline-flex items-center justify-center rounded-xl bg-cl-accent px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-cl-accent-hover"
                >
                  Start Creator Pro
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-cl-border bg-cl-canvas">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-cl-ink-muted sm:px-6">
          <div className="flex items-center gap-2 font-semibold text-cl-ink" translate="no">
            <Flame className="h-4 w-4 text-cl-accent" aria-hidden="true" />
            Content Lab
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/pricing" className="hover:text-cl-ink">
              Pricing
            </Link>
            <Link href="/terms" className="hover:text-cl-ink">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-cl-ink">
              Privacy
            </Link>
            <Link href="/login" className="hover:text-cl-ink">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
