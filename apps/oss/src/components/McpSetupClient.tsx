'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  FolderCode,
  Settings,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { ToolCatalogPublicEntry } from '@content-lab/core/client';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, toast } from '@content-lab/ui';

interface CreatorSkillInfo {
  id: string;
  title: string;
  path: string;
  summary: string;
}

const CREATOR_AGENT_SKILLS: CreatorSkillInfo[] = [
  {
    id: 'content-lab-gateway',
    title: 'Content Lab Tool Discovery',
    path: 'skills/content-lab-gateway/SKILL.md',
    summary:
      'Discover all local stdio MCP tools, schemas, and clab CLI recipes for autonomous creator workflows.',
  },
  {
    id: 'youtube-outlier-research',
    title: 'YouTube Outlier Research',
    path: 'skills/youtube-outlier-research/SKILL.md',
    summary:
      'Niche outlier discovery, trimmed-median channel baseline benchmarking, and repeatable breakout formats.',
  },
  {
    id: 'youtube-packaging-coach',
    title: 'YouTube Packaging Coach',
    path: 'skills/youtube-packaging-coach/SKILL.md',
    summary:
      'High-CTR title archetypes, complementary thumbnail briefs, and 30-second retention hook templates.',
  },
  {
    id: 'youtube-demonetization-audit',
    title: 'YPP Demonetization Audit',
    path: 'skills/youtube-demonetization-audit/SKILL.md',
    summary:
      '9-signal YPP repetitive-content & AI-slop risk assessment with prioritized protective fixes.',
  },
  {
    id: 'ypp-pre-publish-guardian',
    title: 'YPP Pre-Publish Guardian',
    path: 'skills/ypp-pre-publish-guardian/SKILL.md',
    summary:
      'Pre-publish flight check on draft titles, thumbnails, scripts, and durations before hitting Publish.',
  },
  {
    id: 'video-retention-and-sponsors',
    title: 'Retention & Sponsor Intel',
    path: 'skills/video-retention-and-sponsors/SKILL.md',
    summary:
      'Reverse-engineer Most Replayed heatmap peaks, mine viewer comments, and audit SponsorBlock deals.',
  },
  {
    id: 'competitor-intelligence',
    title: 'Competitor Intelligence',
    path: 'skills/competitor-intelligence/SKILL.md',
    summary:
      'Competitor watchlist monitoring, Title/Thumbnail A/B swap detection, and blue-ocean keyword gaps.',
  },
];

const CLI_EXAMPLES: Array<{ label: string; command: string; desc: string }> = [
  {
    label: 'List all local tools',
    command: 'npm run cli -- catalog list',
    desc: 'Inspect available tools, categories, and schemas.',
  },
  {
    label: 'Run 9-Signal YPP Channel Audit',
    command: 'npm run cli -- audit @Fireship',
    desc: 'Evaluate repetitive-content & AI-slop risk directly in your terminal.',
  },
  {
    label: 'Pre-Publish Flight Check',
    command:
      'npm run cli -- pre-publish @Fireship --title "I Built an MCP Server in 100 Seconds" --duration 480',
    desc: 'Score a draft title, duration, script, or thumbnail against recent uploads.',
  },
  {
    label: 'Most Replayed Retention Heatmap',
    command: 'npm run cli -- heatmap dQw4w9WgXcQ',
    desc: 'Correlate YouTube replay peaks with timed transcript excerpts.',
  },
  {
    label: 'Mine Comments & Sponsor Intel',
    command:
      'npm run cli -- comments dQw4w9WgXcQ --limit 60\nnpm run cli -- sponsors dQw4w9WgXcQ',
    desc: 'Extract unanswered viewer questions, pain points, and SponsorBlock segments.',
  },
  {
    label: 'Generate Stdio MCP JSON',
    command: 'npm run cli -- mcp-config',
    desc: 'Print ready-to-paste stdio MCP config resolved for your machine.',
  },
];

export function McpSetupClient({
  mcpEntryPath,
  tools,
}: {
  mcpEntryPath: string;
  tools: ToolCatalogPublicEntry[];
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const stdioConfigJson = JSON.stringify(
    {
      mcpServers: {
        'content-lab': {
          command: 'node',
          args: [mcpEntryPath],
        },
      },
    },
    null,
    2,
  );

  const claudeCodeCmd = `claude mcp add content-lab -- node "${mcpEntryPath}"`;

  function copySnippet(key: string, text: string, label: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success(`Copied ${label}`);
      setTimeout(() => setCopiedKey(null), 1500);
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="relative overflow-hidden rounded-3xl border border-cl-border bg-gradient-to-br from-cl-surface-subtle via-cl-surface to-cl-canvas p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-cl-accent/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <Badge variant="accent" className="rounded-full px-3 py-1">
              <Terminal className="h-3.5 w-3.5" />
              Local Stdio MCP · clab CLI · 7 Creator Agent Skills
            </Badge>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
              Connect Claude, Cursor &amp; Codex to Your Local Content Lab
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-cl-ink-secondary">
              Run <code className="font-mono text-cl-accent-ink">@content-lab/mcp</code> directly over stdio against your local SQLite database and BYOK / Ollama configuration—zero remote backend required.
            </p>
          </div>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cl-border bg-cl-surface px-3.5 py-2 text-xs font-semibold text-cl-ink hover:border-cl-accent/50"
          >
            <Settings className="h-3.5 w-3.5 text-cl-accent" />
            Configure BYOK &amp; Ollama
          </Link>
        </div>
      </section>

      {/* Stdio MCP JSON Config */}
      <Card className="rounded-3xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4 text-cl-accent" />
              Stdio MCP Configuration (Claude Desktop, Cursor, Windsurf, Codex)
            </CardTitle>
            <p className="mt-1 text-xs text-cl-ink-secondary">
              Build packages once with{' '}
              <code className="font-mono text-cl-accent-ink">
                npm run build:packages
              </code>
              , then add this block to your MCP client config:
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => copySnippet('mcp-json', stdioConfigJson, 'MCP JSON')}
          >
            {copiedKey === 'mcp-json' ? (
              <>
                <Check className="h-3.5 w-3.5 text-cl-success" /> Copied JSON
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy JSON
              </>
            )}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <pre className="overflow-x-auto rounded-2xl border border-cl-border bg-cl-canvas p-4 font-mono text-xs leading-relaxed text-cl-accent-ink">
            {stdioConfigJson}
          </pre>

          <div className="rounded-2xl border border-cl-border bg-cl-surface-subtle p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-cl-ink">
                Claude Code One-Liner
              </div>
              <button
                type="button"
                onClick={() =>
                  copySnippet('claude-cli', claudeCodeCmd, 'Claude Code command')
                }
                className="inline-flex items-center gap-1 rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] font-medium text-cl-ink-secondary hover:text-cl-ink"
              >
                {copiedKey === 'claude-cli' ? (
                  <>
                    <Check className="h-3 w-3 text-cl-success" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </button>
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-xs text-cl-success">
              {claudeCodeCmd}
            </pre>
          </div>
        </CardContent>
      </Card>

      {/* clab CLI Examples */}
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="h-4 w-4 text-cl-success" />
            <code className="font-mono">clab</code> Local CLI Recipes
          </CardTitle>
          <p className="text-xs text-cl-ink-secondary">
            Invoke any YouTube Outlier, YPP Shield, Heatmap, Comment Miner, or Sponsor Intel tool directly from your terminal or shell scripts.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2">
            {CLI_EXAMPLES.map((ex) => (
              <div
                key={ex.label}
                className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface-subtle p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-cl-ink">
                      {ex.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copySnippet(ex.label, ex.command, ex.label)
                      }
                      className="rounded-lg border border-cl-border bg-cl-surface p-1 text-cl-ink-secondary hover:text-cl-ink"
                      title="Copy command"
                    >
                      {copiedKey === ex.label ? (
                        <Check className="h-3 w-3 text-cl-success" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-cl-ink-secondary">
                    {ex.desc}
                  </p>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-xl border border-cl-border bg-cl-canvas p-2.5 font-mono text-[11px] text-cl-accent-ink">
                  {ex.command}
                </pre>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 7 Creator Agent Skills */}
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4 text-cl-warning" />
            7 Portable Creator Agent Skills (<code className="font-mono">skills/</code>)
          </CardTitle>
          <p className="text-xs text-cl-ink-secondary">
            Drop any directory from <code className="font-mono text-cl-accent-ink">skills/</code> into your Claude Code, Cursor, or Codex agent skills folder to teach your agent structured YouTube research &amp; YPP compliance playbooks.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CREATOR_AGENT_SKILLS.map((skill) => (
              <div
                key={skill.id}
                className="flex flex-col justify-between rounded-2xl border border-cl-border bg-cl-surface-subtle p-4 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 font-mono font-semibold text-cl-ink">
                    <FolderCode className="h-3.5 w-3.5 shrink-0 text-cl-accent" />
                    <span className="truncate">{skill.id}</span>
                  </div>
                  <p className="mt-2 leading-relaxed text-cl-ink-secondary">
                    {skill.summary}
                  </p>
                </div>
                <div className="mt-3 truncate rounded-lg border border-cl-border bg-cl-canvas px-2.5 py-1 font-mono text-[10px] text-cl-ink-muted">
                  {skill.path}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Exposed Local MCP Tools */}
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wrench className="h-4 w-4 text-cl-accent" />
            Available Local Tools ({tools.length})
          </CardTitle>
          <p className="text-xs text-cl-ink-secondary">
            Registered directly in <code className="font-mono">@content-lab/core</code> and exposed identically across the stdio MCP server and <code className="font-mono">clab</code> CLI.
          </p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-cl-border text-cl-ink-secondary">
                  <th className="py-2 pr-3">MCP Tool</th>
                  <th className="py-2 pr-3">CLI Tool ID</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cl-border/60">
                {tools.map((tool) => (
                  <tr
                    key={tool.id}
                    className="hover:bg-cl-surface-subtle/60"
                  >
                    <td className="py-2.5 pr-3 font-mono font-semibold text-cl-accent-ink">
                      {tool.mcpName}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-cl-ink-secondary">
                      {tool.id}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge className="font-mono text-[10px]">
                        {tool.category}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3 text-cl-ink-secondary">
                      {tool.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
