import { afterEach, describe, expect, it } from 'vitest';
import {
  executeTool,
  getCatalogTool,
  getYouTubeFetch,
  listCatalogTools,
  setYouTubeFetch,
  TOOL_CATALOG,
  toPublicCatalogEntry,
} from '../src/index.js';

afterEach(() => {
  setYouTubeFetch(null);
});

describe('tools/catalog & executeTool (pure OSS)', () => {
  it('exposes 13 pure OSS tools with zero billing/pricing metadata', () => {
    expect(TOOL_CATALOG).toHaveLength(13);
    const ids = new Set(TOOL_CATALOG.map((t) => t.id));
    const mcpNames = new Set(TOOL_CATALOG.map((t) => t.mcpName));
    expect(ids.size).toBe(13);
    expect(mcpNames.size).toBe(13);

    expect(getCatalogTool('ypp.audit_channel')?.mcpName).toBe(
      'audit_channel_demonetization',
    );
    expect(getCatalogTool('audit_channel_demonetization')?.id).toBe(
      'ypp.audit_channel',
    );
    expect(listCatalogTools({ category: 'ypp_shield' })).toHaveLength(3);

    const pub = toPublicCatalogEntry(getCatalogTool('ypp.audit_channel')!);
    expect(pub.id).toBe('ypp.audit_channel');
    expect(Object.keys(pub).sort()).toEqual([
      'byokProviders',
      'cacheTtlSec',
      'cacheable',
      'category',
      'description',
      'id',
      'mcpName',
      'name',
      'parameters',
      'sampleInput',
      'sampleOutput',
    ]);
  });

  it('validates input schemas and executes tool handlers cleanly', async () => {
    const unknown = await executeTool({
      toolId: 'nonexistent.tool',
      input: {},
    });
    expect(unknown.ok).toBe(false);
    expect(unknown.status).toBe(404);
    expect(unknown.code).toBe('TOOL_NOT_FOUND');

    const invalid = await executeTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '' },
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.status).toBe(400);
    expect(invalid.code).toBe('INVALID_INPUT');

    const ok = await executeTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      handlerOverride: async (toolId, parsed) => ({
        data: { toolId, channel: parsed.channel, overallRiskScore: 15 },
        cacheHit: true,
      }),
    });
    expect(ok.ok).toBe(true);
    expect(ok.status).toBe(200);
    expect(ok.cacheHit).toBe(true);
    expect(ok.data).toEqual({
      toolId: 'ypp.audit_channel',
      channel: '@Fireship',
      overallRiskScore: 15,
    });
  });

  it('supports pluggable YouTube fetch transport seam', () => {
    expect(getYouTubeFetch()).toBe(globalThis.fetch);
    const customFetch = (async () => new Response('ok')) as typeof fetch;
    setYouTubeFetch(customFetch);
    expect(getYouTubeFetch()).toBe(customFetch);
    setYouTubeFetch(null);
    expect(getYouTubeFetch()).toBe(globalThis.fetch);
  });
});
