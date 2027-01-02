'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  CREDIT_PACKS,
  getToolCreditCost,
  type CheckoutPackId,
} from '@content-lab/cloud/client';
import { AnimatedNumber } from '@content-lab/ui';
import { CheckoutConfirmModal } from '@/components/CheckoutConfirmModal';
import { type AuthMeSnapshot } from '@/lib/saas-bus';

const CREDIT_PACK_IDS: CheckoutPackId[] = ['pack_5', 'pack_20', 'pack_50'];

const ACTION_COSTS = [
  { name: '9-Signal YPP Safety Audit', credits: getToolCreditCost('ypp.audit_channel') },
  { name: 'Pre-Publish Flight Check', credits: getToolCreditCost('ypp.pre_publish_check') },
  { name: 'Outlier Niche Search', credits: getToolCreditCost('youtube.search_niche_outliers') },
  { name: 'Channel Explorer', credits: getToolCreditCost('youtube.analyze_channel_outliers') },
  { name: 'Keyword Ideas & Opportunity', credits: getToolCreditCost('youtube.research_keywords') },
  { name: 'AI Packaging Studio', credits: getToolCreditCost('ai.analyze_outlier') },
];

export default function PricingPage() {
  const [authMe, setAuthMe] = useState<AuthMeSnapshot | null>(null);
  const [selectedPack, setSelectedPack] = useState<CheckoutPackId | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthMeSnapshot | null) => {
        if (active && data) {
          setAuthMe(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const authenticated = Boolean(authMe?.authenticated);
  const proPack = CREDIT_PACKS.pro_monthly;

  return (
    <div className="space-y-12 pb-12">
      {/* Header */}
      <section className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-cl-ink sm:text-4xl">
          Pay $5 when you publish, or get 50K credits/mo for $15
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-cl-ink-secondary">
          Start free with 1 full 9-signal YPP Safety Audit and 3 research runs. Top up non-expiring Creator Credits whenever you need, or subscribe to Creator Pro for 50,000 monthly fair-use credits (5,000 managed AI credits/day; BYOK exempt, prepaid credits cover overage).
        </p>
      </section>

      {/* Main Tiers: Free Starter + Creator Pro */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface p-7">
          <div>
            <div className="text-sm font-bold text-cl-ink">Free Starter</div>
            <div className="mt-2 font-mono text-4xl font-extrabold tabular-nums text-cl-ink">
              $0
            </div>
            <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
              Test Content Lab on your own channel with zero commitment and no credit card.
            </p>
            <ul className="mt-5 space-y-2.5 text-xs text-cl-ink">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-success" aria-hidden="true" />
                1 free 9-signal YPP Safety Audit + shareable report
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-success" aria-hidden="true" />
                3 free research runs (Outliers, Channel Explorer, Keywords, or Flight Check)
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-success" aria-hidden="true" />
                Saved Swipe File &amp; Competitor Watchlist included
              </li>
            </ul>
          </div>
          <Link
            href={authenticated ? '/discover' : '/login?mode=signup'}
            className="mt-7 inline-flex h-11 items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface-subtle text-sm font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface"
          >
            {authenticated ? 'Open Workspace' : 'Claim Free Starter'}
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setSelectedPack('pro_monthly')}
          className={`group flex flex-col items-stretch justify-between rounded-2xl border-2 bg-cl-surface p-7 text-left transition-[transform,border-color,box-shadow] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
            selectedPack === 'pro_monthly'
              ? 'border-cl-accent ring-2 ring-cl-accent/25'
              : 'border-cl-accent hover:bg-cl-surface'
          }`}
        >
          <div className="w-full">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-cl-ink">Creator Pro</span>
              <span className="inline-flex items-center gap-1 rounded-md bg-cl-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-cl-accent-ink">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Most Popular
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1 font-mono text-4xl font-extrabold tabular-nums text-cl-ink">
              <AnimatedNumber value={proPack.priceUsd} prefix="$" />
              <span className="font-sans text-sm font-medium text-cl-ink-muted">/ month</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
              {proPack.tagline}
            </p>
            <ul className="mt-5 space-y-2.5 text-xs text-cl-ink">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                50,000 monthly fair-use credits across Outliers, Channels &amp; Keywords
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                9-Signal YPP Safety Checks &amp; Pre-Publish Flight Checks included
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                AI Packaging Studio included (up to 5,000 managed AI credits/day; BYOK exempt)
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                Prepaid Creator Credits automatically cover overage if a cap is reached
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cl-accent" aria-hidden="true" />
                Cancel or manage anytime from your self-serve billing portal
              </li>
            </ul>
          </div>
          <span className="mt-7 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cl-accent text-sm font-semibold text-white transition-[background-color] duration-150 ease-[var(--cl-ease-out)] group-hover:bg-cl-accent-hover">
            <Zap className="h-4 w-4" aria-hidden="true" />
            Upgrade to Creator Pro
          </span>
        </button>
      </section>

      {/* Non-Expiring Credit Packs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-cl-ink">
              Pay-As-You-Go Creator Credits
            </h2>
            <p className="mt-1 text-xs text-cl-ink-secondary">
              Prefer not to subscribe? Buy credits once and use them at your own pace. Credits never expire.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cl-success">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Miss = 0 Credits guarantee
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {CREDIT_PACK_IDS.map((packId) => {
            const pack = CREDIT_PACKS[packId];
            const isSelected = selectedPack === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => setSelectedPack(pack.id)}
                className={`group flex flex-col items-stretch justify-between rounded-2xl border bg-cl-surface p-6 text-left transition-[transform,border-color,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
                  isSelected
                    ? 'border-cl-accent ring-2 ring-cl-accent/25'
                    : 'border-cl-border hover:border-cl-border-strong'
                }`}
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-cl-ink">
                      {pack.name}
                    </span>
                    {pack.highlight && (
                      <span className="rounded-full bg-cl-warm-soft px-2.5 py-0.5 text-[10px] font-bold text-cl-warm">
                        Best Seller
                      </span>
                    )}
                  </div>
                  <div className="mt-3 font-mono text-3xl font-extrabold tabular-nums text-cl-ink">
                    ${pack.priceUsd}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-cl-accent">
                    {pack.credits?.toLocaleString('en-US')} Credits
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-cl-ink-secondary">
                    {pack.tagline}
                  </p>
                </div>

                <span className="mt-6 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface-subtle text-xs font-semibold text-cl-ink transition-[background-color] duration-150 ease-[var(--cl-ease-out)] group-hover:bg-cl-surface">
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  Buy {pack.credits?.toLocaleString('en-US')} Credits
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Per-Action Reference */}
      <section className="rounded-2xl border border-cl-border bg-cl-surface p-6">
        <h2 className="text-base font-bold text-cl-ink">
          Credit Usage Per Action
        </h2>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {ACTION_COSTS.map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between rounded-2xl border border-cl-border bg-cl-surface-subtle px-4 py-3 text-xs"
            >
              <span className="font-medium text-cl-ink">{item.name}</span>
              <span className="font-mono font-bold tabular-nums text-cl-accent">
                {item.credits} Credits
              </span>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-cl-border pt-6 text-xs text-cl-ink-muted">
        <span>Checkout securely processed via Polar.sh</span>
        <div className="flex items-center gap-4">
          <Link href="/terms" className="hover:text-cl-ink">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-cl-ink">
            Privacy
          </Link>
        </div>
      </footer>

      <CheckoutConfirmModal
        packId={selectedPack}
        onOpenChange={(open) => {
          if (!open) setSelectedPack(null);
        }}
        onSelectPack={setSelectedPack}
        authMe={authMe}
      />
    </div>
  );
}
