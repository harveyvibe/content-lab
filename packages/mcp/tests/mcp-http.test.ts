import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureDbReady, resetDbForTesting } from '@content-lab/core';
import { handleMcpHttpRequest } from '../src/http.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-mcp-http-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'mcp.db');
  resetDbForTesting();
  await ensureDbReady();
});

afterAll(async () => {
  resetDbForTesting();
  delete process.env.CONTENT_LAB_DB_PATH;
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('@content-lab/mcp streamable HTTP transport (pure OSS)', () => {
  it('serves GET /mcp discovery metadata with zero billing metadata', async () => {
    const res = await handleMcpHttpRequest(
      new Request('https://example.test/mcp', { method: 'GET' }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      name: string;
      transport: string;
      toolsCount: number;
    };
    expect(json.name).toBe('content-lab');
    expect(json.transport).toBe('streamable-http');
    expect(json.toolsCount).toBe(15);
  });

  it('handles initialize, tools/list (15 tools), and catalog_search tool call over POST /mcp', async () => {
    const initRes = await handleMcpHttpRequest(
      new Request('https://example.test/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'vitest', version: '1.0.0' },
          },
        }),
      }),
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      result?: { serverInfo?: { name: string } };
    };
    expect(initJson.result?.serverInfo?.name).toBe('content-lab');

    const listRes = await handleMcpHttpRequest(
      new Request('https://example.test/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
      }),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      result?: { tools?: Array<{ name: string; description?: string }> };
    };
    const tools = listJson.result?.tools ?? [];
    const names = tools.map((t) => t.name);
    expect(names).toHaveLength(15);
    expect(names).toContain('search_niche_outliers');
    expect(names).toContain('audit_channel_demonetization');
    expect(names).toContain('pre_publish_ypp_check');
    expect(names).toContain('audit_channel_portfolio');
    expect(names).toContain('get_video_retention_heatmap');
    expect(names).toContain('mine_video_comments');
    expect(names).toContain('get_video_sponsor_intel');
    expect(names).toContain('catalog_search');
    expect(names).toContain('catalog_get_tool');
    for (const tool of tools) {
      expect(tool.description ?? '').not.toMatch(/\/call|\$0\.\d+/);
    }

    const callRes = await handleMcpHttpRequest(
      new Request('https://example.test/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'catalog_search',
            arguments: { category: 'ypp_shield' },
          },
        }),
      }),
    );
    expect(callRes.status).toBe(200);
    const callJson = (await callRes.json()) as {
      result?: { content?: Array<{ text?: string }> };
    };
    const text = callJson.result?.content?.[0]?.text || '';
    const parsed = JSON.parse(text) as {
      count: number;
      tools: Array<Record<string, unknown>>;
    };
    expect(parsed.count).toBe(3);
    expect(parsed.tools.map((t) => t.id)).toContain('ypp.pre_publish_check');
    expect('priceDisplay' in (parsed.tools[0] ?? {})).toBe(false);
  });
});
