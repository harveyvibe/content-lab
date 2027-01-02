'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  CREDIT_PACKS,
  formatCredits,
  getToolCreditCost,
  microsToCredits,
  type CheckoutPackId,
} from '@content-lab/cloud/client';
import {
  AnimatedNumber,
  BrandMark,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  toast,
} from '@content-lab/ui';
import {
  openPolarPortal,
  startPolarCheckout,
  type AuthMeSnapshot,
} from '@/lib/saas-bus';

export const ALL_PACK_IDS: CheckoutPackId[] = [
  'pack_5',
  'pack_20',
  'pack_50',
  'pro_monthly',
];

export function isCheckoutPackId(value: string | null): value is CheckoutPackId {
  return (
    value === 'pack_5' ||
    value === 'pack_20' ||
    value === 'pack_50' ||
    value === 'pro_monthly'
  );
}

interface PackDetailedSpec {
  badge: string;
  billingLabel: string;
  deliveryLabel: string;
  included: string[];
  capacityItems: Array<{ label: string; runs: number; creditsPerRun: number }>;
  finePrint: string;
}

function buildCapacityItems(credits: number) {
  const rows = [
    {
      label: '9-Signal YPP Audits',
      creditsPerRun: getToolCreditCost('ypp.audit_channel'),
    },
    {
      label: 'Pre-Publish Flight Checks',
      creditsPerRun: getToolCreditCost('ypp.pre_publish_check'),
    },
    {
      label: 'Outlier Niche Searches',
      creditsPerRun: getToolCreditCost('youtube.search_niche_outliers'),
    },
    {
      label: 'AI Packaging Studio',
      creditsPerRun: getToolCreditCost('ai.analyze_outlier'),
    },
  ];
  return rows.map((row) => ({
    label: row.label,
    creditsPerRun: row.creditsPerRun,
    runs: row.creditsPerRun > 0 ? Math.floor(credits / row.creditsPerRun) : 0,
  }));
}

function getPackDetails(packId: CheckoutPackId): PackDetailedSpec {
  const pack = CREDIT_PACKS[packId];

  if (pack.interval === 'monthly') {
    return {
      badge: 'Monthly subscription',
      billingLabel: 'Monthly, auto-renews until canceled',
      deliveryLabel: 'Activates immediately after checkout',
      included: [
        '50,000 fair-use credits/month across Outliers, Channel Explorer & Keywords',
        '9-Signal YPP Safety Audits & Pre-Publish Flight Checks included',
        'AI Packaging Studio included (5,000 managed AI credits/day; BYOK exempt)',
        'Prepaid Creator Credits automatically cover overage if a cap is reached',
        'Self-serve cancellation & billing management anytime via Polar portal',
      ],
      capacityItems: [],
      finePrint: `By confirming, you will continue to Polar.sh to start Creator Pro at $${pack.priceUsd.toFixed(2)}/month. Includes 50,000 fair-use credits per calendar month UTC (5,000 managed AI credits/day UTC; BYOK exempt). Renews automatically each month unless canceled in Plan & Credits → Manage Subscription.`,
    };
  }

  const credits = pack.credits ?? 0;
  const formattedCredits = credits.toLocaleString('en-US');

  return {
    badge: 'One-time · Never expires',
    billingLabel: 'One-time payment (no recurring charge)',
    deliveryLabel: `${formattedCredits} credits added immediately`,
    included: [
      `${formattedCredits} Creator Credits added to your workspace balance`,
      'Credits never expire — spend them at your own publishing pace',
      'Full access to Outliers, Channel Explorer, Keywords, YPP Shield & AI Studio',
      'Miss = 0 Credits guarantee — empty or failed runs refund automatically',
    ],
    capacityItems: buildCapacityItems(credits),
    finePrint: `By confirming, you will continue to Polar.sh for a one-time $${pack.priceUsd.toFixed(2)} purchase of ${formattedCredits} non-expiring Creator Credits. No subscription will be created.`,
  };
}

function formatShortDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function addOneMonth(date: Date): Date {
  const next = new Date(date.getTime());
  const day = next.getDate();
  next.setMonth(next.getMonth() + 1);
  if (next.getDate() < day) {
    next.setDate(0);
  }
  return next;
}

export interface CheckoutConfirmBodyProps {
  packId: CheckoutPackId;
  onSelectPack?: (nextPackId: CheckoutPackId) => void;
  authMe?: AuthMeSnapshot | null;
  onCancel: () => void;
  cancelLabel?: string;
  showBackArrow?: boolean;
  allowPlanSwitch?: boolean;
}

export function CheckoutConfirmBody({
  packId,
  onSelectPack,
  authMe,
  onCancel,
  cancelLabel = 'Cancel',
  showBackArrow = false,
  allowPlanSwitch = true,
}: CheckoutConfirmBodyProps) {
  const router = useRouter();
  const [planPickerOpen, setPlanPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [packId]);

  const pack = CREDIT_PACKS[packId];
  const details = getPackDetails(packId);
  const isSubscription = pack.interval === 'monthly';

  const authenticated = Boolean(authMe?.authenticated);
  const userEmail = authMe?.user?.email ?? null;
  const userName = authMe?.user?.name ?? null;
  const workspace = authMe?.workspace ?? null;
  const isAlreadyPro = workspace?.plan === 'pro';
  const currentCredits = workspace ? microsToCredits(workspace.balanceMicros) : 0;
  const creditsAfterPurchase =
    pack.credits !== null ? currentCredits + pack.credits : null;

  const today = new Date();
  const nextRenewal = addOneMonth(today);

  async function handleConfirm() {
    setError(null);

    if (!authenticated) {
      const target = `/billing?pack=${encodeURIComponent(packId)}`;
      onCancel();
      router.push(`/login?mode=signup&next=${encodeURIComponent(target)}`);
      return;
    }

    setSubmitting(true);
    try {
      const url = await startPolarCheckout(packId);
      window.location.assign(url);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to start checkout.';
      setError(msg);
      toast.error(msg);
      setSubmitting(false);
    }
  }

  async function handleOpenPortal() {
    setError(null);
    setPortalBusy(true);
    try {
      const url = await openPolarPortal();
      window.location.assign(url);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to open subscription portal.';
      setError(msg);
      toast.error(msg);
      setPortalBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Google-style Top Account & Product Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cl-border pb-3 pr-7">
        <div className="flex items-center gap-2">
          <BrandMark size={22} />
          <span className="text-xs font-bold tracking-tight text-cl-ink" translate="no">
            Content Lab
          </span>
          <span className="text-cl-border-strong" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-medium text-cl-ink-secondary">
            {isSubscription ? 'Subscription Review' : 'Purchase Review'}
          </span>
        </div>

        {authenticated && userEmail ? (
          <div className="flex max-w-full items-center gap-1.5 rounded-full border border-cl-border bg-cl-surface-subtle py-0.5 pl-1 pr-2.5 text-[11px] text-cl-ink-secondary">
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cl-accent text-[9px] font-bold text-white">
              {(userName || userEmail).slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate max-w-[180px]">{userEmail}</span>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-cl-border bg-cl-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-cl-ink-secondary">
            <LogIn className="h-3 w-3 text-cl-accent" aria-hidden="true" />
            Sign in at next step
          </span>
        )}
      </div>

      {/* Selected Plan Header Card */}
      <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold tracking-tight text-cl-ink">
                {pack.name}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  isSubscription
                    ? 'bg-cl-accent-soft text-cl-accent-ink'
                    : 'border border-cl-border bg-cl-surface text-cl-ink-secondary'
                }`}
              >
                {isSubscription ? (
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                ) : (
                  <CreditCard className="h-2.5 w-2.5" aria-hidden="true" />
                )}
                {details.badge}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-cl-ink-secondary">
              {pack.tagline}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <div className="font-mono text-2xl font-extrabold tabular-nums text-cl-ink">
              <AnimatedNumber
                value={pack.priceUsd}
                prefix="$"
                format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
              />
            </div>
            <div className="text-[11px] font-medium text-cl-ink-muted">
              {isSubscription ? 'per month' : 'one-time'}
            </div>
          </div>
        </div>

        {/* Account Impact + Change Plan toggle */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-cl-border pt-3 text-[11px]">
          {authenticated && workspace ? (
            isSubscription ? (
              <span className="font-medium text-cl-ink-secondary">
                Plan:{' '}
                <strong className="text-cl-ink">
                  {isAlreadyPro ? 'Creator Pro (Active)' : 'Starter'}
                </strong>
                {!isAlreadyPro && (
                  <>
                    {' '}
                    →{' '}
                    <strong className="text-cl-accent-ink">
                      Creator Pro (50K cr/mo)
                    </strong>
                  </>
                )}
              </span>
            ) : (
              <span className="font-mono tabular-nums text-cl-ink-secondary">
                <span className="font-sans">Balance: </span>
                <strong className="text-cl-ink">
                  {formatCredits(workspace.balanceMicros, { withUnit: false })}
                </strong>{' '}
                →{' '}
                <strong className="text-cl-success">
                  {creditsAfterPurchase?.toLocaleString('en-US')} credits
                </strong>{' '}
                <span className="text-cl-ink-muted">
                  (+{pack.credits?.toLocaleString('en-US')})
                </span>
              </span>
            )
          ) : (
            <span className="font-medium text-cl-ink-secondary">
              {pack.credits !== null
                ? `${pack.credits.toLocaleString('en-US')} non-expiring credits`
                : '50,000 fair-use credits/mo + AI Studio'}
            </span>
          )}

          {allowPlanSwitch && onSelectPack && (
            <button
              type="button"
              onClick={() => setPlanPickerOpen((prev) => !prev)}
              aria-expanded={planPickerOpen}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-cl-accent transition-[background-color,transform] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-soft"
            >
              Change plan
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-150 ease-[var(--cl-ease-out)] ${
                  planPickerOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {/* Inline Plan Switcher */}
        {planPickerOpen && onSelectPack && (
          <div
            role="radiogroup"
            aria-label="Choose a package"
            className="mt-3 grid grid-cols-2 gap-2 border-t border-cl-border pt-3 sm:grid-cols-4"
          >
            {ALL_PACK_IDS.map((id) => {
              const option = CREDIT_PACKS[id];
              const selected = id === packId;
              const isOptionPro = option.interval === 'monthly';
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    onSelectPack(id);
                    setPlanPickerOpen(false);
                  }}
                  className={`flex flex-col rounded-xl border px-2.5 py-2 text-left transition-[transform,border-color,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] ${
                    selected
                      ? 'border-cl-accent bg-cl-accent-soft/70'
                      : 'border-cl-border bg-cl-surface hover:border-cl-border-strong'
                  }`}
                >
                  <span className="truncate text-[11px] font-semibold text-cl-ink">
                    {option.name}
                  </span>
                  <span className="mt-0.5 font-mono text-xs font-bold tabular-nums text-cl-ink">
                    ${option.priceUsd}
                    {isOptionPro ? '/mo' : ''}
                  </span>
                  <span className="text-[10px] text-cl-ink-muted">
                    {option.credits !== null
                      ? `${(option.credits / 1000).toFixed(0)}K cr`
                      : '50K cr/mo'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Already-on-Pro Safeguard */}
      {isSubscription && isAlreadyPro && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cl-success/25 bg-cl-success-soft px-3.5 py-3 text-xs text-cl-success">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Your workspace already has an active <strong>Creator Pro</strong>{' '}
              plan. Manage or cancel it in the billing portal.
            </span>
          </div>
          <button
            type="button"
            disabled={portalBusy}
            onClick={handleOpenPortal}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cl-success px-3 py-1.5 text-[11px] font-semibold text-white transition-[transform,opacity] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:opacity-95 disabled:opacity-60"
          >
            {portalBusy ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            )}
            Manage Subscription
          </button>
        </div>
      )}

      {/* What's Included List */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-cl-ink">
          What&apos;s included in {pack.name}
        </h3>
        <ul className="space-y-1.5 text-xs text-cl-ink-secondary">
          {details.included.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  isSubscription ? 'text-cl-accent' : 'text-cl-success'
                }`}
                aria-hidden="true"
              />
              <span className="leading-snug text-cl-ink">{item}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Subscription Billing Schedule OR Credit Pack Capacity Breakdown */}
      {isSubscription ? (
        <div className="rounded-xl border border-cl-border bg-cl-canvas p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-cl-ink">
            <Calendar className="h-3.5 w-3.5 text-cl-accent" aria-hidden="true" />
            Billing schedule
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-cl-accent" aria-hidden="true" />
                <span className="font-medium text-cl-ink">
                  Starting today ({formatShortDate(today)})
                </span>
              </div>
              <span className="font-mono font-bold tabular-nums text-cl-ink">
                ${pack.priceUsd.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RefreshCw className="h-3 w-3 text-cl-ink-muted" aria-hidden="true" />
                <span className="text-cl-ink-secondary">
                  Next renewal ({formatShortDate(nextRenewal)})
                </span>
              </div>
              <span className="font-mono tabular-nums text-cl-ink-secondary">
                ${pack.priceUsd.toFixed(2)} / mo
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-cl-border bg-cl-canvas p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-cl-ink">
              Estimated capacity ({pack.credits?.toLocaleString('en-US')} credits)
            </span>
            <span className="font-mono text-[11px] tabular-nums text-cl-ink-muted">
              $1.00 / 1,000 cr
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {details.capacityItems.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-2 rounded-lg border border-cl-border bg-cl-surface px-2.5 py-2"
              >
                <span className="truncate text-[11px] text-cl-ink-secondary">
                  {row.label}
                </span>
                <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-cl-ink">
                  ~{row.runs.toLocaleString('en-US')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Structured Order Summary Table */}
      <div className="divide-y divide-cl-border rounded-xl border border-cl-border bg-cl-surface text-xs">
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="text-cl-ink-secondary">Billing</span>
          <span className="text-right font-medium text-cl-ink">
            {details.billingLabel}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="text-cl-ink-secondary">Delivery</span>
          <span className="text-right font-medium text-cl-ink">
            {details.deliveryLabel}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="text-cl-ink-secondary">Checkout</span>
          <span className="inline-flex items-center gap-1 font-medium text-cl-ink">
            <Lock className="h-3 w-3 text-cl-success" aria-hidden="true" />
            Polar.sh hosted checkout
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3 bg-cl-surface-subtle/60 px-3.5 py-3">
          <div>
            <div className="font-bold text-cl-ink">Total due today</div>
            <div className="text-[10px] text-cl-ink-muted">
              Applicable taxes calculated at Polar checkout
            </div>
          </div>
          <div className="text-right font-mono text-lg font-extrabold tabular-nums text-cl-ink">
            ${pack.priceUsd.toFixed(2)}
            {isSubscription && (
              <span className="font-sans text-xs font-medium text-cl-ink-muted">
                /mo
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Checkout Error Alert */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-cl-danger/25 bg-cl-danger-soft px-3.5 py-2.5 text-xs text-cl-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Terms Disclosure (Google Subscription Style) */}
      <p className="text-[11px] leading-relaxed text-cl-ink-muted">
        {details.finePrint}{' '}
        <Link
          href="/terms"
          onClick={onCancel}
          className="underline decoration-cl-border-strong hover:text-cl-ink"
        >
          Terms
        </Link>{' '}
        ·{' '}
        <Link
          href="/privacy"
          onClick={onCancel}
          className="underline decoration-cl-border-strong hover:text-cl-ink"
        >
          Privacy
        </Link>
      </p>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-cl-border pt-3.5">
        <button
          type="button"
          disabled={submitting || portalBusy}
          onClick={onCancel}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 text-xs font-semibold text-cl-ink transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-surface-subtle disabled:opacity-50"
        >
          {showBackArrow && <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
          {cancelLabel}
        </button>

        {!(isSubscription && isAlreadyPro) && (
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirm}
            className="inline-flex h-10 min-w-[190px] items-center justify-center gap-2 rounded-xl bg-cl-accent px-5 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Opening checkout…
              </>
            ) : !authenticated ? (
              <>
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in to Confirm · ${pack.priceUsd}
                {isSubscription ? '/mo' : ''}
              </>
            ) : isSubscription ? (
              <>
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm &amp; Subscribe · ${pack.priceUsd}/mo
              </>
            ) : (
              <>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm &amp; Pay · ${pack.priceUsd}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

export interface CheckoutConfirmModalProps {
  packId: CheckoutPackId | null;
  onOpenChange: (open: boolean) => void;
  onSelectPack?: (nextPackId: CheckoutPackId) => void;
  authMe?: AuthMeSnapshot | null;
  initialAuthenticated?: boolean;
}

export function CheckoutConfirmModal({
  packId,
  onOpenChange,
  onSelectPack,
  authMe,
  initialAuthenticated = false,
}: CheckoutConfirmModalProps) {
  const open = packId !== null;
  const pack = packId ? CREDIT_PACKS[packId] : null;
  const [fetchedAuthMe, setFetchedAuthMe] = useState<AuthMeSnapshot | null>(
    null,
  );

  useEffect(() => {
    if (!open || authMe !== undefined) return;
    let active = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthMeSnapshot | null) => {
        if (active && data) {
          setFetchedAuthMe(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, authMe]);

  const resolvedAuthMe: AuthMeSnapshot | null =
    authMe !== undefined
      ? authMe
      : fetchedAuthMe ??
        (initialAuthenticated
          ? {
              authenticated: true,
              googleEnabled: false,
              user: null,
              workspace: null,
            }
          : null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto overscroll-contain border-cl-border-strong bg-cl-surface p-5 text-cl-ink sm:p-6">
        <DialogHeader className="sr-only">
          <DialogTitle>
            {pack ? `Confirm ${pack.name}` : 'Confirm purchase'}
          </DialogTitle>
          <DialogDescription>
            Review plan details, billing schedule, and total before continuing to checkout.
          </DialogDescription>
        </DialogHeader>
        {packId && (
          <CheckoutConfirmBody
            packId={packId}
            onSelectPack={onSelectPack}
            authMe={resolvedAuthMe}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
