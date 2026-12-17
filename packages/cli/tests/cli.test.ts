import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureDbReady, resetDbForTesting } from '@content-lab/core';
import { runCli } from '../src/index.js';
import { parseCliArgs } from '../src/parser.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-cli-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'cli.db');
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

describe('@content-lab/cli (pure OSS)', () => {
  it('parses subcommands and flags accurately', () => {
    const pre = parseCliArgs([
      'pre-publish',
      '@Fireship',
      '--title',
      'New Draft',
      '--duration',
      '420',
      '--remote=https://example.com',
    ]);
    expect(pre.command).toBe('pre_publish');
    expect(pre.positionals[0]).toBe('@Fireship');
    expect(pre.flags.title).toBe('New Draft');
    expect(pre.flags.duration).toBe(420);
    expect(pre.flags.remote).toBe('https://example.com');

    const callCmd = parseCliArgs([
      'call',
      'youtube.retention_heatmap',
      '{"video":"dQw4w9WgXcQ"}',
    ]);
    expect(callCmd.command).toBe('call');
    expect(callCmd.positionals).toEqual([
      'youtube.retention_heatmap',
      '{"video":"dQw4w9WgXcQ"}',
    ]);
  });

  it('lists 13 pure OSS tools, inspects a tool, and prints stdio or remote mcp-config', async () => {
    const out1: string[] = [];
    const code1 = await runCli(['catalog', 'list', '--json'], {
      stdout: (t) => out1.push(t),
      stderr: (t) => out1.push(t),
    });
    expect(code1).toBe(0);
    const list = JSON.parse(out1.join('\n')) as Array<{ id: string }>;
    expect(list).toHaveLength(13);

    const out2: string[] = [];
    const code2 = await runCli(['catalog', 'get', 'ypp.audit_channel'], {
      stdout: (t) => out2.push(t),
      stderr: (t) => out2.push(t),
    });
    expect(code2).toBe(0);
    const detail = JSON.parse(out2.join('\n')) as Record<string, unknown>;
    expect(detail.id).toBe('ypp.audit_channel');
    expect('priceDisplay' in detail).toBe(false);

    // Default mcp-config emits local stdio config with zero hardcoded localhost URLs
    const outStdio: string[] = [];
    const codeStdio = await runCli(['mcp-config'], {
      stdout: (t) => outStdio.push(t),
      stderr: (t) => outStdio.push(t),
    });
    expect(codeStdio).toBe(0);
    const stdioCfg = JSON.parse(outStdio.join('\n')) as {
      mcpServers: { 'content-lab': { command: string; args: string[] } };
    };
    expect(stdioCfg.mcpServers['content-lab'].command).toBe('npx');
    expect(stdioCfg.mcpServers['content-lab'].args).toContain(
      '@content-lab/mcp',
    );

    // Explicit --remote emits HTTP config
    const out3: string[] = [];
    const code3 = await runCli(
      ['mcp-config', '--remote', 'https://example.com', '--token', 'test_token_123'],
      {
        stdout: (t) => out3.push(t),
        stderr: (t) => out3.push(t),
      },
    );
    expect(code3).toBe(0);
    const mcpCfg = JSON.parse(out3.join('\n')) as {
      mcpServers: {
        'content-lab': { url: string; headers: { Authorization: string } };
      };
    };
    expect(mcpCfg.mcpServers['content-lab'].url).toBe(
      'https://example.com/mcp',
    );
    expect(mcpCfg.mcpServers['content-lab'].headers.Authorization).toBe(
      'Bearer test_token_123',
    );
  });
});
