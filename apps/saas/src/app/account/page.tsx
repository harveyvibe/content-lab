'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Code2,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  Tv,
  User,
} from 'lucide-react';
import {
  creditsToMicros,
  formatCredits,
  microsToCredits,
  type ByokVaultEntryRecord,
  type ByokVaultProvider,
  type GatewayApiKeyRecord,
  type GatewayWorkspaceRecord,
} from '@content-lab/cloud/client';
import { signOut } from '@content-lab/cloud/auth-client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from '@content-lab/ui';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
  openPolarPortal,
  type AuthMeSnapshot,
} from '@/lib/saas-bus';

interface ConsoleData {
  workspace: GatewayWorkspaceRecord & {
    freeAuditsRemaining: number;
    freeTrialsRemaining: number;
  };
  todaySpendMicros: number;
  apiKeys: GatewayApiKeyRecord[];
  vaultSecrets: ByokVaultEntryRecord[];
}

const VAULT_PROVIDERS: Array<{ id: ByokVaultProvider; label: string }> = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic Claude' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'youtube', label: 'YouTube Data API v3' },
  { id: 'custom', label: 'Custom OpenAI-Compatible' },
];

export default function AccountPage() {
  const router = useRouter();
  const [authMe, setAuthMe] = useState<AuthMeSnapshot | null>(null);
  const [consoleData, setConsoleData] = useState<ConsoleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);

  // Developer API tab state
  const [origin, setOrigin] = useState('');
  const [newKeyName, setNewKeyName] = useState('');
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [creatingKey, setCreatingKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [vaultProvider, setVaultProvider] = useState<ByokVaultProvider>('gemini');
  const [vaultSecret, setVaultSecret] = useState('');
  const [savingVault, setSavingVault] = useState(false);

  const [dailyCapCredits, setDailyCapCredits] = useState('5000');
  const [savingCap, setSavingCap] = useState(false);

  // Account deletion modal state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meHttp, conHttp] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }),
        fetch('/api/console', { cache: 'no-store' }),
      ]);
      const meJson = (await meHttp.json().catch(() => null)) as AuthMeSnapshot | null;
      if (meJson) setAuthMe(meJson);

      const conJson = await conHttp.json().catch(() => ({}));
      if (!conHttp.ok) {
        notifyUpgradeFromResponse(conHttp.status, conJson);
        throw new Error(conJson.error || 'Sign in to manage your account.');
      }
      const typed = conJson as ConsoleData;
      setConsoleData(typed);
      setDailyCapCredits(String(microsToCredits(typed.workspace.dailySpendCapMicros)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load account.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  async function handlePortal() {
    setPortalBusy(true);
    try {
      const url = await openPolarPortal();
      window.location.assign(url);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not open billing portal.',
      );
      setPortalBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    dispatchQuotaRefresh();
    toast.success('Signed out.');
    router.push('/');
    router.refresh();
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE') return;
    setDeletingAccount(true);
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Failed to delete account.');
      }
      await signOut().catch(() => {});
      dispatchQuotaRefresh();
      setDeleteDialogOpen(false);
      toast.success(
        'Your account and all workspace data have been permanently deleted.',
      );
      router.push('/');
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to delete account.',
      );
      setDeletingAccount(false);
    }
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    setCreatingKey(true);
    try {
      const res = await fetch('/api/console', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_key', name: newKeyName.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        notifyUpgradeFromResponse(res.status, json);
        throw new Error(json.error || 'Failed to create API token.');
      }
      setCreatedToken(json.createdKey?.rawKey ?? null);
      setConsoleData(json as ConsoleData);
      setNewKeyName('');
      toast.success('API token created. Copy it now — it is only shown once.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create token.');
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRevokeKey(keyId: string) {
    const res = await fetch('/api/console', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke_key', keyId }),
    });
    const json = await res.json();
    if (res.ok) {
      setConsoleData(json as ConsoleData);
      toast.success('API token revoked.');
    } else {
      toast.error(json.error || 'Failed to revoke token.');
    }
  }

  async function handleSaveVault(e: React.FormEvent) {
    e.preventDefault();
    if (!vaultSecret.trim()) return;
    setSavingVault(true);
    try {
      const res = await fetch('/api/console', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_vault_secret',
          provider: vaultProvider,
          secret: vaultSecret.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to save provider key.');
      }
      setConsoleData(json as ConsoleData);
      setVaultSecret('');
      toast.success('Encrypted key saved to Vault.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save key.');
    } finally {
      setSavingVault(false);
    }
  }

  async function handleDeleteVault(provider: ByokVaultProvider) {
    const res = await fetch('/api/console', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_vault_secret', provider }),
    });
    const json = await res.json();
    if (res.ok) {
      setConsoleData(json as ConsoleData);
      toast.success('Key removed from Vault.');
    } else {
      toast.error(json.error || 'Failed to remove key.');
    }
  }

  async function handleSaveSpendCap(e: React.FormEvent) {
    e.preventDefault();
    const credits = Math.max(0, Math.round(Number(dailyCapCredits) || 0));
    setSavingCap(true);
    try {
      const res = await fetch('/api/console', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_spend_cap',
          dailySpendCapMicros: creditsToMicros(credits),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to update daily limit.');
      }
      setConsoleData(json as ConsoleData);
      toast.success('Daily credit limit updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update limit.');
    } finally {
      setSavingCap(false);
    }
  }

  function copyValue(id: string, value: string) {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedId(id);
      toast.success('Copied to clipboard.');
      setTimeout(() => setCopiedId(null), 1500);
    });
  }

  const mcpUrl = origin ? `${origin}/mcp` : '/mcp';
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'content-lab': {
          url: mcpUrl,
          headers: {
            Authorization: 'Bearer clab_live_YOUR_TOKEN',
          },
        },
      },
    },
    null,
    2,
  );

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-cl-ink-secondary">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading account…
      </div>
    );
  }

  if (error || !consoleData) {
    return (
      <div className="rounded-3xl border border-cl-border bg-cl-surface p-8 text-center">
        <p className="text-sm text-cl-ink-secondary">
          {error || 'Sign in to view your account.'}
        </p>
        <Link
          href="/login?next=%2Faccount"
          className="mt-4 inline-flex rounded-xl bg-cl-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-cl-accent-hover"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const { workspace, todaySpendMicros, apiKeys, vaultSecrets } = consoleData;
  const user = authMe?.user ?? null;

  return (
    <div className="space-y-6">
      <section
        className="rounded-3xl border border-cl-border bg-cl-surface p-6"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <h1 className="text-2xl font-bold tracking-tight text-cl-ink">
          Account Settings
        </h1>
        <p className="mt-1 text-sm text-cl-ink-secondary">
          Manage your creator profile, subscription, and optional developer integrations.
        </p>
      </section>

      <Tabs defaultValue="account" className="space-y-4">
        <TabsList>
          <TabsTrigger value="account">
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            Account &amp; Plan
          </TabsTrigger>
          <TabsTrigger value="developer">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Developer API
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: ACCOUNT & PLAN */}
        <TabsContent value="account" className="space-y-5">
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {user?.image ? (
                  <img
                    src={user.image}
                    alt={user.name || user.email}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cl-accent-soft text-lg font-bold text-cl-accent-ink">
                    {(user?.name || user?.email || 'C').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-base font-bold text-cl-ink">
                    {user?.name || workspace.name}
                  </div>
                  <div className="text-xs text-cl-ink-secondary">
                    {user?.email || 'Signed-in Creator'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2 text-xs font-semibold text-cl-danger transition-colors hover:bg-cl-danger-soft"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Plan</div>
                <div className="mt-1 text-lg font-bold text-cl-ink">
                  {workspace.plan === 'pro' ? 'Creator Pro' : 'Starter'}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Creator Credits</div>
                <div className="mt-1 text-lg font-bold text-cl-accent">
                  {formatCredits(workspace.balanceMicros)}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Free Audits Left</div>
                <div className="mt-1 text-lg font-bold text-cl-ink">
                  {workspace.freeAuditsRemaining} / {workspace.freeAuditsLimit}
                </div>
              </div>
              <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
                <div className="text-xs text-cl-ink-secondary">Free Trials Left</div>
                <div className="mt-1 text-lg font-bold text-cl-ink">
                  {workspace.freeTrialsRemaining} / {workspace.freeTrialsLimit}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-cl-border pt-5">
              <Link
                href="/billing"
                className="inline-flex items-center gap-1.5 rounded-xl bg-cl-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-cl-accent-hover"
              >
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                Add Credits or Upgrade
              </Link>
              <button
                type="button"
                onClick={handlePortal}
                disabled={portalBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2.5 text-xs font-semibold text-cl-ink hover:bg-cl-surface-subtle disabled:opacity-50"
              >
                {portalBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Manage Subscription
              </button>
            </div>
          </section>

          {/* Connected YouTube Channel Quick Card */}
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <Tv className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-cl-ink">
                    Connected YouTube Channel
                  </h2>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-cl-ink-secondary">
                    Connect your YouTube channel via read-only Google OAuth in
                    Creator Desk to review reach, retention, and weekly
                    production briefs. Disconnect anytime.
                  </p>
                </div>
              </div>
              <Link
                href="/creator"
                className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 py-2.5 text-xs font-semibold text-cl-ink transition-colors hover:bg-cl-surface-subtle"
              >
                Open Creator Desk
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* Danger Zone — Delete Account & Data */}
          <section
            className="rounded-3xl border border-cl-danger/30 bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cl-danger-soft text-cl-danger">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-cl-danger">
                    Danger Zone — Delete Account &amp; Data
                  </h2>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-cl-ink-secondary">
                    Permanently delete your Content Lab account, active
                    sessions, workspace, API tokens, encrypted BYOK vault keys,
                    connected YouTube OAuth tokens, saved videos, watchlists,
                    audits, AI Coach threads, and usage logs. Active Creator Pro
                    subscriptions must be cancelled and past their billing
                    period end before deleting your account. This action cannot
                    be undone.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmText('');
                  setDeleteDialogOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cl-danger/40 bg-cl-danger-soft px-4 py-2.5 text-xs font-semibold text-cl-danger transition-colors hover:bg-cl-danger hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete Account &amp; Data
              </button>
            </div>
          </section>
        </TabsContent>

        {/* TAB 2: DEVELOPER API (Tucked Away) */}
        <TabsContent value="developer" className="space-y-5">
          {/* API Tokens */}
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex items-center gap-2 text-base font-bold text-cl-ink">
              <KeyRound className="h-4 w-4 text-cl-accent" aria-hidden="true" />
              API Tokens
            </div>
            <p className="mt-1 text-xs text-cl-ink-secondary">
              Create bearer tokens (<code className="font-mono">clab_live_…</code>) for REST API calls and remote MCP clients.
            </p>

            <form
              onSubmit={handleCreateKey}
              className="mt-4 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                aria-label="API token label"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Token name (e.g., Claude Desktop, Automation)…"
                className="h-10 flex-1 rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-xs text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingKey || !newKeyName.trim()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-cl-accent px-4 text-xs font-semibold text-white hover:bg-cl-accent-hover disabled:opacity-50"
              >
                {creatingKey ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Create Token
              </button>
            </form>

            {createdToken && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
                <div className="font-semibold text-emerald-900">
                  Copy your new token now — it will not be displayed again:
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 font-mono text-cl-ink">
                  <span className="truncate">{createdToken}</span>
                  <button
                    type="button"
                    onClick={() => copyValue('new-token', createdToken)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cl-accent-soft px-2.5 py-1 text-[11px] font-semibold text-cl-accent-ink"
                  >
                    {copiedId === 'new-token' ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    Copy
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 space-y-2 text-xs">
              {apiKeys.length === 0 ? (
                <p className="text-cl-ink-muted">No active API tokens yet.</p>
              ) : (
                apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle px-3.5 py-2.5"
                  >
                    <div>
                      <span className="font-semibold text-cl-ink">{k.name}</span>
                      <span className="ml-2 font-mono text-[11px] text-cl-ink-muted">
                        {k.keyPrefix}…
                      </span>
                      {k.revokedAt && (
                        <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          Revoked
                        </span>
                      )}
                    </div>
                    {!k.revokedAt && (
                      <button
                        type="button"
                        onClick={() => handleRevokeKey(k.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] font-semibold text-cl-danger hover:bg-cl-danger-soft"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Revoke
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Remote MCP URL Snippet */}
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-cl-ink">
                  Remote MCP Endpoint
                </h2>
                <p className="mt-0.5 text-xs text-cl-ink-secondary">
                  Connect Cursor, Claude Desktop, or custom AI agents directly to your workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyValue('mcp-json', mcpSnippet)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border-strong bg-cl-surface px-3 py-1.5 text-xs font-semibold text-cl-ink hover:bg-cl-surface-subtle"
              >
                {copiedId === 'mcp-json' ? (
                  <Check className="h-3.5 w-3.5 text-cl-success" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Copy Config
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-2xl border border-cl-border bg-cl-surface-subtle p-4 font-mono text-xs text-cl-ink">
              {mcpSnippet}
            </pre>
          </section>

          {/* Optional BYOK Vault */}
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <div className="flex items-center gap-2 text-base font-bold text-cl-ink">
              <ShieldCheck className="h-4 w-4 text-cl-success" aria-hidden="true" />
              Optional Provider Key Vault (AES-256-GCM)
            </div>
            <p className="mt-1 text-xs text-cl-ink-secondary">
              Managed AI works out of the box. Optionally add your own provider API key to run AI tools with 0 platform credits.
            </p>

            <form
              onSubmit={handleSaveVault}
              className="mt-4 flex flex-col gap-2 sm:flex-row"
            >
              <select
                aria-label="Provider"
                value={vaultProvider}
                onChange={(e) =>
                  setVaultProvider(e.target.value as ByokVaultProvider)
                }
                className="h-10 rounded-xl border border-cl-border-strong bg-cl-surface px-3 text-xs font-medium text-cl-ink focus:border-cl-accent focus:outline-none"
              >
                {VAULT_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                type="password"
                aria-label="Provider API key"
                autoComplete="off"
                value={vaultSecret}
                onChange={(e) => setVaultSecret(e.target.value)}
                placeholder="Paste provider API key…"
                className="h-10 flex-1 rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-xs text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingVault || !vaultSecret.trim()}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-cl-accent px-4 text-xs font-semibold text-white hover:bg-cl-accent-hover disabled:opacity-50"
              >
                {savingVault ? 'Saving…' : 'Save Encrypted Key'}
              </button>
            </form>

            {vaultSecrets.length > 0 && (
              <div className="mt-4 space-y-2 text-xs">
                {vaultSecrets.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-cl-border bg-cl-surface-subtle px-3.5 py-2.5"
                  >
                    <div>
                      <span className="font-semibold capitalize text-cl-ink">
                        {entry.provider}
                      </span>
                      <span className="ml-2 font-mono text-[11px] text-cl-ink-muted">
                        {entry.maskedPreview}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteVault(entry.provider)}
                      aria-label={`Remove ${entry.provider} key`}
                      className="rounded-lg p-1 text-cl-ink-muted hover:text-cl-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Daily Credit Limit */}
          <section
            className="rounded-3xl border border-cl-border bg-cl-surface p-6"
            style={{ boxShadow: 'var(--cl-card-shadow)' }}
          >
            <h2 className="text-base font-bold text-cl-ink">
              Daily Credit Spend Guard
            </h2>
            <p className="mt-1 text-xs tabular-nums text-cl-ink-secondary">
              Today&apos;s usage: <strong className="text-cl-ink">{formatCredits(todaySpendMicros)}</strong>. Set a daily ceiling (0 disables the cap).
            </p>
            <form
              onSubmit={handleSaveSpendCap}
              className="mt-4 flex flex-wrap items-center gap-2.5"
            >
              <input
                type="number"
                min="0"
                step="100"
                aria-label="Daily credit cap"
                value={dailyCapCredits}
                onChange={(e) => setDailyCapCredits(e.target.value)}
                className="h-10 w-40 rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm font-mono tabular-nums text-cl-ink focus:border-cl-accent focus:outline-none"
              />
              <span className="text-xs text-cl-ink-secondary">credits / day</span>
              <button
                type="submit"
                disabled={savingCap}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface-subtle px-4 text-xs font-semibold text-cl-ink hover:bg-cl-surface disabled:opacity-50"
              >
                {savingCap ? 'Saving…' : 'Save Limit'}
              </button>
            </form>
          </section>
        </TabsContent>
      </Tabs>

      {/* Delete Account Confirmation Modal */}
      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          if (!deletingAccount) {
            setDeleteDialogOpen(open);
            if (!open) setDeleteConfirmText('');
          }
        }}
      >
        <DialogContent className="max-w-md border-cl-border-strong bg-cl-surface p-6 text-cl-ink">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-cl-danger">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Permanently Delete Account &amp; Data
            </DialogTitle>
            <DialogDescription className="pt-1 text-xs leading-relaxed text-cl-ink-secondary">
              This immediately purges your user account, workspace credits,
              connected YouTube OAuth tokens, saved videos, watchlists, audits,
              AI Coach threads, API keys, and encrypted vault secrets. If you
              have an active Creator Pro subscription, cancel it first in Manage
              Subscription.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleDeleteAccount} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="confirm-delete-input"
                className="block text-xs font-medium text-cl-ink"
              >
                Type <code className="rounded bg-cl-surface-subtle px-1.5 py-0.5 font-mono font-bold text-cl-danger">DELETE</code> to confirm:
              </label>
              <input
                id="confirm-delete-input"
                type="text"
                autoComplete="off"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="mt-2 h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 font-mono text-xs text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-danger focus:outline-none"
              />
            </div>

            <DialogFooter className="gap-2 sm:justify-end">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteDialogOpen(false)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-cl-border-strong bg-cl-surface px-4 text-xs font-semibold text-cl-ink hover:bg-cl-surface-subtle disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  deletingAccount || deleteConfirmText.trim() !== 'DELETE'
                }
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-cl-danger px-4 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-45"
              >
                {deletingAccount ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    Deleting…
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Permanently Delete Account
                  </>
                )}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
