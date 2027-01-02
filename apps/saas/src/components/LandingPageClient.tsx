'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Flame,
  LayoutDashboard,
  Minus,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import { type CheckoutPackId } from '@content-lab/cloud/client';
import { AnimatedNumber, BrandMark } from '@content-lab/ui';
import { CheckoutConfirmModal } from './CheckoutConfirmModal';
import { PublicTopbar } from './PublicTopbar';

const QUICK_EXAMPLES = [
  { label: 'AI coding agents', mode: 'niche' as const },
  { label: '@Fireship', mode: 'audit' as const },
  { label: 'home desk setup', mode: 'niche' as const },
];

type SpecimenTab = 'outlier' | 'ypp' | 'packaging';

const OUTLIER_SPECIMENS = [
  {
    id: 'desk',
    niche: 'Desk Setup',
    title:
      'I Rebuilt My Entire Desk Setup With $300 — What Actually Mattered',
    multiplier: 8.4,
    viewsK: 412,
    medianK: 49,
    vphK: 3.2,
    rank: '1 of 10',
    barPct: 84,
  },
  {
    id: 'ai',
    niche: 'AI Coding',
    title: 'I Replaced My 4-Tool Dev Stack With One Local MCP Workflow',
    multiplier: 14.2,
    viewsK: 682,
    medianK: 48,
    vphK: 5.8,
    rank: '1 of 10',
    barPct: 96,
  },
  {
    id: 'finance',
    niche: 'Finance',
    title: 'Why $100K/Year Feels Broke in 2026 (Real Budget Breakdown)',
    multiplier: 6.1,
    viewsK: 295,
    medianK: 48,
    vphK: 2.4,
    rank: '2 of 10',
    barPct: 68,
  },
] as const;

const PACKAGING_ARCHETYPES = [
  {
    id: 'contrarian',
    label: 'Contrarian',
    title: 'Why 90% of Budget Home Studios Sound Worse After Upgrading',
    hook: '“I spent $1,400 upgrading my mic chain last month and my audio got noticeably worse. Here is the one acoustic trap nobody tests.”',
  },
  {
    id: 'cost',
    label: 'Cost Breakdown',
    title: 'I Audited 50 Viral Desk Setups. Only 3 Upgrades Drove Retention.',
    hook: '“Every setup video pushes the same $800 desk shelf. When we tracked viewer drop-off across 50 videos, three $40 fixes beat all of them.”',
  },
  {
    id: 'mistake',
    label: 'Mistake Autopsy',
    title: 'Stop Buying Studio Lights Before Fixing This 10-Second Camera Setting',
    hook: '“Before you order another softbox, look at this side-by-side frame shot with the exact same $35 bulb.”',
  },
] as const;

const PAYG_OPTIONS = [
  { id: 'pack_5', label: '$5', price: 5, credits: 5000, audits: 333, searches: 625 },
  { id: 'pack_20', label: '$20', price: 20, credits: 20000, audits: 1333, searches: 2500 },
  { id: 'pack_50', label: '$50', price: 50, credits: 50000, audits: 3333, searches: 6250 },
] as const;

const COMPARISON_ROWS = [
  {
    feature: 'Channel-baseline outlier multiplier (trimmed median)',
    legacy: 'Paid add-on',
    pro: true,
    payg: '8 credits ($0.008)',
    oss: 'Free local',
  },
  {
    feature: '9-signal YPP demonetization audit + thumbnail dHash',
    legacy: false,
    pro: true,
    payg: '15 credits ($0.015)',
    oss: 'Free local',
  },
  {
    feature: 'Pre-publish draft flight check (PNG/WebP/JPEG upload)',
    legacy: false,
    pro: true,
    payg: '12 credits ($0.012)',
    oss: 'Free local',
  },
  {
    feature: 'AI Packaging Studio (vision audit, 8 titles, 3 hooks)',
    legacy: 'Marked-up credits',
    pro: 'Included',
    payg: '20 credits ($0.02)',
    oss: 'BYOK / Ollama',
  },
  {
    feature: 'Most Replayed retention peaks + Comment Idea Miner',
    legacy: 'Separate tools',
    pro: true,
    payg: '4–5 credits',
    oss: 'Free local',
  },
  {
    feature: 'Zero-setup hosted proxies & instant web access',
    legacy: true,
    pro: true,
    payg: true,
    oss: 'Self-hosted',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'How is Content Lab different from vidIQ or 1of10?',
    a: 'Outlier tools stop at finding high-view videos, and SEO tools rely on generic keyword volume. Content Lab scores every video against its own channel’s leave-one-out trimmed median (isolating Long-form from Shorts), then runs a 9-signal YPP Safety Audit and AI Packaging Studio in the same workflow for $15/mo or $5 pay-as-you-go.',
  },
  {
    q: 'Does YPP Shield guarantee YouTube monetization approval?',
    a: 'No external tool controls YouTube’s human reviewers. YPP Shield measures the 9 repetitive and templated signals that routinely trigger demonetization—including visual thumbnail dHash clustering, repeated title templates, boilerplate openings, and upload cadence spikes—so you fix high-risk drafts before publishing.',
  },
  {
    q: 'What happens if a search returns zero results or fails?',
    a: 'You pay nothing. Content Lab enforces a Miss = 0 Credits rule automatically: empty lookups and failed upstream runs refund or charge zero credits.',
  },
  {
    q: 'Do pay-as-you-go Creator Credits expire?',
    a: 'Never. Buy a $5 Starter Pack (5,000 credits) once and use it over weeks or months whenever you research a video or audit a draft.',
  },
  {
    q: 'What is the difference between the Open-Source edition and Hosted SaaS?',
    a: 'The Open-Source Dev Edition (AGPL-3.0) runs locally on your machine with SQLite, local Ollama or BYOK API keys, stdio MCP, and the clab CLI for $0. Hosted Creator SaaS gives you instant web access, managed AI included in Creator Pro, hosted proxy reliability, shareable /audit reports, and zero local setup.',
  },
];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function LandingPageClient({
  initialAuthenticated = false,
}: {
  initialAuthenticated?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [intent, setIntent] = useState<'niche' | 'audit'>('niche');
  const [specimenTab, setSpecimenTab] = useState<SpecimenTab>('outlier');
  const [outlierIdx, setOutlierIdx] = useState(0);
  const [yppFixed, setYppFixed] = useState(false);
  const [packagingIdx, setPackagingIdx] = useState(0);
  const [paygIdx, setPaygIdx] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedPack, setSelectedPack] = useState<CheckoutPackId | null>(null);

  const activeOutlier = OUTLIER_SPECIMENS[outlierIdx] ?? OUTLIER_SPECIMENS[0];
  const activePackaging =
    PACKAGING_ARCHETYPES[packagingIdx] ?? PACKAGING_ARCHETYPES[0];
  const activePayg = PAYG_OPTIONS[paygIdx] ?? PAYG_OPTIONS[0];

  const yppScore = yppFixed ? 94 : 41;
  const yppCircumference = 2 * Math.PI * 36;
  const yppDashOffset = yppCircumference * (1 - yppScore / 100);

  function navigateWithQuery(
    rawQuery: string,
    targetIntent: 'niche' | 'audit',
  ) {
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
        {/* 1. ATTENTION HERO — Editorial Split + Interactive Studio Specimen */}
        <section className="border-b border-cl-border">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:py-20">
            {/* Hero Left: Direct-Response Attention Copy & Primary Action */}
            <div className="lg:col-span-7">
              {initialAuthenticated && (
                <div className="mb-5 inline-flex items-center gap-2 rounded-xl border border-cl-border bg-cl-surface px-3 py-1.5 text-xs font-medium text-cl-ink-secondary">
                  <LayoutDashboard
                    className="h-3.5 w-3.5 text-cl-accent"
                    aria-hidden="true"
                  />
                  Signed in.
                  <Link
                    href="/discover"
                    className="font-semibold text-cl-accent hover:underline"
                  >
                    Open your workspace →
                  </Link>
                </div>
              )}

              <h1 className="font-display max-w-[16ch] text-4xl font-extrabold leading-[1.03] tracking-[-0.03em] text-cl-ink sm:text-5xl lg:text-[56px]">
                Film proven 10x outliers. Catch YPP risks before you publish.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-cl-ink-secondary sm:text-[17px]">
                Content Lab scores every video against its own channel baseline
                to surface real breakout formats, scans 9 monetization signals
                including visual thumbnail similarity, and remixes winning
                titles in seconds.
              </p>

              {/* Primary Interactive Action Box */}
              <div className="mt-8 max-w-xl">
                <div
                  role="tablist"
                  aria-label="Choose research action"
                  className="mb-3 inline-flex rounded-xl border border-cl-border bg-cl-surface-subtle p-1 text-xs font-semibold"
                >
                  {(
                    [
                      {
                        id: 'niche' as const,
                        label: 'Spot 10x Outliers',
                        icon: Flame,
                        iconClass: 'text-cl-accent',
                      },
                      {
                        id: 'audit' as const,
                        label: 'Run Free YPP Audit',
                        icon: ShieldCheck,
                        iconClass: 'text-cl-success',
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = intent === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setIntent(tab.id)}
                        className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition-colors ${
                          active
                            ? 'text-cl-ink'
                            : 'text-cl-ink-secondary hover:text-cl-ink'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="hero-intent-pill"
                            transition={{
                              type: 'spring',
                              duration: 0.3,
                              bounce: 0.12,
                            }}
                            className="absolute inset-0 rounded-lg border border-cl-border bg-cl-surface"
                          />
                        )}
                        <Icon
                          className={`relative z-10 h-3.5 w-3.5 ${tab.iconClass}`}
                          aria-hidden="true"
                        />
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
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
                          ? 'Type a niche like “home espresso” or “AI agents”…'
                          : 'Paste your channel @handle or YouTube URL…'
                      }
                      className="h-12 w-full rounded-xl border border-cl-border-strong bg-cl-surface pl-10 pr-4 text-sm text-cl-ink placeholder:text-cl-ink-muted transition-colors focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-cl-accent px-6 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
                  >
                    {intent === 'niche'
                      ? 'Find Breakout Videos'
                      : 'Check My Channel Free'}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-cl-ink-muted">Try instant query:</span>
                  {QUICK_EXAMPLES.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigateWithQuery(item.label, item.mode)}
                      className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 font-medium text-cl-ink-secondary transition-[transform,border-color,color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:border-cl-border-strong hover:text-cl-ink"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Concrete Proof Strip (First Screen Mobile + Desktop) */}
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-cl-border pt-5 text-xs font-medium text-cl-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-cl-success"
                    aria-hidden="true"
                  />
                  1 free 9-signal YPP audit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-cl-success"
                    aria-hidden="true"
                  />
                  3 free research runs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-cl-success"
                    aria-hidden="true"
                  />
                  Miss = 0 credits · No card required
                </span>
              </div>
            </div>

            {/* Hero Right: Single High-Contrast Interactive Studio Specimen (Dark Monitor) */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-[#272622] bg-[#121210] text-[#F5F4F0]">
                {/* Specimen Top Chrome */}
                <div className="flex items-center justify-between gap-2 border-b border-[#272622] px-4 py-3">
                  <div
                    role="tablist"
                    aria-label="Interactive product preview"
                    className="inline-flex items-center gap-1"
                  >
                    {(
                      [
                        { id: 'outlier' as const, label: 'Outlier' },
                        { id: 'ypp' as const, label: 'YPP Shield' },
                        { id: 'packaging' as const, label: 'AI Studio' },
                      ] as const
                    ).map((tab) => {
                      const active = specimenTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSpecimenTab(tab.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#D63B1A] text-white'
                              : 'text-[#A8A49B] hover:bg-[#1E1D1A] hover:text-[#F5F4F0]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] text-[#8C877D]">
                    Interactive sample
                  </span>
                </div>

                {/* Specimen Body */}
                <div className="min-h-[310px] p-5">
                  <AnimatePresence mode="wait" initial={false}>
                    {specimenTab === 'outlier' && (
                      <motion.div
                        key="specimen-outlier"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex gap-1.5">
                            {OUTLIER_SPECIMENS.map((item, idx) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setOutlierIdx(idx)}
                                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  outlierIdx === idx
                                    ? 'bg-[#262521] text-[#F5F4F0]'
                                    : 'text-[#8C877D] hover:text-[#F5F4F0]'
                                }`}
                              >
                                {item.niche}
                              </button>
                            ))}
                          </div>
                          <span className="font-mono text-[11px] text-[#A8A49B]">
                            Rank {activeOutlier.rank}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between gap-3 pt-1">
                          <div className="inline-flex items-baseline gap-1 font-mono text-4xl font-extrabold text-[#FF8364]">
                            <AnimatedNumber
                              value={activeOutlier.multiplier}
                              format={{
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              }}
                              suffix="x"
                            />
                            <span className="font-sans text-xs font-semibold text-[#A8A49B]">
                              above channel median
                            </span>
                          </div>
                        </div>

                        <p className="text-sm font-semibold leading-snug text-[#F5F4F0]">
                          {activeOutlier.title}
                        </p>

                        {/* Baseline Ratio Bar */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-[#8C877D]">
                            <span>1.0x channel median</span>
                            <span className="text-[#FFA88F]">Breakout zone</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#242320]">
                            <motion.div
                              className="h-full rounded-full bg-[#D63B1A]"
                              initial={false}
                              animate={{ width: `${activeOutlier.barPct}%` }}
                              transition={{ duration: 0.35, ease: EASE_OUT }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3 border-t border-[#242320] pt-4 font-mono">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-[#8C877D]">
                              Views
                            </div>
                            <div className="mt-1 text-base font-bold text-[#F5F4F0]">
                              <AnimatedNumber
                                value={activeOutlier.viewsK}
                                suffix="K"
                              />
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-[#8C877D]">
                              Median
                            </div>
                            <div className="mt-1 text-base font-semibold text-[#A8A49B]">
                              <AnimatedNumber
                                value={activeOutlier.medianK}
                                suffix="K"
                              />
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-[#8C877D]">
                              Velocity
                            </div>
                            <div className="mt-1 text-base font-bold text-[#34D399]">
                              <AnimatedNumber
                                value={activeOutlier.vphK}
                                format={{
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 1,
                                }}
                                suffix="K/hr"
                              />
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {specimenTab === 'ypp' && (
                      <motion.div
                        key="specimen-ypp"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="space-y-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#A8A49B]">
                            Pre-Publish Draft Simulation
                          </span>
                          <div className="inline-flex rounded-lg border border-[#2C2B27] bg-[#1A1917] p-0.5 text-[11px] font-semibold">
                            <button
                              type="button"
                              onClick={() => setYppFixed(false)}
                              className={`rounded-md px-2.5 py-1 transition-colors ${
                                !yppFixed
                                  ? 'bg-[#BE123C] text-white'
                                  : 'text-[#8C877D] hover:text-[#F5F4F0]'
                              }`}
                            >
                              Risky Draft
                            </button>
                            <button
                              type="button"
                              onClick={() => setYppFixed(true)}
                              className={`rounded-md px-2.5 py-1 transition-colors ${
                                yppFixed
                                  ? 'bg-[#047857] text-white'
                                  : 'text-[#8C877D] hover:text-[#F5F4F0]'
                              }`}
                            >
                              After Fixes
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 border-b border-[#242320] pb-4">
                          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
                            <svg
                              viewBox="0 0 88 88"
                              className="h-20 w-20 -rotate-90"
                              aria-hidden="true"
                            >
                              <circle
                                cx="44"
                                cy="44"
                                r="36"
                                fill="none"
                                stroke="#272622"
                                strokeWidth="7"
                              />
                              <motion.circle
                                cx="44"
                                cy="44"
                                r="36"
                                fill="none"
                                stroke={yppFixed ? '#34D399' : '#FB7185'}
                                strokeWidth="7"
                                strokeLinecap="round"
                                strokeDasharray={yppCircumference}
                                initial={false}
                                animate={{ strokeDashoffset: yppDashOffset }}
                                transition={{ duration: 0.4, ease: EASE_OUT }}
                              />
                            </svg>
                            <span className="absolute font-mono text-xl font-extrabold text-[#F5F4F0]">
                              <AnimatedNumber value={yppScore} />
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#F5F4F0]">
                                YPP Safety Score
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                  yppFixed
                                    ? 'bg-[#047857]/25 text-[#34D399]'
                                    : 'bg-[#BE123C]/25 text-[#FDA4AF]'
                                }`}
                              >
                                {yppFixed ? 'Safe' : 'High Risk'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-[#A8A49B]">
                              {yppFixed
                                ? 'All 9 monetization signals clear. Safe to schedule.'
                                : '3 repetitive signals flagged. Publishing risks YPP review.'}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="flex items-center justify-between py-1">
                            <span className="text-[#D6D3CB]">
                              Thumbnail visual dHash variety
                            </span>
                            {yppFixed ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[#34D399]">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Clear
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono text-[#FDA4AF]">
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                78% overlap
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between border-t border-[#242320] py-1.5">
                            <span className="text-[#D6D3CB]">
                              Title template repetition
                            </span>
                            {yppFixed ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[#34D399]">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Clear
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono text-[#FCD34D]">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                6 of 10 match
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between border-t border-[#242320] py-1.5">
                            <span className="text-[#D6D3CB]">
                              Opening 30s hook originality
                            </span>
                            {yppFixed ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[#34D399]">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Clear
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono text-[#FDA4AF]">
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Boilerplate
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {specimenTab === 'packaging' && (
                      <motion.div
                        key="specimen-packaging"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="space-y-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A8A49B]">
                            <Sparkles
                              className="h-3.5 w-3.5 text-[#FF8364]"
                              aria-hidden="true"
                            />
                            Adapted Title &amp; Cold-Open Hook
                          </span>
                          <span className="font-mono text-xs font-bold text-[#34D399]">
                            CTR 91/100
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {PACKAGING_ARCHETYPES.map((arch, idx) => (
                            <button
                              key={arch.id}
                              type="button"
                              onClick={() => setPackagingIdx(idx)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                packagingIdx === idx
                                  ? 'bg-[#262521] text-[#F5F4F0]'
                                  : 'text-[#8C877D] hover:text-[#F5F4F0]'
                              }`}
                            >
                              {arch.label}
                            </button>
                          ))}
                        </div>

                        <div className="border-t border-[#242320] pt-3.5">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C877D]">
                            Title remix
                          </div>
                          <p className="mt-1.5 text-base font-bold leading-snug text-[#F5F4F0]">
                            {activePackaging.title}
                          </p>
                        </div>

                        <div className="border-t border-[#242320] pt-3.5">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C877D]">
                            First 15s spoken hook
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#D6D3CB]">
                            {activePackaging.hook}
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Specimen Bottom Action Strip */}
                <div className="flex items-center justify-between gap-3 border-t border-[#272622] bg-[#181815] px-4 py-3 text-xs">
                  <span className="text-[#A8A49B]">
                    Run this live on your own channel
                  </span>
                  <Link
                    href={
                      specimenTab === 'ypp'
                        ? '/login?mode=signup&next=%2Fypp-shield'
                        : '/login?mode=signup&next=%2Fdiscover'
                    }
                    className="inline-flex items-center gap-1 font-semibold text-[#FF8364] hover:text-[#FFA88F]"
                  >
                    Try free
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. EDITORIAL MECHANISM BREAKDOWN — Asymmetric Hairline Rows (No 3-Card Slop) */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.025em] text-cl-ink sm:text-4xl">
              Most videos stall before the camera turns on.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-cl-ink-secondary">
              Three concrete checks turn guesswork into a repeatable pre-publish
              system: verify outlier demand, clear YPP risk, and lock your
              packaging angle.
            </p>
          </div>

          <div className="mt-12 divide-y divide-cl-border border-y border-cl-border">
            {/* Row 1: Outlier Math */}
            <div className="grid gap-8 py-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <h3 className="font-display text-2xl font-bold tracking-tight text-cl-ink">
                  Outlier math that ignores subscriber bloat
                </h3>
                <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-cl-ink-secondary">
                  Raw view counts lie. A 100K-view video on a 2M-subscriber
                  channel is a miss, while 100K views on a 12K-subscriber
                  channel is an 8x blueprint. Content Lab computes every
                  channel&apos;s leave-one-out trimmed median, separates
                  Long-form from Shorts, and ranks true 2x–50x breakouts by
                  hourly velocity.
                </p>
              </div>
              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-cl-border bg-cl-surface p-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-cl-ink">
                      Baseline normalization
                    </span>
                    <span className="font-mono text-cl-ink-muted">
                      Same 100K views · Opposite signal
                    </span>
                  </div>
                  <div className="mt-4 space-y-3 font-mono text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-4 rounded-xl bg-cl-surface-subtle px-3.5 py-2.5">
                      <span className="font-sans font-medium text-cl-ink-secondary">
                        Mega channel (480K median)
                      </span>
                      <span className="font-bold text-cl-ink-muted">
                        0.21x · Skip
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 rounded-xl border border-cl-accent/30 bg-cl-accent-soft px-3.5 py-2.5">
                      <span className="font-sans font-semibold text-cl-ink">
                        Mid-size channel (11K median)
                      </span>
                      <span className="font-bold text-cl-accent-ink">
                        9.1x · Breakout
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Row 2: 9-Signal YPP Shield */}
            <div
              id="ypp-safety"
              className="grid gap-8 py-10 scroll-mt-24 lg:grid-cols-12 lg:items-center"
            >
              <div className="lg:col-span-6">
                <h3 className="font-display text-2xl font-bold tracking-tight text-cl-ink">
                  Catch YPP demonetization triggers before you upload
                </h3>
                <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-cl-ink-secondary">
                  YouTube&apos;s repetitive and reused-content sweeps cut
                  AdSense revenue overnight with vague explanations. Content Lab
                  audits 9 signals across your recent uploads, including
                  perceptual thumbnail{' '}
                  <code className="font-mono text-xs text-cl-ink">dHash</code>{' '}
                  visual clustering, title template overlap, and opening-script
                  similarity, then flight-checks your next draft before you hit
                  Publish.
                </p>
              </div>
              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-cl-border bg-cl-surface p-5">
                  <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    {[
                      'Thumbnail dHash clustering',
                      'Title template overlap',
                      'Opening hook originality',
                      'Upload cadence spikes',
                      'Description boilerplate',
                      'Pre-publish PNG/WebP check',
                    ].map((signal) => (
                      <div
                        key={signal}
                        className="flex items-center gap-2 rounded-xl bg-cl-surface-subtle px-3 py-2 font-medium text-cl-ink"
                      >
                        <ShieldCheck
                          className="h-3.5 w-3.5 shrink-0 text-cl-success"
                          aria-hidden="true"
                        />
                        <span>{signal}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-cl-border pt-3 text-xs">
                    <span className="text-cl-ink-secondary">
                      Includes shareable public report at{' '}
                      <code className="font-mono text-cl-ink">/audit/[slug]</code>
                    </span>
                    <Link
                      href="/login?mode=signup&next=%2Fypp-shield"
                      className="font-semibold text-cl-accent hover:underline"
                    >
                      Run 1 free audit →
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Row 3: AI Packaging Studio + Deep Video Intel */}
            <div className="grid gap-8 py-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <h3 className="font-display text-2xl font-bold tracking-tight text-cl-ink">
                  Turn winning outliers into titles, thumbnails, and hooks
                </h3>
                <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-cl-ink-secondary">
                  Open any outlier in Video Studio to dissect why viewers
                  clicked, score thumbnail legibility with multimodal vision,
                  generate 8 title archetypes adapted to your niche, align Most
                  Replayed retention peaks to exact transcript moments, and mine
                  comment sections for follow-up topics.
                </p>
              </div>
              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-cl-border bg-cl-surface p-5">
                  <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                    <div className="rounded-xl bg-cl-surface-subtle p-3.5">
                      <div className="text-xl font-extrabold text-cl-ink">8</div>
                      <div className="mt-1 font-sans text-cl-ink-secondary">
                        Title archetypes adapted to your niche
                      </div>
                    </div>
                    <div className="rounded-xl bg-cl-surface-subtle p-3.5">
                      <div className="text-xl font-extrabold text-cl-ink">3</div>
                      <div className="mt-1 font-sans text-cl-ink-secondary">
                        Cold-open 30s hook scripts &amp; thumbnail briefs
                      </div>
                    </div>
                    <div className="rounded-xl bg-cl-surface-subtle p-3.5">
                      <div className="text-xl font-extrabold text-cl-ink">
                        Heatmap
                      </div>
                      <div className="mt-1 font-sans text-cl-ink-secondary">
                        Most Replayed peaks synced to transcript
                      </div>
                    </div>
                    <div className="rounded-xl bg-cl-surface-subtle p-3.5">
                      <div className="text-xl font-extrabold text-cl-ink">
                        Sponsors
                      </div>
                      <div className="mt-1 font-sans text-cl-ink-secondary">
                        SponsorBlock brands &amp; comment mining
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. STACK & COST COMPARISON TABLE — Honest Anchor + Open-Core Trust */}
        <section
          id="compare"
          className="border-t border-cl-border bg-cl-surface py-16 lg:py-24 scroll-mt-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <h2 className="font-display text-3xl font-extrabold tracking-[-0.025em] text-cl-ink sm:text-4xl">
                  Replace three creator subscriptions for $15 a month.
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-cl-ink-secondary">
                  Run hosted Creator Pro for 50,000 fair-use credits/month with
                  included AI (5,000 managed AI credits/day; BYOK exempt), top
                  up $5 non-expiring packs, or self-host the AGPL-3.0
                  open-source workbench locally for $0.
                </p>
              </div>
              <Link
                href="/login?mode=signup"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-cl-accent hover:underline"
              >
                Start with 1 free audit + 3 runs
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-8 overflow-x-auto rounded-2xl border border-cl-border">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-cl-border bg-cl-surface-subtle">
                    <th className="px-4 py-3.5 font-semibold text-cl-ink">
                      Capability
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-cl-ink-secondary">
                      3-Tool Stack ($49–$89/mo)
                    </th>
                    <th className="bg-cl-accent-soft/70 px-4 py-3.5 font-bold text-cl-accent-ink">
                      Creator Pro ($15/mo)
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-cl-ink">
                      Credit Packs (From $5)
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-cl-ink-secondary">
                      OSS Local ($0)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cl-border bg-cl-surface">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.feature}>
                      <td className="px-4 py-3.5 font-medium text-cl-ink">
                        {row.feature}
                      </td>
                      <td className="px-4 py-3.5 text-cl-ink-muted">
                        {row.legacy === true ? (
                          <Check
                            className="h-4 w-4 text-cl-ink-secondary"
                            aria-label="Included"
                          />
                        ) : row.legacy === false ? (
                          <Minus
                            className="h-4 w-4 text-cl-border-strong"
                            aria-label="Not included"
                          />
                        ) : (
                          row.legacy
                        )}
                      </td>
                      <td className="bg-cl-accent-soft/35 px-4 py-3.5 font-semibold text-cl-ink">
                        {row.pro === true ? (
                          <span className="inline-flex items-center gap-1 text-cl-success">
                            <Check className="h-4 w-4" aria-hidden="true" />
                            Included (50K cr/mo)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-cl-accent-ink">
                            <Check className="h-4 w-4" aria-hidden="true" />
                            {row.pro}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-cl-ink-secondary">
                        {row.payg === true ? (
                          <Check
                            className="h-4 w-4 text-cl-success"
                            aria-label="Included"
                          />
                        ) : (
                          row.payg
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-cl-ink-secondary">
                        {row.oss}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cl-border bg-cl-canvas px-4 py-3.5 text-xs">
              <div className="flex items-center gap-2.5 text-cl-ink-secondary">
                <Terminal
                  className="h-4 w-4 shrink-0 text-cl-ink"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-cl-ink">
                    Open-Core transparency:
                  </strong>{' '}
                  The local AGPL-3.0 Dev Workbench (SQLite, BYOK/Ollama, stdio
                  MCP, and 7 Creator Skills) is free to self-host. Pay only if
                  you want zero-setup cloud speed and managed AI.
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. SALES-ROCKET PRICING & INTERACTIVE CREDIT CALCULATOR */}
        <section className="border-t border-cl-border py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-xl">
                <h2 className="font-display text-3xl font-extrabold tracking-[-0.025em] text-cl-ink sm:text-4xl">
                  Pay $5 when you publish, or get 50K credits/mo for $15.
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-cl-ink-secondary">
                  Start free right now. Empty or failed runs automatically cost
                  0 credits.
                </p>
              </div>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1 text-sm font-semibold text-cl-accent hover:underline"
              >
                See full credit breakdown
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {/* Tier 1: Free Starter */}
              <div className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-6">
                <div>
                  <div className="text-sm font-bold text-cl-ink">
                    Free Starter
                  </div>
                  <div className="mt-3 font-mono text-4xl font-extrabold tabular-nums text-cl-ink">
                    $0
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    Test Content Lab on your own channel before spending a cent.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-cl-ink">
                    <li className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cl-success"
                        aria-hidden="true"
                      />
                      1 full 9-signal YPP Safety Audit + shareable report
                    </li>
                    <li className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cl-success"
                        aria-hidden="true"
                      />
                      3 free research runs (Outliers, Channel, or Keywords)
                    </li>
                    <li className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cl-success"
                        aria-hidden="true"
                      />
                      Saved Swipe File &amp; Competitor Watchlist
                    </li>
                  </ul>
                </div>
                <Link
                  href="/login?mode=signup"
                  className="mt-7 inline-flex h-11 items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface-subtle px-4 text-xs font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface"
                >
                  Claim Free Starter
                </Link>
              </div>

              {/* Tier 2: Interactive Pay-As-You-Go Credit Packs */}
              <div className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-cl-ink">
                      Credit Packs
                    </span>
                    <div
                      role="tablist"
                      aria-label="Choose credit pack size"
                      className="inline-flex rounded-lg border border-cl-border bg-cl-surface-subtle p-0.5 font-mono text-[11px] font-semibold"
                    >
                      {PAYG_OPTIONS.map((opt, idx) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={paygIdx === idx}
                          onClick={() => setPaygIdx(idx)}
                          className={`rounded-md px-2 py-0.5 transition-colors ${
                            paygIdx === idx
                              ? 'bg-cl-ink text-white'
                              : 'text-cl-ink-secondary hover:text-cl-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-extrabold tabular-nums text-cl-ink">
                      <AnimatedNumber value={activePayg.price} prefix="$" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-cl-ink-muted">
                      / <AnimatedNumber value={activePayg.credits} /> credits
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    One-time purchase. Credits never expire and carry zero
                    monthly subscription.
                  </p>

                  <div className="mt-5 space-y-2 rounded-xl bg-cl-surface-subtle p-3.5 text-xs">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-cl-ink-secondary">
                        Full YPP safety audits
                      </span>
                      <span className="font-bold text-cl-ink">
                        ~<AnimatedNumber value={activePayg.audits} />
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-cl-border pt-2 font-mono tabular-nums">
                      <span className="font-sans text-cl-ink-secondary">
                        Outlier niche searches
                      </span>
                      <span className="font-bold text-cl-ink">
                        <AnimatedNumber value={activePayg.searches} />
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedPack(activePayg.id)}
                  className="mt-7 inline-flex h-11 items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface-subtle px-4 text-xs font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface"
                >
                  Buy {activePayg.credits.toLocaleString('en-US')} Credits
                </button>
              </div>

              {/* Tier 3: Creator Pro (Primary Anchor) */}
              <div className="flex flex-col justify-between rounded-2xl border-2 border-cl-accent bg-cl-surface p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-cl-ink">
                      Creator Pro
                    </span>
                    <span className="rounded-md bg-cl-accent-soft px-2 py-0.5 text-[11px] font-bold text-cl-accent-ink">
                      Most Popular
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-extrabold tabular-nums text-cl-ink">
                      $15
                    </span>
                    <span className="text-xs font-medium text-cl-ink-muted">
                      / month
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    50,000 monthly fair-use credits for creators shipping every
                    week (5,000 managed AI credits/day; BYOK exempt). Prepaid
                    credits cover overage. Cancel anytime.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-xs text-cl-ink">
                    <li className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cl-accent"
                        aria-hidden="true"
                      />
                      50K fair-use credits/mo across Outliers, Channel Explorer
                      &amp; Keywords
                    </li>
                    <li className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cl-accent"
                        aria-hidden="true"
                      />
                      9-Signal YPP Audits &amp; Pre-Publish Flight Checks
                      included
                    </li>
                    <li className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cl-accent"
                        aria-hidden="true"
                      />
                      AI Packaging Studio included (5K managed AI cr/day; BYOK
                      exempt)
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedPack('pro_monthly')}
                  className="mt-7 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-cl-accent px-4 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-hover"
                >
                  Start Creator Pro
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 5. OBJECTION-CRUSHING FAQ */}
        <section className="border-t border-cl-border bg-cl-surface py-16 lg:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="font-display text-2xl font-extrabold tracking-[-0.025em] text-cl-ink sm:text-3xl">
              Questions creators ask before signing up
            </h2>

            <div className="mt-8 divide-y divide-cl-border border-y border-cl-border">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-4">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-cl-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 rounded-lg"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-cl-ink-muted transition-transform duration-200 ease-[var(--cl-ease-out)] ${
                          isOpen ? 'rotate-180 text-cl-ink' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-cl-ink-secondary">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. HIGH-CONTRAST OBSIDIAN CLOSING CTA */}
        <section className="border-t border-[#272622] bg-[#121210] py-16 text-[#F5F4F0] lg:py-24">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
            <h2 className="font-display mx-auto max-w-xl text-3xl font-extrabold tracking-[-0.03em] sm:text-5xl">
              Audit your channel before YouTube does.
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-[#A8A49B] sm:text-base">
              Claim 1 full 9-signal YPP Safety Audit and 3 free outlier research
              runs. Takes 30 seconds. No credit card required.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/login?mode=signup&next=%2Fypp-shield"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#D63B1A] px-6 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-[#BD3012] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8364]"
              >
                Claim My Free YPP Audit
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex h-12 items-center justify-center rounded-xl border border-[#3E3C36] bg-transparent px-6 text-sm font-semibold text-[#F5F4F0] transition-[transform,border-color,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:border-[#6E6A61] hover:bg-[#1B1B18]"
              >
                Compare Plans &amp; Credits
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-cl-border bg-cl-canvas">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-cl-ink-muted sm:px-6">
          <div
            className="flex items-center gap-2 font-semibold text-cl-ink"
            translate="no"
          >
            <BrandMark size={22} />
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
      <CheckoutConfirmModal
        packId={selectedPack}
        onOpenChange={(open) => {
          if (!open) setSelectedPack(null);
        }}
        onSelectPack={setSelectedPack}
        initialAuthenticated={initialAuthenticated}
      />
    </div>
  );
}
