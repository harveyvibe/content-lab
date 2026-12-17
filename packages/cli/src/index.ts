#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ensureDbReady,
  executeTool,
  getCatalogTool,
  listCatalogTools,
  toPublicCatalogEntry,
  type ToolCategory,
} from '@content-lab/core';
import { parseCliArgs } from './parser.js';

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
};

const HELP_TEXT = `Content Lab CLI (clab) — Open-Source YouTube Outlier & YPP Research Engine

Usage:
  clab catalog list [--category <ypp_shield|youtube_intel|ai_studio|workspace>] [--query <q>] [--json]
  clab catalog get <toolId> [--json]
  clab call <toolId> ['{"key":"value"}'] [--json '{"key":"value"}'] [--remote <url>] [--token <tok>]
  clab audit <channel> [--remote <url>] [--token <tok>] [--json]
  clab pre-publish <channel> --title "<draftTitle>" [--script "..."] [--duration 480] [--thumbnail <url>]
  clab heatmap <video> [--remote <url>] [--token <tok>]
  clab comments <video> [--limit 60] [--remote <url>] [--token <tok>]
  clab sponsors <video> [--remote <url>] [--token <tok>]
  clab mcp-config [--remote <url>] [--token <tok>]
`;

async function invokeTool(
  toolId: string,
  input: unknown,
  remoteUrl?: string,
  token?: string,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  const effectiveRemote = (
    remoteUrl ||
    process.env.CONTENT_LAB_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const effectiveToken = (
    token ||
    process.env.CONTENT_LAB_API_TOKEN ||
    ''
  ).trim();

  if (effectiveRemote) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (effectiveToken) {
      headers.Authorization = `Bearer ${effectiveToken}`;
    }
    const res = await fetch(
      `${effectiveRemote}/api/v1/call/${encodeURIComponent(toolId)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(input ?? {}),
      },
    );
    const json = await res.json();
    return { ok: res.ok, status: res.status, body: json };
  }

  await ensureDbReady();
  const result = await executeTool({
    toolId,
    input,
  });
  return {
    ok: result.ok,
    status: result.status,
    body: result.ok
      ? {
          data: result.data,
          meta: {
            latencyMs: result.latencyMs,
            cacheHit: Boolean(result.cacheHit),
          },
        }
      : {
          code: result.code,
          error: result.error,
          meta: { latencyMs: result.latencyMs },
        },
  };
}

export async function runCli(
  argv: string[],
  io: CliIo = DEFAULT_IO,
): Promise<number> {
  const parsed = parseCliArgs(argv);

  switch (parsed.command) {
    case 'help':
      io.stdout(HELP_TEXT);
      return 0;

    case 'catalog_list': {
      await ensureDbReady();
      const tools = listCatalogTools({
        category: (parsed.flags.category as ToolCategory | 'all') || 'all',
        query: parsed.flags.query,
      });

      if (parsed.flags.jsonOutput) {
        io.stdout(JSON.stringify(tools, null, 2));
        return 0;
      }

      io.stdout(`Content Lab Tool Catalog (${tools.length} tools):\n`);
      for (const t of tools) {
        io.stdout(
          `  ${t.id.padEnd(32)} (${t.category})\n    MCP: ${t.mcpName} — ${t.description}`,
        );
      }
      return 0;
    }

    case 'catalog_get': {
      const target = parsed.positionals[0];
      if (!target) {
        io.stderr('Error: toolId is required. Usage: clab catalog get <toolId>');
        return 1;
      }
      await ensureDbReady();
      const entry = getCatalogTool(target);
      if (!entry) {
        io.stderr(`Error: Tool "${target}" not found.`);
        return 1;
      }
      io.stdout(JSON.stringify(toPublicCatalogEntry(entry), null, 2));
      return 0;
    }

    case 'mcp_config': {
      const remote = (
        parsed.flags.remote ||
        process.env.CONTENT_LAB_API_URL ||
        ''
      )
        .trim()
        .replace(/\/+$/, '');

      if (remote) {
        const token = (
          parsed.flags.token ||
          process.env.CONTENT_LAB_API_TOKEN ||
          ''
        ).trim();
        io.stdout(
          JSON.stringify(
            {
              mcpServers: {
                'content-lab': {
                  type: 'http',
                  url: `${remote}/mcp`,
                  ...(token
                    ? { headers: { Authorization: `Bearer ${token}` } }
                    : {}),
                },
              },
            },
            null,
            2,
          ),
        );
        return 0;
      }

      io.stdout(
        JSON.stringify(
          {
            mcpServers: {
              'content-lab': {
                command: 'npx',
                args: ['-y', '@content-lab/mcp'],
              },
            },
          },
          null,
          2,
        ),
      );
      return 0;
    }

    case 'call': {
      const toolId = parsed.positionals[0];
      if (!toolId) {
        io.stderr(
          'Error: toolId is required. Usage: clab call <toolId> \'{...}\'',
        );
        return 1;
      }
      const rawJson = parsed.flags.jsonPayload ?? parsed.positionals[1] ?? '{}';
      let input: unknown;
      try {
        input = JSON.parse(rawJson);
      } catch {
        io.stderr('Error: Invalid JSON payload.');
        return 1;
      }
      const res = await invokeTool(
        toolId,
        input,
        parsed.flags.remote,
        parsed.flags.token,
      );
      io.stdout(JSON.stringify(res.body, null, 2));
      return res.ok ? 0 : 1;
    }

    case 'audit': {
      const channel = parsed.positionals[0];
      if (!channel) {
        io.stderr(
          'Error: channel is required. Usage: clab audit <@handle|UC...>',
        );
        return 1;
      }
      const res = await invokeTool(
        'ypp.audit_channel',
        { channel },
        parsed.flags.remote,
        parsed.flags.token,
      );
      io.stdout(JSON.stringify(res.body, null, 2));
      return res.ok ? 0 : 1;
    }

    case 'pre_publish': {
      const channel = parsed.positionals[0];
      if (!channel || !parsed.flags.title) {
        io.stderr(
          'Error: channel and --title are required. Usage: clab pre-publish <channel> --title "..."',
        );
        return 1;
      }
      const res = await invokeTool(
        'ypp.pre_publish_check',
        {
          channel,
          title: parsed.flags.title,
          script: parsed.flags.script,
          durationSeconds: parsed.flags.duration,
          thumbnailUrl: parsed.flags.thumbnail,
        },
        parsed.flags.remote,
        parsed.flags.token,
      );
      io.stdout(JSON.stringify(res.body, null, 2));
      return res.ok ? 0 : 1;
    }

    case 'heatmap': {
      const video = parsed.positionals[0];
      if (!video) {
        io.stderr('Error: video ID or URL is required.');
        return 1;
      }
      const res = await invokeTool(
        'youtube.retention_heatmap',
        { video },
        parsed.flags.remote,
        parsed.flags.token,
      );
      io.stdout(JSON.stringify(res.body, null, 2));
      return res.ok ? 0 : 1;
    }

    case 'comments': {
      const video = parsed.positionals[0];
      if (!video) {
        io.stderr('Error: video ID or URL is required.');
        return 1;
      }
      const res = await invokeTool(
        'youtube.mine_comments',
        { video, limit: parsed.flags.limit ?? 60 },
        parsed.flags.remote,
        parsed.flags.token,
      );
      io.stdout(JSON.stringify(res.body, null, 2));
      return res.ok ? 0 : 1;
    }

    case 'sponsors': {
      const video = parsed.positionals[0];
      if (!video) {
        io.stderr('Error: video ID or URL is required.');
        return 1;
      }
      const res = await invokeTool(
        'youtube.sponsor_intel',
        { video },
        parsed.flags.remote,
        parsed.flags.token,
      );
      io.stdout(JSON.stringify(res.body, null, 2));
      return res.ok ? 0 : 1;
    }
  }
}

function isDirectCliRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(fs.realpathSync(entry)).href === import.meta.url;
  } catch {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  }
}

if (isDirectCliRun()) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
