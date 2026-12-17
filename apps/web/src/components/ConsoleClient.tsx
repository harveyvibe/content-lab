'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  CreditCard,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  formatMicroUsd,
  formatRelativeAge,
  type ByokVaultEntryRecord,
  type ByokVaultProvider,
  type CreditLedgerRecord,
  type GatewayApiKeyRecord,
  type GatewayCallLogRecord,
  type GatewayWorkspaceRecord,
  type ProxyPoolStats,
} from '@content-lab/core/client';
import {
  dispatchQuotaRefresh,
  notifyPaywallFromResponse,
  startPolarCheckout,
  type CheckoutPackId,
} from '@/components/PaywallModal';

interface ConsoleState {
  workspace: GatewayWorkspaceRecord;
  todaySpendMicros: number;
  apiKeys: GatewayApiKeyRecord[];
  vaultSecrets: ByokVaultEntryRecord[];
  ledger: CreditLedgerRecord[];
  callLogs: GatewayCallLogRecord[];
  cloudMode: boolean;
  proxyPool: ProxyPoolStats;
}

const VAULT_PROVIDERS: Array<{ id: ByokVaultProvider; label: string }> = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic Claude' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'youtube', label: 'YouTube Data API v3' },
  { id: 'custom', label: 'Custom OpenAI API' },
];

export function ConsoleClient() {
  const [data, setData] = useState<ConsoleState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checkoutBusyPack, setCheckoutBusyPack] =
    useState<CheckoutPackId | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');

  const [newKeyName, setNewKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [spendCapUsd, setSpendCapUsd] = useState('5.00');
  const [vaultProvider, setVaultProvider] =
    useState<ByokVaultProvider>('gemini');
  const [vaultSecret, setVaultSecret] = useState('');

  async function loadConsole() {
    setLoading(true);
    setAuthRequired(false);
    setError(null);
    try {
      const res = await fetch('/api/console', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          setAuthRequired(true);
          return;
        }
        throw new Error(json.error || 'Failed to load console');
      }
      setData(json as ConsoleState);
      setSpendCapUsd(
        ((json.workspace?.dailySpendCapMicros ?? 5_000_000) / 1_000_000).toFixed(
          2,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Console load failed');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConsole();
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
      const params = new URLSearchParams(window.location.search);
      const checkoutStatus = params.get('checkout');
      if (checkoutStatus === 'success') {
        setCheckoutNotice(
          'Checkout completed! Your Polar credits or Creator Pro plan will activate as soon as the webhook finishes processing.',
        );
      }
    }
  }, []);

  async function postAction(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/console', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Operation failed');
      }
      if (json.createdKey?.rawKey) {
        setRevealedKey(json.createdKey.rawKey);
      }
      setData(json as ConsoleState);
      dispatchQuotaRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setBusy(false);
    }
  }

  async function deleteAction(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/console', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyPaywallFromResponse(res.status, json);
        throw new Error(json.error || 'Delete failed');
      }
      setData(json as ConsoleState);
      dispatchQuotaRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  async function handlePolarCheckout(packId: CheckoutPackId) {
    setCheckoutBusyPack(packId);
    setError(null);
    try {
      const checkoutUrl = await startPolarCheckout(packId);
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Polar checkout failed');
      setCheckoutBusyPack(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading Developer Console...
      </div>
    );
  }

  if (authRequired) {
    return (
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-8 text-center">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-300">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-zinc-50">
          Sign in to access your API Keys, Credits &amp; BYOK Vault
        </h1>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
          In Cloud Mode, your encrypted BYOK secrets, prepaid micro-credit balance,
          lifetime trial counters, and gateway API keys are scoped privately to your
          account.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <LogIn className="h-4 w-4" />
            Sign In / Create Free Account
          </Link>
          <Link
            href="/pricing"
            className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-700"
          >
            View Pricing
          </Link>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
        {error || 'Unable to load developer console.'}
      </div>
    );
  }

  const { workspace, todaySpendMicros, apiKeys, vaultSecrets, ledger, callLogs } =
    data;
  const spendRatio =
    workspace.dailySpendCapMicros > 0
      ? Math.min(100, Math.round((todaySpendMicros / workspace.dailySpendCapMicros) * 100))
      : 0;
  const auditsLimit = workspace.freeAuditsLimit ?? 1;
  const auditsUsed = workspace.freeAuditsUsed ?? 0;
  const auditsRemaining = Math.max(0, auditsLimit - auditsUsed);
  const trialsLimit = workspace.freeTrialsLimit ?? 3;
  const trialsUsed = workspace.freeTrialsUsed ?? 0;
  const trialsRemaining = Math.max(0, trialsLimit - trialsUsed);
  const isPro =
    workspace.plan === 'pro' &&
    (!workspace.proExpiresAt || Date.parse(workspace.proExpiresAt) > Date.now());

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-50">
              API Keys, Micro-Credits & BYOK Vault
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Manage prepaid pay-per-call credits, daily spend caps, server-encrypted BYOK secrets, and API tokens for Remote MCP (<code className="text-indigo-300">{origin ? `${origin}/mcp` : '/mcp'}</code>).
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-300">
            Proxy Pool:{' '}
            <span className="font-semibold text-emerald-300">
              {data.proxyPool.enabled
                ? `${data.proxyPool.healthyProxies}/${data.proxyPool.totalProxies} healthy`
                : 'Local Direct'}
            </span>
          </div>
        </div>
      </section>

      {checkoutNotice && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-200">
          {checkoutNotice}
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Lifetime Free Allowance (Cloud Mode) */}
      {data.cloudMode && (
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Sparkles className="h-4 w-4 text-indigo-400" />
                Lifetime Free Allowance
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Lifetime allowance — does not reset daily. Once exhausted, run
                calls using prepaid credits, Creator Pro, or your BYOK Vault keys.
              </p>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-[11px] font-bold ${
                isPro
                  ? 'border-indigo-400/50 bg-indigo-500/20 text-indigo-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300'
              }`}
            >
              {isPro
                ? `Creator Pro Active${workspace.proExpiresAt ? ` (renews ${formatRelativeAge(workspace.proExpiresAt)})` : ''}`
                : 'Free Trial Tier'}
            </span>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 text-xs">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
              <div className="flex items-center justify-between">
                <span className="font-medium text-zinc-300">
                  Free YPP Audits
                </span>
                <span className="font-mono font-bold text-zinc-100">
                  {auditsUsed} / {auditsLimit} used ({auditsRemaining} left)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all"
                  style={{
                    width: `${
                      auditsLimit > 0
                        ? Math.min(100, Math.round((auditsUsed / auditsLimit) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
              <div className="flex items-center justify-between">
                <span className="font-medium text-zinc-300">
                  Free Research Trials
                </span>
                <span className="font-mono font-bold text-zinc-100">
                  {trialsUsed} / {trialsLimit} used ({trialsRemaining} left)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all"
                  style={{
                    width: `${
                      trialsLimit > 0
                        ? Math.min(100, Math.round((trialsUsed / trialsLimit) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Wallet + Daily Spend Cap */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Wallet className="h-4 w-4 text-emerald-400" />
              Prepaid Credit Wallet
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              Miss = $0
            </span>
          </div>

          <div className="mt-4 flex items-baseline gap-3">
            <div className="text-3xl font-extrabold text-zinc-50">
              {formatMicroUsd(workspace.balanceMicros)}
            </div>
            <span className="text-xs text-zinc-400">
              Workspace: {workspace.name}
            </span>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Today&apos;s Spend</span>
              <span className="font-mono text-zinc-200">
                {formatMicroUsd(todaySpendMicros)} /{' '}
                {formatMicroUsd(workspace.dailySpendCapMicros)}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{ width: `${Math.max(2, spendRatio)}%` }}
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {!data.cloudMode ? (
              <>
                {[5, 20, 50].map((usd) => (
                  <button
                    key={usd}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      postAction({
                        action: 'sandbox_topup',
                        amountMicros: usd * 1_000_000,
                      })
                    }
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    + ${usd}.00 Sandbox Top-Up
                  </button>
                ))}
              </>
            ) : (
              <>
                {(
                  [
                    { packId: 'pack_5', label: 'Top Up $5' },
                    { packId: 'pack_20', label: 'Top Up $20' },
                    { packId: 'pack_50', label: 'Top Up $50' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.packId}
                    type="button"
                    disabled={checkoutBusyPack !== null}
                    onClick={() => handlePolarCheckout(item.packId)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    {checkoutBusyPack === item.packId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="h-3.5 w-3.5" />
                    )}
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={checkoutBusyPack !== null}
                  onClick={() => handlePolarCheckout('pro_monthly')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {checkoutBusyPack === 'pro_monthly' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {isPro ? 'Renew Pro $15/mo' : 'Upgrade to Pro $15/mo'}
                </button>
              </>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Math.round(Number(spendCapUsd) * 1_000_000);
              if (Number.isFinite(parsed) && parsed >= 0) {
                postAction({
                  action: 'update_spend_cap',
                  dailySpendCapMicros: parsed,
                });
              }
            }}
            className="mt-4 flex items-end gap-2 border-t border-zinc-800 pt-4 text-xs"
          >
            <div className="flex-1">
              <label className="block text-zinc-400">
                Daily Spend Cap (USD — HTTP 429 guard)
              </label>
              <input
                type="number"
                step="0.50"
                min="0"
                value={spendCapUsd}
                onChange={(e) => setSpendCapUsd(e.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-zinc-800 px-4 py-2 font-semibold text-zinc-100 hover:bg-zinc-700"
            >
              Update Cap
            </button>
          </form>
        </section>

        {/* Encrypted BYOK Vault */}
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Lock className="h-4 w-4 text-indigo-400" />
              AES-256-GCM BYOK Key Vault
            </div>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              Your Key Always Wins = $0
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Keys stored here stay encrypted server-side and make matching AI tools completely unmetered ($0/call).
          </p>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!vaultSecret.trim()) return;
              await postAction({
                action: 'upsert_vault_secret',
                provider: vaultProvider,
                secret: vaultSecret.trim(),
              });
              setVaultSecret('');
            }}
            className="mt-4 grid gap-2 sm:grid-cols-12 text-xs"
          >
            <select
              value={vaultProvider}
              onChange={(e) =>
                setVaultProvider(e.target.value as ByokVaultProvider)
              }
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 sm:col-span-4"
            >
              {VAULT_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              type="password"
              value={vaultSecret}
              onChange={(e) => setVaultSecret(e.target.value)}
              placeholder="Paste provider API key..."
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 sm:col-span-5"
            />
            <button
              type="submit"
              disabled={busy || !vaultSecret.trim()}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 sm:col-span-3"
            >
              <Plus className="h-3.5 w-3.5" /> Store Key
            </button>
          </form>

          <div className="mt-4 space-y-2 text-xs">
            {vaultSecrets.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-zinc-500">
                No encrypted BYOK secrets stored in Vault yet.
              </div>
            ) : (
              vaultSecrets.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5"
                >
                  <div>
                    <span className="font-semibold uppercase text-indigo-300">
                      {entry.provider}
                    </span>
                    <span className="ml-3 font-mono text-zinc-400">
                      {entry.maskedPreview}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      deleteAction({
                        action: 'delete_vault_secret',
                        provider: entry.provider,
                      })
                    }
                    className="text-rose-400 hover:text-rose-300"
                    title="Delete secret"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* API Keys & Remote MCP Quick-Connect */}
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <KeyRound className="h-4 w-4 text-amber-400" />
            Gateway API Tokens (Remote MCP & REST)
          </div>
          <code className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-[11px] text-indigo-300">
            claude mcp add --transport http content-lab {origin ? `${origin}/mcp` : '<origin>/mcp'}
          </code>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newKeyName.trim()) return;
            await postAction({
              action: 'create_key',
              name: newKeyName.trim(),
            });
            setNewKeyName('');
          }}
          className="mt-4 flex flex-col gap-2 sm:flex-row text-xs"
        >
          <input
            type="text"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Token label (e.g. Claude Code, n8n Production)..."
            className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !newKeyName.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Generate API Key
          </button>
        </form>

        {revealedKey && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs">
            <div>
              <div className="font-semibold text-emerald-200">
                Save this token now — it is hashed and will not be shown again:
              </div>
              <code className="mt-1 block font-mono text-emerald-100">
                {revealedKey}
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(revealedKey).then(() => {
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 1500);
                });
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-zinc-950 px-3 py-1.5 font-medium text-emerald-200"
            >
              {copiedKey ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy Token
                </>
              )}
            </button>
          </div>
        )}

        <div className="mt-4 space-y-2 text-xs">
          {apiKeys.length === 0 ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-zinc-500">
              No API keys created yet.
            </div>
          ) : (
            apiKeys.map((k) => (
              <div
                key={k.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-2.5"
              >
                <div>
                  <span className="font-semibold text-zinc-100">{k.name}</span>
                  <code className="ml-3 rounded bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                    {k.keyPrefix}••••
                  </code>
                  <span className="ml-3 text-[11px] text-zinc-500">
                    Created {formatRelativeAge(k.createdAt)}
                  </span>
                </div>
                {k.revokedAt ? (
                  <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                    Revoked
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      deleteAction({ action: 'revoke_key', keyId: k.id })
                    }
                    className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-rose-300 hover:border-rose-500/40"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Call Logs & Ledger */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Activity className="h-4 w-4 text-indigo-400" />
            Recent Tool Calls ({callLogs.length})
          </div>
          <div className="mt-3 max-h-[340px] space-y-2 overflow-y-auto text-xs">
            {callLogs.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-zinc-500">
                No gateway tool calls recorded yet.
              </div>
            ) : (
              callLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono font-semibold text-zinc-200">
                      {log.toolId}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {log.transport} · {log.latencyMs}ms ·{' '}
                      {formatRelativeAge(log.createdAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                      {log.billingMode}
                    </span>
                    <span className="font-mono font-bold text-zinc-100">
                      {formatMicroUsd(log.costMicros)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Credit Ledger ({ledger.length})
          </div>
          <div className="mt-3 max-h-[340px] space-y-2 overflow-y-auto text-xs">
            {ledger.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-zinc-200">
                    {item.description}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {item.entryType} · Balance after:{' '}
                    {formatMicroUsd(item.balanceAfterMicros)}
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono font-bold ${
                    item.amountMicros >= 0 ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {item.amountMicros >= 0 ? '+' : ''}
                  {formatMicroUsd(item.amountMicros)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
