'use client';

import Link from 'next/link';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  CreditCard,
  KeyRound,
  Loader2,
  LogIn,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';

export type CheckoutPackId = 'pack_5' | 'pack_20' | 'pack_50' | 'pro_monthly';

export interface PaywallEventDetail {
  status: number;
  code?: string;
  error?: string;
}

const CloudModeContext = createContext<boolean>(false);

export function CloudModeProvider({
  cloudMode,
  children,
}: {
  cloudMode: boolean;
  children: ReactNode;
}) {
  return (
    <CloudModeContext.Provider value={cloudMode}>
      {children}
    </CloudModeContext.Provider>
  );
}

export function useCloudMode(): boolean {
  return useContext(CloudModeContext);
}

export function dispatchPaywallEvent(detail: PaywallEventDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<PaywallEventDetail>('clab:paywall', { detail }),
  );
}

export function dispatchQuotaRefresh(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('clab:quota-updated'));
}

export function notifyPaywallFromResponse(
  status: number,
  payload?: unknown,
): boolean {
  if (status !== 401 && status !== 402) {
    return false;
  }
  const obj =
    payload && typeof payload === 'object'
      ? (payload as { code?: unknown; error?: unknown })
      : null;
  const code = typeof obj?.code === 'string' ? obj.code : undefined;
  const error = typeof obj?.error === 'string' ? obj.error : undefined;
  dispatchPaywallEvent({ status, code, error });
  dispatchQuotaRefresh();
  return true;
}

export async function startPolarCheckout(
  packId: CheckoutPackId,
): Promise<string> {
  const res = await fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ packId }),
  });
  const json = (await res.json()) as {
    checkoutUrl?: string;
    code?: string;
    error?: string;
  };
  if (!res.ok) {
    notifyPaywallFromResponse(res.status, json);
    throw new Error(json.error || 'Failed to create checkout session');
  }
  if (!json.checkoutUrl) {
    throw new Error('Checkout URL missing from server response');
  }
  return json.checkoutUrl;
}

const PAYWALL_PACKS: Array<{
  packId: CheckoutPackId;
  title: string;
  price: string;
  subtitle: string;
  highlight?: boolean;
}> = [
  {
    packId: 'pack_5',
    title: 'Starter Credits',
    price: '$5',
    subtitle: 'Non-expiring micro-credits · Miss = $0',
  },
  {
    packId: 'pack_20',
    title: 'Creator Credits',
    price: '$20',
    subtitle: 'Best value for high-volume outlier & YPP audits',
  },
  {
    packId: 'pro_monthly',
    title: 'Creator Pro',
    price: '$15/mo',
    subtitle: 'Included web & MCP tool runs (fair-use limits)',
    highlight: true,
  },
];

export function PaywallModal({ cloudMode }: { cloudMode: boolean }) {
  const [detail, setDetail] = useState<PaywallEventDetail | null>(null);
  const [busyPack, setBusyPack] = useState<CheckoutPackId | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    function onPaywall(evt: Event) {
      const customEvt = evt as CustomEvent<PaywallEventDetail>;
      if (!customEvt.detail) return;
      setCheckoutError(null);
      setBusyPack(null);
      setDetail(customEvt.detail);
    }

    function onKeyDown(evt: KeyboardEvent) {
      if (evt.key === 'Escape') {
        setDetail(null);
      }
    }

    window.addEventListener('clab:paywall', onPaywall);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('clab:paywall', onPaywall);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!detail) {
    return null;
  }

  const isAuthRequired =
    detail.status === 401 || detail.code === 'AUTH_REQUIRED';

  const paywallHeadline = isAuthRequired
    ? 'Sign in to unlock your 1 free YPP Audit + 3 free research trials'
    : detail.code === 'FREE_AUDIT_EXHAUSTED'
      ? 'Your 1 Lifetime Free YPP Audit Is Used'
      : detail.code === 'TRIAL_EXHAUSTED'
        ? 'Your 3 Lifetime Free Research Trials Are Used'
        : 'Add Prepaid Credits or Upgrade to Creator Pro';

  async function handleCheckout(packId: CheckoutPackId) {
    setBusyPack(packId);
    setCheckoutError(null);
    try {
      const url = await startPolarCheckout(packId);
      window.location.assign(url);
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Unable to start Polar checkout',
      );
      setBusyPack(null);
    }
  }

  function closeModal() {
    setDetail(null);
    setCheckoutError(null);
    setBusyPack(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clab-paywall-title"
      onClick={closeModal}
    >
      <div
        className="relative w-full max-w-xl rounded-3xl border border-[#2a2a33] bg-[#111115] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeModal}
          aria-label="Close modal"
          className="absolute right-4 top-4 rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/35 bg-indigo-500/10 px-3 py-1 text-[11px] font-semibold text-indigo-300">
          {isAuthRequired ? (
            <>
              <LogIn className="h-3.5 w-3.5" />
              {cloudMode ? 'Content Lab Cloud Account' : 'Sign In Required'}
            </>
          ) : (
            <>
              <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
              Lifetime Allowance / Balance Check
            </>
          )}
        </div>

        <h2
          id="clab-paywall-title"
          className="mt-3 pr-8 text-xl font-bold tracking-tight text-zinc-50"
        >
          {paywallHeadline}
        </h2>

        {detail.error && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{detail.error}</span>
          </div>
        )}

        {isAuthRequired ? (
          <div className="mt-4 space-y-4 text-xs">
            <p className="leading-relaxed text-zinc-300">
              Create a free account with Google or Email &amp; Password to claim
              your starter allowance: <strong>1 lifetime YPP Channel Audit</strong>{' '}
              plus <strong>3 lifetime research trials</strong> across Niche
              Outliers, Channel Breakdown, Keywords, Video Intel, and Pre-Publish
              Flight Checks. No credit card required.
            </p>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-[11px] text-zinc-400">
              Note: Free trial quotas are lifetime per account (never reset daily)
              and capped at 2 free-trial accounts per IP.
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/login"
                onClick={closeModal}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                <LogIn className="h-4 w-4" />
                Sign In or Create Free Account
              </Link>
              <Link
                href="/pricing"
                onClick={closeModal}
                className="inline-flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-xs font-semibold text-zinc-200 hover:border-zinc-700"
              >
                Pricing
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4 text-xs">
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
              <strong>Lifetime Trial Policy:</strong> Your 1 free YPP Audit and 3
              free research trials are lifetime starter grants and{' '}
              <strong>never reset daily</strong>. Top up non-expiring credits,
              upgrade to Creator Pro, or plug in your own keys in the BYOK Vault.
            </div>

            {checkoutError && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {checkoutError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              {PAYWALL_PACKS.map((pack) => {
                const isBusy = busyPack === pack.packId;
                return (
                  <button
                    key={pack.packId}
                    type="button"
                    disabled={busyPack !== null}
                    onClick={() => handleCheckout(pack.packId)}
                    className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition disabled:opacity-60 ${
                      pack.highlight
                        ? 'border-indigo-500/60 bg-indigo-600/15 hover:bg-indigo-600/25'
                        : 'border-zinc-800 bg-zinc-950/70 hover:border-indigo-500/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-zinc-200">
                          {pack.title}
                        </span>
                        {pack.highlight ? (
                          <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                        ) : (
                          <CreditCard className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-zinc-50">
                        {pack.price}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-snug text-zinc-400">
                        {pack.subtitle}
                      </p>
                    </div>

                    <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-300">
                      {isBusy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Redirecting...
                        </>
                      ) : (
                        <>
                          <Zap className="h-3.5 w-3.5" />
                          Checkout via Polar
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <Link
              href="/console"
              onClick={closeModal}
              className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 transition hover:bg-emerald-500/15"
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-4 w-4 shrink-0 text-emerald-300" />
                <div>
                  <div className="font-semibold text-emerald-200">
                    Have your own API key? Use Console BYOK Vault ($0/call)
                  </div>
                  <div className="text-[11px] text-emerald-300/80">
                    Encrypt Gemini, OpenAI, Anthropic, OpenRouter, or YouTube keys
                    with AES-256-GCM.
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white">
                Open Vault
              </span>
            </Link>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-500">
              <span>Miss = $0 · Cached &amp; errored calls refunded</span>
              <div className="flex items-center gap-3">
                <Link href="/pricing" onClick={closeModal} className="hover:text-zinc-300">
                  Pricing
                </Link>
                <Link href="/terms" onClick={closeModal} className="hover:text-zinc-300">
                  Terms
                </Link>
                <Link href="/privacy" onClick={closeModal} className="hover:text-zinc-300">
                  Privacy
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
