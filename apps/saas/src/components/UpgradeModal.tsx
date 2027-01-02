'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  CreditCard,
  LogIn,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  CREDIT_PACKS,
  type CheckoutPackId,
} from '@content-lab/cloud/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@content-lab/ui';
import { CheckoutConfirmBody } from '@/components/CheckoutConfirmModal';
import {
  type AuthMeSnapshot,
  type UpgradeEventDetail,
} from '@/lib/saas-bus';

const MODAL_PACK_IDS: CheckoutPackId[] = ['pack_5', 'pack_20', 'pro_monthly'];

export function UpgradeModal() {
  const [detail, setDetail] = useState<UpgradeEventDetail | null>(null);
  const [selectedPack, setSelectedPack] = useState<CheckoutPackId | null>(null);
  const [authMe, setAuthMe] = useState<AuthMeSnapshot | null>(null);

  useEffect(() => {
    function onUpgrade(evt: Event) {
      const customEvt = evt as CustomEvent<UpgradeEventDetail>;
      if (!customEvt.detail) return;
      setSelectedPack(null);
      setDetail(customEvt.detail);
    }

    window.addEventListener('clab:upgrade', onUpgrade);
    return () => {
      window.removeEventListener('clab:upgrade', onUpgrade);
    };
  }, []);

  const open = detail !== null;

  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  const isAuthRequired =
    detail?.status === 401 || detail?.code === 'AUTH_REQUIRED';
  const isProFairUseLimit = detail?.code === 'PRO_FAIR_USE_LIMIT';
  const isRateLimited =
    !isProFairUseLimit &&
    (detail?.status === 429 || detail?.code === 'RATE_LIMITED');

  const title = isAuthRequired
    ? 'Sign in to claim your free starter credits'
    : isProFairUseLimit
      ? 'Creator Pro fair-use cap reached'
      : isRateLimited
        ? 'Slow down for a moment'
        : detail?.code === 'FREE_AUDIT_EXHAUSTED'
          ? 'Your free YPP safety audit has been used'
          : detail?.code === 'TRIAL_EXHAUSTED'
            ? 'Your 3 free research credits have been used'
            : 'Add Creator Credits or upgrade to Creator Pro';

  const description = isAuthRequired
    ? 'Start free with 1 full YPP Safety Audit and 3 research credits. No credit card required.'
    : isProFairUseLimit
      ? 'Daily AI fair-use (5,000 AI credits/day) resets at 00:00 UTC, and monthly fair-use (50,000 credits/month) resets on the 1st at 00:00 UTC. Add a personal BYOK key in Account -> Developer API to run AI tools without fair-use limits, or top up prepaid Creator Credits for overage.'
      : isRateLimited
        ? 'You reached the per-minute request limit. Wait a few seconds and try again.'
        : 'Choose a package below to review full plan details and confirm your purchase.';

  function closeModal() {
    setDetail(null);
    setSelectedPack(null);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? closeModal() : undefined)}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto overscroll-contain border-cl-border bg-cl-surface p-5 text-cl-ink sm:p-6">
        {selectedPack ? (
          <>
            <DialogHeader className="sr-only">
              <DialogTitle>
                Confirm {CREDIT_PACKS[selectedPack].name}
              </DialogTitle>
              <DialogDescription>
                Review package details and confirm before continuing to checkout.
              </DialogDescription>
            </DialogHeader>
            <CheckoutConfirmBody
              packId={selectedPack}
              onSelectPack={setSelectedPack}
              authMe={authMe}
              onCancel={() => setSelectedPack(null)}
              cancelLabel="Back to plans"
              showBackArrow
            />
          </>
        ) : (
          <>
            <DialogHeader>
              <div className="mb-1 inline-flex w-fit items-center gap-1.5 rounded-full border border-cl-border bg-cl-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-cl-ink-secondary">
                {isAuthRequired ? (
                  <>
                    <LogIn className="h-3.5 w-3.5 text-cl-accent" aria-hidden="true" />
                    Free Creator Account
                  </>
                ) : isProFairUseLimit ? (
                  <>
                    <Clock className="h-3.5 w-3.5 text-cl-warning" aria-hidden="true" />
                    Creator Pro Fair-Use Cap
                  </>
                ) : isRateLimited ? (
                  <>
                    <Clock className="h-3.5 w-3.5 text-cl-warning" aria-hidden="true" />
                    Rate Limit Pause
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-cl-warm" aria-hidden="true" />
                    Creator Credits &amp; Pro
                  </>
                )}
              </div>
              <DialogTitle className="text-xl font-bold tracking-tight text-cl-ink">
                {title}
              </DialogTitle>
              <DialogDescription className="text-xs leading-relaxed text-cl-ink-secondary">
                {description}
              </DialogDescription>
            </DialogHeader>

            {detail?.error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-cl-danger/25 bg-cl-danger-soft px-3.5 py-2.5 text-xs text-cl-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{detail.error}</span>
              </div>
            )}

            {isAuthRequired ? (
              <div className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                    <div className="font-semibold text-cl-ink">1 Free YPP Audit</div>
                    <p className="mt-0.5 text-[11px] text-cl-ink-secondary">
                      Full 9-signal monetization safety check with fix checklist.
                    </p>
                  </div>
                  <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
                    <div className="font-semibold text-cl-ink">3 Free Research Runs</div>
                    <p className="mt-0.5 text-[11px] text-cl-ink-secondary">
                      Outlier search, channel breakdown, keywords, or flight check.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/login?mode=signup"
                    onClick={closeModal}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-cl-accent px-5 py-2.5 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    Start Free
                  </Link>
                  <Link
                    href="/login"
                    onClick={closeModal}
                    className="inline-flex items-center justify-center rounded-xl border border-cl-border bg-cl-surface px-4 py-2.5 text-sm font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface-subtle"
                  >
                    Sign In
                  </Link>
                </div>
              </div>
            ) : isProFairUseLimit ? (
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-xl border border-cl-border bg-cl-surface px-4 py-2 text-xs font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface-subtle"
                >
                  Dismiss
                </button>
                <Link
                  href="/account"
                  onClick={closeModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface-subtle px-4 py-2 text-xs font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface"
                >
                  Add BYOK Key
                </Link>
                <Link
                  href="/billing"
                  onClick={closeModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-hover"
                >
                  Usage &amp; Credit Packs
                </Link>
              </div>
            ) : isRateLimited ? (
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-xl border border-cl-border bg-cl-surface px-4 py-2 text-xs font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface-subtle"
                >
                  Dismiss
                </button>
                <Link
                  href="/billing"
                  onClick={closeModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-hover"
                >
                  View Plans &amp; Credits
                </Link>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  {MODAL_PACK_IDS.map((packId) => {
                    const pack = CREDIT_PACKS[packId];
                    const isPro = pack.interval === 'monthly';
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => setSelectedPack(pack.id)}
                        className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-[transform,border-color,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 ${
                          isPro
                            ? 'border-cl-accent bg-cl-accent-soft/60 hover:bg-cl-accent-soft'
                            : 'border-cl-border bg-cl-surface hover:border-cl-border-strong hover:bg-cl-surface-subtle/60'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-cl-ink">
                              {pack.name}
                            </span>
                            {isPro ? (
                              <Sparkles className="h-3.5 w-3.5 text-cl-accent" aria-hidden="true" />
                            ) : (
                              <CreditCard className="h-3.5 w-3.5 text-cl-ink-muted" aria-hidden="true" />
                            )}
                          </div>
                          <div className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-cl-ink">
                            ${pack.priceUsd}
                            {isPro && (
                              <span className="font-sans text-xs font-medium text-cl-ink-muted">
                                /mo
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-cl-accent-ink">
                            {pack.credits !== null
                              ? `${pack.credits.toLocaleString('en-US')} Credits`
                              : '50K Fair-Use Cr/mo + AI'}
                          </div>
                          <p className="mt-1.5 text-[11px] leading-snug text-cl-ink-secondary">
                            {pack.tagline}
                          </p>
                        </div>

                        <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-cl-accent">
                          Select plan
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cl-border pt-3 text-[11px] text-cl-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                    Miss = 0 Credits · Empty or failed runs refund automatically
                  </span>
                  <Link
                    href="/billing"
                    onClick={closeModal}
                    className="font-semibold text-cl-accent hover:underline"
                  >
                    Compare all packs
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
