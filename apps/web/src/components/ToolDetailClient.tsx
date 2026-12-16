'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  Play,
  Terminal,
  Zap,
} from 'lucide-react';
import type { ToolCatalogPublicEntry } from '@content-lab/core/client';

type SnippetTab = 'mcp' | 'cli' | 'curl' | 'n8n';

export function ToolDetailClient({ tool }: { tool: ToolCatalogPublicEntry }) {
  const [origin, setOrigin] = useState('http://content-lab.localhost');
  const [snippetTab, setSnippetTab] = useState<SnippetTab>('mcp');
  const [copied, setCopied] = useState(false);

  const [jsonInput, setJsonInput] = useState(
    JSON.stringify(tool.sampleInput, null, 2),
  );
  const [authToken, setAuthToken] = useState('');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResponse, setRunResponse] = useState<{
    status: number;
    body: unknown;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const snippets: Record<SnippetTab, string> = {
    mcp: `claude mcp add --transport http content-lab ${origin}/mcp\n\n# MCP tool name: ${tool.mcpName}\n# Arguments:\n${jsonInput}`,
    cli: `npx @content-lab/cli call ${tool.id} '${JSON.stringify(tool.sampleInput)}' --remote ${origin}`,
    curl: `curl -X POST ${origin}/api/v1/call/${tool.id} \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer YOUR_CONTENT_LAB_TOKEN" \\\n  -d '${JSON.stringify(tool.sampleInput)}'`,
    n8n: `Method: POST\nURL: ${origin}/api/v1/call/${tool.id}\nHeaders:\n  Authorization: Bearer YOUR_CONTENT_LAB_TOKEN\n  Content-Type: application/json\nBody:\n${jsonInput}`,
  };

  function copySnippet() {
    navigator.clipboard.writeText(snippets[snippetTab]).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  async function handleRunLive(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setRunError(null);
    setRunResponse(null);
    try {
      const parsed = JSON.parse(jsonInput);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken.trim()) {
        headers.Authorization = `Bearer ${authToken.trim()}`;
      }
      const res = await fetch(`/api/v1/call/${encodeURIComponent(tool.id)}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(parsed),
      });
      const json = await res.json();
      setRunResponse({ status: res.status, body: json });
      if (!res.ok && json?.error) {
        setRunError(json.error);
      }
    } catch (err) {
      setRunError(
        err instanceof Error ? err.message : 'Invalid JSON or request failed',
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/catalog"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Tool Catalog
        </Link>
        <Link
          href="/console"
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:border-indigo-500/40"
        >
          Manage API Keys & BYOK Vault
        </Link>
      </div>

      {/* Header Card */}
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-300">
                {tool.id}
              </span>
              <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 font-mono text-[11px] text-zinc-400">
                MCP: {tool.mcpName}
              </span>
              {tool.byokFree && (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  BYOK = $0
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-bold text-zinc-50">
              {tool.name}
            </h1>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-zinc-400">
              {tool.description}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Unit Price</div>
              <div className="mt-1 font-mono text-base font-bold text-zinc-100">
                {tool.priceUsdMicros === 0 ? '$0.00' : tool.priceDisplay}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Success Rate</div>
              <div className="mt-1 text-base font-bold text-emerald-300">
                {tool.telemetry.successRatePct}%
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="text-zinc-400">Avg Latency</div>
              <div className="mt-1 text-base font-bold text-indigo-300">
                {tool.telemetry.avgLatencyMs}ms
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Parameters & Snippets */}
        <div className="space-y-6 lg:col-span-6">
          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <h2 className="text-sm font-semibold text-zinc-100">
              Input Parameters
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              {tool.parameters.map((p) => (
                <div
                  key={p.name}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-indigo-300">
                      {p.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                        {p.type}
                      </span>
                      {p.required ? (
                        <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                          required
                        </span>
                      ) : (
                        <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                          optional
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-zinc-400">{p.description}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Terminal className="h-4 w-4 text-indigo-400" />
                Connect via MCP / CLI / REST / n8n
              </div>
              <button
                type="button"
                onClick={copySnippet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1 text-xs">
              {(['mcp', 'cli', 'curl', 'n8n'] as SnippetTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSnippetTab(tab)}
                  className={`rounded-lg px-3 py-1 font-semibold uppercase transition ${
                    snippetTab === tab
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <pre className="mt-3 overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs text-indigo-200">
              {snippets[snippetTab]}
            </pre>
          </section>
        </div>

        {/* Right: Try Live Playground */}
        <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6 lg:col-span-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Zap className="h-4 w-4 text-amber-400" />
            Try Live (<code className="text-indigo-300">POST /api/v1/call/{tool.id}</code>)
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Leave API Token empty in local mode to run unmetered, or paste a <code className="text-indigo-300">clab_live_...</code> token to test live micro-credit metering.
          </p>

          <form onSubmit={handleRunLive} className="mt-4 space-y-3 text-xs">
            <div>
              <label className="block font-medium text-zinc-300">
                Bearer API Token (Optional)
              </label>
              <input
                type="password"
                value={authToken}
                onChange={(e) => setAuthToken(e.target.value)}
                placeholder="clab_live_..."
                className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 font-mono text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-zinc-300">
                JSON Payload
              </label>
              <textarea
                rows={7}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Running Tool...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" /> Execute Tool
                </>
              )}
            </button>
          </form>

          {runError && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {runError}
            </div>
          )}

          {runResponse && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Response</span>
                <span className="font-mono font-semibold text-zinc-200">
                  HTTP {runResponse.status}
                </span>
              </div>
              <pre className="max-h-[420px] overflow-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-[11px] text-emerald-200">
                {JSON.stringify(runResponse.body, null, 2)}
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
