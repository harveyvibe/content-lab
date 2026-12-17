'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Save,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AiProviderId,
  AppSettings,
  DataMode,
} from '@content-lab/core/client';
import { Button, toast } from '@content-lab/ui';

interface CacheStats {
  dbPath: string;
  cacheEntriesCount: number;
  channelsCount: number;
  videosCount: number;
  snapshotsCount: number;
}

const AI_PROVIDERS: Array<{
  id: AiProviderId;
  name: string;
  defaultModel: string;
  badge: string;
  needsKey: boolean;
}> = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    badge: 'Vision + Fast',
    needsKey: true,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    badge: 'Vision + JSON',
    needsKey: true,
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    defaultModel: 'claude-3-7-sonnet-latest',
    badge: 'Copywriting + Vision',
    needsKey: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    defaultModel: 'google/gemini-2.5-flash',
    badge: 'Multi-Model',
    needsKey: true,
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    defaultModel: 'llama3.2',
    badge: '100% Free Local',
    needsKey: false,
  },
  {
    id: 'custom',
    name: 'Custom OpenAI API',
    defaultModel: 'gpt-4o-mini',
    badge: 'vLLM / LM Studio',
    needsKey: false,
  },
];

export function SettingsClient() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [stats, setStats] = useState<CacheStats | null>(null);
  const [loading, setLoading] = useState(true);

  const [dataMode, setDataMode] = useState<DataMode>('hybrid');
  const [youtubeApiKey, setYoutubeApiKey] = useState('');
  const [aiProvider, setAiProvider] = useState<AiProviderId>('gemini');
  const [aiModel, setAiModel] = useState('gemini-2.5-flash');
  const [openaiKey, setOpenaiKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [openrouterKey, setOpenrouterKey] = useState('');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('http://127.0.0.1:11434');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [defaultHl, setDefaultHl] = useState('en');
  const [defaultGl, setDefaultGl] = useState('US');

  const [saving, setSaving] = useState(false);
  const [testingTarget, setTestingTarget] = useState<'youtube' | 'ai' | null>(
    null,
  );
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  async function loadSettings() {
    setLoading(true);
    try {
      const res = await fetch('/api/settings');
      const json = await res.json();
      if (json.settings) {
        const s = json.settings as AppSettings;
        setSettings(s);
        setDataMode(s.dataMode);
        setAiProvider(s.aiProvider);
        setAiModel(s.aiModel);
        setOllamaBaseUrl(s.ollamaBaseUrl || 'http://127.0.0.1:11434');
        setCustomBaseUrl(s.customBaseUrl || '');
        setDefaultHl(s.defaultHl || 'en');
        setDefaultGl(s.defaultGl || 'US');
      }
      if (json.stats) {
        setStats(json.stats as CacheStats);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataMode,
          youtubeApiKey: youtubeApiKey || undefined,
          aiProvider,
          aiModel,
          openaiApiKey: openaiKey || undefined,
          anthropicApiKey: anthropicKey || undefined,
          geminiApiKey: geminiKey || undefined,
          openrouterApiKey: openrouterKey || undefined,
          ollamaBaseUrl,
          customBaseUrl,
          customApiKey: customApiKey || undefined,
          defaultHl,
          defaultGl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save settings');
      setSettings(json.settings);
      setYoutubeApiKey('');
      setOpenaiKey('');
      setAnthropicKey('');
      setGeminiKey('');
      setOpenrouterKey('');
      setCustomApiKey('');
      setStatusMsg({ type: 'ok', text: 'Settings saved locally in SQLite.' });
      toast.success('Settings saved to local SQLite');
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Save failed';
      setStatusMsg({ type: 'err', text });
      toast.error(text);
    } finally {
      setSaving(false);
    }
  }

  async function clearSecret(field: string) {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: true }),
    });
    if (res.ok) {
      const json = await res.json();
      setSettings(json.settings);
      setStatusMsg({ type: 'ok', text: 'API key cleared.' });
      toast.success('API key cleared');
    }
  }

  async function testConnection(target: 'youtube' | 'ai') {
    setTestingTarget(target);
    setStatusMsg(null);
    try {
      const activeKey =
        aiProvider === 'openai'
          ? openaiKey
          : aiProvider === 'anthropic'
            ? anthropicKey
            : aiProvider === 'gemini'
              ? geminiKey
              : aiProvider === 'openrouter'
                ? openrouterKey
                : customApiKey;

      const payload =
        target === 'youtube'
          ? { target: 'youtube', youtubeApiKey: youtubeApiKey || undefined }
          : {
              target: 'ai',
              provider: aiProvider,
              model: aiModel,
              apiKey: activeKey || undefined,
              baseUrl:
                aiProvider === 'ollama'
                  ? ollamaBaseUrl
                  : aiProvider === 'custom'
                    ? customBaseUrl
                    : undefined,
            };

      const res = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Connection test failed');
      const okText =
        target === 'youtube'
          ? `YouTube API verified (resolved "${json.channelTitle}").`
          : `AI Provider "${json.provider}" (${json.model}) replied: ${json.reply}`;
      setStatusMsg({ type: 'ok', text: okText });
      toast.success(okText);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Test failed';
      setStatusMsg({ type: 'err', text: errText });
      toast.error(errText);
    } finally {
      setTestingTarget(null);
    }
  }

  async function handleClearCache() {
    const res = await fetch('/api/settings/cache', { method: 'DELETE' });
    const json = await res.json();
    if (res.ok) {
      setStats(json.stats);
      setStatusMsg({ type: 'ok', text: 'SQLite query cache cleared.' });
      toast.success('SQLite query cache cleared');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-cl-ink-secondary">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading local settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-cl-border bg-cl-surface p-6">
        <div>
          <h1 className="text-xl font-bold text-cl-ink">
            BYOK &amp; Ollama Settings
          </h1>
          <p className="mt-1 text-xs text-cl-ink-secondary">
            All keys stay strictly on your local machine in SQLite (or{' '}
            <code className="font-mono">.env</code>)—never sent to any backend other than the provider you configure.
          </p>
        </div>
        <Link
          href="/mcp"
          className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border bg-cl-surface-subtle px-3.5 py-2 text-xs font-semibold text-cl-ink hover:border-cl-accent/50"
        >
          <Terminal className="h-3.5 w-3.5 text-cl-accent" />
          MCP &amp; CLI Setup
        </Link>
      </section>

      {statusMsg && (
        <div
          className={`flex items-center gap-2 rounded-2xl border p-4 text-xs ${
            statusMsg.type === 'ok'
              ? 'border-cl-success/40 bg-cl-success-soft text-cl-success'
              : 'border-cl-danger/40 bg-cl-danger-soft text-cl-danger'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* YouTube Data Engine */}
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-cl-ink">
            <KeyRound className="h-4 w-4 text-cl-accent" />
            YouTube Data Engine
          </div>
          <p className="mt-1 text-xs text-cl-ink-secondary">
            Works 100% Zero-Key via InnerTube + RSS + Google Suggest. Optionally add a free Google Cloud YouTube Data API v3 key (uses only 3 quota units per channel).
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              {
                id: 'hybrid' as DataMode,
                title: 'Hybrid (Recommended)',
                desc: 'Zero-key search + optional Data API v3 enrichment with auto-fallback',
              },
              {
                id: 'innertube' as DataMode,
                title: 'Zero-Key Only',
                desc: 'Pure InnerTube + RSS + Google Suggest without API keys',
              },
              {
                id: 'data_api' as DataMode,
                title: 'Official Data API v3',
                desc: 'Uses your YouTube Data API v3 key first (falls back on 403)',
              },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDataMode(m.id)}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  dataMode === m.id
                    ? 'border-cl-accent/60 bg-cl-accent-soft'
                    : 'border-cl-border bg-cl-surface-subtle hover:border-cl-border-strong'
                }`}
              >
                <div className="text-xs font-semibold text-cl-ink">
                  {m.title}
                </div>
                <div className="mt-1 text-[11px] text-cl-ink-secondary">
                  {m.desc}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-cl-ink">
                YouTube Data API v3 Key (Optional BYOK)
                {settings?.youtubeApiKeyMasked && (
                  <span className="ml-2 font-mono text-cl-success">
                    Saved: {settings.youtubeApiKeyMasked}
                  </span>
                )}
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="password"
                  value={youtubeApiKey}
                  onChange={(e) => setYoutubeApiKey(e.target.value)}
                  placeholder={
                    settings?.hasYoutubeApiKey
                      ? 'Enter new key to replace...'
                      : 'AIzaSy...'
                  }
                  className="w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none"
                />
                <Button
                  variant="secondary"
                  onClick={() => testConnection('youtube')}
                  disabled={testingTarget === 'youtube'}
                >
                  {testingTarget === 'youtube' ? 'Testing...' : 'Test Key'}
                </Button>
                {settings?.hasYoutubeApiKey && (
                  <button
                    type="button"
                    onClick={() => clearSecret('clearYoutubeApiKey')}
                    className="shrink-0 rounded-xl border border-cl-border bg-cl-surface-subtle px-2.5 text-xs text-cl-danger hover:border-cl-danger/40"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  Default Lang (<code className="font-mono">hl</code>)
                </label>
                <input
                  type="text"
                  value={defaultHl}
                  onChange={(e) => setDefaultHl(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3 py-2 font-mono text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  Region (<code className="font-mono">gl</code>)
                </label>
                <input
                  type="text"
                  value={defaultGl}
                  onChange={(e) => setDefaultGl(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3 py-2 font-mono text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* AI Provider BYOK + Ollama */}
        <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-cl-ink">
            <Sparkles className="h-4 w-4 text-cl-accent" />
            AI Provider (BYOK &amp; Local Ollama — Zero Markup)
          </div>
          <p className="mt-1 text-xs text-cl-ink-secondary">
            Pick any LLM provider for Outlier Breakdowns, Multimodal Thumbnail Vision Audits, Title/Hook Remixes, Transcript Pacing, and YPP Deep Reviews.
          </p>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {AI_PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setAiProvider(p.id);
                  setAiModel(p.defaultModel);
                }}
                className={`rounded-2xl border p-3 text-left transition ${
                  aiProvider === p.id
                    ? 'border-cl-accent/60 bg-cl-accent-soft'
                    : 'border-cl-border bg-cl-surface-subtle hover:border-cl-border-strong'
                }`}
              >
                <div className="text-xs font-semibold text-cl-ink">
                  {p.name}
                </div>
                <div className="mt-1 text-[10px] font-medium text-cl-accent-ink">
                  {p.badge}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-cl-ink">
                Model ID
              </label>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 font-mono text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
              />
            </div>

            {aiProvider === 'gemini' && (
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  Google Gemini API Key
                  {settings?.geminiApiKeyMasked && (
                    <span className="ml-2 font-mono text-cl-success">
                      Saved: {settings.geminiApiKeyMasked}
                    </span>
                  )}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="AIza..."
                    className="w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                  {settings?.hasGeminiApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearGeminiApiKey')}
                      className="rounded-xl border border-cl-border bg-cl-surface-subtle px-2.5 text-xs text-cl-danger"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'openai' && (
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  OpenAI API Key
                  {settings?.openaiApiKeyMasked && (
                    <span className="ml-2 font-mono text-cl-success">
                      Saved: {settings.openaiApiKeyMasked}
                    </span>
                  )}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="password"
                    value={openaiKey}
                    onChange={(e) => setOpenaiKey(e.target.value)}
                    placeholder="sk-..."
                    className="w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                  {settings?.hasOpenaiApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearOpenaiApiKey')}
                      className="rounded-xl border border-cl-border bg-cl-surface-subtle px-2.5 text-xs text-cl-danger"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'anthropic' && (
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  Anthropic API Key
                  {settings?.anthropicApiKeyMasked && (
                    <span className="ml-2 font-mono text-cl-success">
                      Saved: {settings.anthropicApiKeyMasked}
                    </span>
                  )}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="password"
                    value={anthropicKey}
                    onChange={(e) => setAnthropicKey(e.target.value)}
                    placeholder="sk-ant-..."
                    className="w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                  {settings?.hasAnthropicApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearAnthropicApiKey')}
                      className="rounded-xl border border-cl-border bg-cl-surface-subtle px-2.5 text-xs text-cl-danger"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'openrouter' && (
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  OpenRouter API Key
                  {settings?.openrouterApiKeyMasked && (
                    <span className="ml-2 font-mono text-cl-success">
                      Saved: {settings.openrouterApiKeyMasked}
                    </span>
                  )}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="password"
                    value={openrouterKey}
                    onChange={(e) => setOpenrouterKey(e.target.value)}
                    placeholder="sk-or-..."
                    className="w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                  {settings?.hasOpenrouterApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearOpenrouterApiKey')}
                      className="rounded-xl border border-cl-border bg-cl-surface-subtle px-2.5 text-xs text-cl-danger"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'ollama' && (
              <div>
                <label className="block text-xs font-medium text-cl-ink">
                  Ollama Base URL
                </label>
                <input
                  type="text"
                  value={ollamaBaseUrl}
                  onChange={(e) => setOllamaBaseUrl(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 font-mono text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                />
              </div>
            )}

            {aiProvider === 'custom' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-cl-ink">
                    OpenAI-Compatible Base URL
                  </label>
                  <input
                    type="text"
                    value={customBaseUrl}
                    onChange={(e) => setCustomBaseUrl(e.target.value)}
                    placeholder="http://localhost:1234/v1"
                    className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 font-mono text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-cl-ink">
                    Custom API Key (Optional)
                    {settings?.customApiKeyMasked && (
                      <span className="ml-2 font-mono text-cl-success">
                        Saved: {settings.customApiKeyMasked}
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-cl-border-strong bg-cl-canvas px-3.5 py-2 text-xs text-cl-ink focus:border-cl-accent focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save All Settings
            </Button>
            <Button
              variant="secondary"
              onClick={() => testConnection('ai')}
              disabled={testingTarget === 'ai'}
            >
              {testingTarget === 'ai' ? 'Testing AI...' : 'Test AI Connection'}
            </Button>
          </div>
        </section>
      </form>

      {/* Local Cache & SQLite Stats */}
      <section className="rounded-3xl border border-cl-border bg-cl-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold text-cl-ink">
              <Database className="h-4 w-4 text-cl-success" />
              Local SQLite Storage &amp; Cache
            </div>
            <p className="mt-1 font-mono text-[11px] text-cl-ink-secondary">
              {stats?.dbPath}
            </p>
          </div>
          <Button variant="secondary" onClick={handleClearCache}>
            <Trash2 className="h-3.5 w-3.5 text-cl-danger" />
            Clear Cache ({stats?.cacheEntriesCount ?? 0})
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
          <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
            <div className="text-cl-ink-secondary">Cached Queries</div>
            <div className="mt-1 text-base font-bold text-cl-ink">
              {stats?.cacheEntriesCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
            <div className="text-cl-ink-secondary">Stored Channels</div>
            <div className="mt-1 text-base font-bold text-cl-ink">
              {stats?.channelsCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
            <div className="text-cl-ink-secondary">Tracked Videos</div>
            <div className="mt-1 text-base font-bold text-cl-ink">
              {stats?.videosCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-cl-border bg-cl-surface-subtle p-3">
            <div className="text-cl-ink-secondary">A/B Snapshots</div>
            <div className="mt-1 text-base font-bold text-cl-ink">
              {stats?.snapshotsCount ?? 0}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
