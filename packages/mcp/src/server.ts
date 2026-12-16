import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  ensureDbReady,
  executeGatewayTool,
  formatMicroUsd,
  getAllToolsTelemetry,
  getCatalogTool,
  listCatalogTools,
  TOOL_CATALOG,
  toPublicCatalogEntry,
} from '@content-lab/core';

export interface CreateMcpServerOptions {
  authToken?: string | null;
  transport?: 'mcp_stdio' | 'mcp_http';
  enforceBilling?: boolean;
}

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(message: string) {
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `Error: ${message}` }],
  };
}

export function createContentLabMcpServer(
  options: CreateMcpServerOptions = {},
): McpServer {
  const transport = options.transport ?? 'mcp_stdio';
  const server = new McpServer({
    name: 'content-lab',
    version: '0.2.0',
  });

  // 1. Meta-discovery tool: catalog_search
  server.registerTool(
    'catalog_search',
    {
      title: 'Search Content Lab Tool Catalog',
      description:
        'Discover available Content Lab Creator Intelligence & YPP Shield tools, live prices (micro-USD / USD), BYOK-free indicators, and live success/latency telemetry.',
      inputSchema: {
        category: z
          .enum(['all', 'ypp_shield', 'youtube_intel', 'ai_studio', 'workspace'])
          .optional()
          .default('all'),
        query: z.string().optional().describe('Optional search filter'),
      },
    },
    async (args) => {
      try {
        await ensureDbReady();
        const telemetryMap = await getAllToolsTelemetry();
        const tools = listCatalogTools({
          category: args.category,
          query: args.query,
          telemetryMap,
        });
        return jsonResult({
          count: tools.length,
          tools: tools.map((t) => ({
            id: t.id,
            mcpName: t.mcpName,
            name: t.name,
            category: t.category,
            priceDisplay: t.priceDisplay,
            priceUsdMicros: t.priceUsdMicros,
            byokFree: t.byokFree,
            description: t.description,
            telemetry: t.telemetry,
          })),
        });
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  // 2. Meta-discovery tool: catalog_get_tool
  server.registerTool(
    'catalog_get_tool',
    {
      title: 'Inspect Content Lab Tool Schema & Pricing',
      description:
        'Get complete parameters, pricing, BYOK rules, sample input/output, and telemetry for a specific Content Lab tool ID or MCP tool name.',
      inputSchema: {
        toolId: z
          .string()
          .min(1)
          .describe('Canonical tool ID (e.g. ypp.audit_channel) or MCP name'),
      },
    },
    async (args) => {
      try {
        await ensureDbReady();
        const entry = getCatalogTool(args.toolId);
        if (!entry) {
          return errorResult(`Tool "${args.toolId}" not found in catalog.`);
        }
        const telemetryMap = await getAllToolsTelemetry();
        return jsonResult(
          toPublicCatalogEntry(entry, telemetryMap.get(entry.id)),
        );
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  // 3-15. Executable tools routed through unified metered gateway
  for (const tool of TOOL_CATALOG) {
    const priceLabel =
      tool.priceUsdMicros === 0
        ? 'Free'
        : `${formatMicroUsd(tool.priceUsdMicros)}/call${tool.byokFree ? ', BYOK Free' : ''}`;

    server.registerTool(
      tool.mcpName,
      {
        title: tool.name,
        description: `${tool.description} [${priceLabel}]`,
        inputSchema: tool.zodShape,
      },
      async (args) => {
        const res = await executeGatewayTool({
          toolId: tool.id,
          input: args,
          transport,
          authToken: options.authToken,
          enforceBilling: options.enforceBilling,
        });

        if (!res.ok) {
          return errorResult(
            res.code ? `[${res.code}] ${res.error || 'Tool execution failed'}` : res.error || 'Tool execution failed',
          );
        }

        const payload =
          res.data && typeof res.data === 'object' && !Array.isArray(res.data)
            ? { ...(res.data as Record<string, unknown>), _gateway: res.meta }
            : { result: res.data, _gateway: res.meta };

        return jsonResult(payload);
      },
    );
  }

  return server;
}
