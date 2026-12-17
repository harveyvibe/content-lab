'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Loader2,
  Save,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { AiProviderId, AppSettings, DataMode } from '@content-lab/core/client';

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

export function SettingsClient({ mcpEntryPath }: { mcpEntryPath: string }) {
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
  const [testingTarget, setTestingTarget] = useState<'youtube' | 'ai' | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [origin, setOrigin] = useState('http://127.0.0.1:31300');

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
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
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
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Save failed',
      });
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
      setStatusMsg({
        type: 'ok',
        text:
          target === 'youtube'
            ? `YouTube API verified (resolved "${json.channelTitle}").`
            : `AI Provider "${json.provider}" (${json.model}) replied: ${json.reply}`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Test failed',
      });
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
    }
  }

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'content-lab': {
          command: 'node',
          args: [mcpEntryPath],
        },
        'content-lab-remote': {
          type: 'http',
          url: `${origin}/mcp`,
          headers: {
            Authorization: 'Bearer YOUR_CONTENT_LAB_TOKEN',
          },
        },
      },
    },
    null,
    2,
  );

  function copyMcp() {
    navigator.clipboard.writeText(mcpSnippet).then(() => {
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 1500);
    });
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <h1 className="text-xl font-bold text-zinc-100">
          BYOK Settings, Local Database & MCP Setup
        </h1>
        <p className="mt-1 text-xs text-zinc-400">
          All keys stay strictly on your local machine in SQLite (or `.env`)—never sent to any third-party backend other than the API provider you choose.
        </p>
      </section>

      {statusMsg && (
        <div
          className={`flex items-center gap-2 rounded-2xl border p-4 text-xs ${
            statusMsg.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* YouTube Data Engine */}
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-zinc-100">
            <KeyRound className="h-4 w-4 text-indigo-400" />
            YouTube Data Engine
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Works 100% Zero-Key via InnerTube + RSS + Google Suggest. Optionally add a free Google Cloud YouTube Data API v3 key (uses only 3 quota units per channel!).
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
                    ? 'border-indigo-500/60 bg-indigo-600/15'
                    : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-100">{m.title}</div>
                <div className="mt-1 text-[11px] text-zinc-400">{m.desc}</div>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300">
                YouTube Data API v3 Key (Optional BYOK)
                {settings?.youtubeApiKeyMasked && (
                  <span className="ml-2 text-emerald-400">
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
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => testConnection('youtube')}
                  disabled={testingTarget === 'youtube'}
                  className="shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-700"
                >
                  {testingTarget === 'youtube' ? 'Testing...' : 'Test Key'}
                </button>
                {settings?.hasYoutubeApiKey && (
                  <button
                    type="button"
                    onClick={() => clearSecret('clearYoutubeApiKey')}
                    className="shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-rose-300 hover:border-rose-500/40"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Default Lang (`hl`)
                </label>
                <input
                  type="text"
                  value={defaultHl}
                  onChange={(e) => setDefaultHl(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Region (`gl`)
                </label>
                <input
                  type="text"
                  value={defaultGl}
                  onChange={(e) => setDefaultGl(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* AI Provider BYOK */}
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-zinc-100">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            AI Provider (BYOK — Zero Markup)
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Pick any LLM provider for Outlier Breakdowns, Thumbnail Vision Audits, Title/Hook Remixes, and Transcript Pacing.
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
                    ? 'border-indigo-500/60 bg-indigo-600/15'
                    : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-100">{p.name}</div>
                <div className="mt-1 text-[10px] font-medium text-indigo-300">
                  {p.badge}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Model ID
              </label>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {aiProvider === 'gemini' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Google Gemini API Key
                  {settings?.geminiApiKeyMasked && (
                    <span className="ml-2 text-emerald-400">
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
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                  {settings?.hasGeminiApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearGeminiApiKey')}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'openai' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  OpenAI API Key
                  {settings?.openaiApiKeyMasked && (
                    <span className="ml-2 text-emerald-400">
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
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                  {settings?.hasOpenaiApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearOpenaiApiKey')}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'anthropic' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Anthropic API Key
                  {settings?.anthropicApiKeyMasked && (
                    <span className="ml-2 text-emerald-400">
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
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                  {settings?.hasAnthropicApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearAnthropicApiKey')}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'openrouter' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  OpenRouter API Key
                  {settings?.openrouterApiKeyMasked && (
                    <span className="ml-2 text-emerald-400">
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
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                  {settings?.hasOpenrouterApiKey && (
                    <button
                      type="button"
                      onClick={() => clearSecret('clearOpenrouterApiKey')}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {aiProvider === 'ollama' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Ollama Base URL
                </label>
                <input
                  type="text"
                  value={ollamaBaseUrl}
                  onChange={(e) => setOllamaBaseUrl(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {aiProvider === 'custom' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    OpenAI-Compatible Base URL
                  </label>
                  <input
                    type="text"
                    value={customBaseUrl}
                    onChange={(e) => setCustomBaseUrl(e.target.value)}
                    placeholder="http://localhost:1234/v1"
                    className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Custom API Key (Optional)
                    {settings?.customApiKeyMasked && (
                      <span className="ml-2 text-emerald-400">
                        Saved: {settings.customApiKeyMasked}
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save All Settings
            </button>
            <button
              type="button"
              onClick={() => testConnection('ai')}
              disabled={testingTarget === 'ai'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-200 hover:border-zinc-700"
            >
              {testingTarget === 'ai' ? 'Testing AI...' : 'Test AI Connection'}
            </button>
          </div>
        </section>
      </form>

      {/* MCP Server & Agent Skills */}
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-base font-semibold text-zinc-100">
            <Terminal className="h-4 w-4 text-indigo-400" />
            MCP Server & Creator Agent Skills (vidIQ MCP Alternative)
          </div>
          <button
            type="button"
            onClick={copyMcp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700"
          >
            {copiedMcp ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied JSON
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy MCP Config
              </>
            )}
          </button>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Run locally via stdio (<code className="text-indigo-300">15 tools</code>) or connect via Remote Streamable HTTP (<code className="text-indigo-300">/mcp</code> &amp; <code className="text-indigo-300">/llms.txt</code>). Pair with the 7 modular skills in <code className="text-indigo-300">skills/</code>.
        </p>

        <pre className="mt-3 overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs text-indigo-200">
          {mcpSnippet}
        </pre>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="font-semibold text-zinc-100">
              youtube-outlier-research
            </div>
            <div className="mt-1 text-zinc-400">
              Niche outlier discovery, peer baseline audit & repeatable viral angles.
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="font-semibold text-zinc-100">
              youtube-packaging-coach
            </div>
            <div className="mt-1 text-zinc-400">
              Title archetypes, thumbnail synergy & 30s retention hook scripts.
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="font-semibold text-zinc-100">
              youtube-demonetization-audit
            </div>
            <div className="mt-1 text-zinc-400">
              9-signal YPP repetitive-content & AI-slop risk assessment + fixes.
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="font-semibold text-zinc-100">
              competitor-intelligence
            </div>
            <div className="mt-1 text-zinc-400">
              Watchlist monitoring, A/B packaging swaps & blue-ocean keyword gaps.
            </div>
          </div>
        </div>
      </section>

      {/* Local Cache & SQLite Stats */}
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold text-zinc-100">
              <Database className="h-4 w-4 text-emerald-400" />
              Local SQLite Storage & Cache
            </div>
            <p className="mt-1 font-mono text-[11px] text-zinc-400">
              {stats?.dbPath}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearCache}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-rose-500/40 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cache ({stats?.cacheEntriesCount ?? 0})
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-zinc-400">Cached Queries</div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {stats?.cacheEntriesCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-zinc-400">Stored Channels</div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {stats?.channelsCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-zinc-400">Tracked Videos</div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {stats?.videosCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
            <div className="text-zinc-400">A/B Snapshots</div>
            <div className="mt-1 text-base font-bold text-zinc-100">
              {stats?.snapshotsCount ?? 0}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
