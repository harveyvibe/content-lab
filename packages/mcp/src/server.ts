import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  ensureDbReady,
  executeTool as executeCoreTool,
  getCatalogTool,
  listCatalogTools,
  TOOL_CATALOG,
  toPublicCatalogEntry,
  type CatalogToolEntry,
  type ToolCategory,
} from '@content-lab/core';

export interface McpToolExecutionOutcome {
  ok: boolean;
  code?: string;
  error?: string;
  data?: unknown;
  meta?: Record<string, unknown>;
}

export interface CreateMcpServerOptions {
  executeTool?: (
    toolId: string,
    input: unknown,
  ) => Promise<McpToolExecutionOutcome>;
  listTools?: (filter?: {
    category?: ToolCategory | 'all';
    query?: string;
  }) => Promise<unknown[]> | unknown[];
  getTool?: (toolId: string) => Promise<unknown | null> | unknown | null;
  formatToolDescription?: (tool: CatalogToolEntry) => string;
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
  const server = new McpServer({
    name: 'content-lab',
    version: '0.3.0',
  });

  // 1. Meta-discovery tool: catalog_search
  server.registerTool(
    'catalog_search',
    {
      title: 'Search Content Lab Tool Catalog',
      description:
        'Discover available Content Lab Creator Intelligence & YPP Shield tools, categories, and input schemas.',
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
        const tools = options.listTools
          ? await options.listTools({
              category: args.category,
              query: args.query,
            })
          : listCatalogTools({
              category: args.category,
              query: args.query,
            }).map((t) => ({
              id: t.id,
              mcpName: t.mcpName,
              name: t.name,
              category: t.category,
              byokProviders: t.byokProviders,
              description: t.description,
            }));
        return jsonResult({
          count: tools.length,
          tools,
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
      title: 'Inspect Content Lab Tool Schema',
      description:
        'Get complete parameters, sample input/output, and schema details for a specific Content Lab tool ID or MCP tool name.',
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
        if (options.getTool) {
          const custom = await options.getTool(args.toolId);
          if (!custom) {
            return errorResult(`Tool "${args.toolId}" not found in catalog.`);
          }
          return jsonResult(custom);
        }
        const entry = getCatalogTool(args.toolId);
        if (!entry) {
          return errorResult(`Tool "${args.toolId}" not found in catalog.`);
        }
        return jsonResult(toPublicCatalogEntry(entry));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  // 3-15. Executable tools routed through pure OSS executeTool (or injected cloud executor)
  for (const tool of TOOL_CATALOG) {
    const description = options.formatToolDescription
      ? options.formatToolDescription(tool)
      : tool.description;

    server.registerTool(
      tool.mcpName,
      {
        title: tool.name,
        description,
        inputSchema: tool.zodShape,
      },
      async (args) => {
        const res: McpToolExecutionOutcome = options.executeTool
          ? await options.executeTool(tool.id, args)
          : await executeCoreTool({
              toolId: tool.id,
              input: args,
            });

        if (!res.ok) {
          return errorResult(
            res.code
              ? `[${res.code}] ${res.error || 'Tool execution failed'}`
              : res.error || 'Tool execution failed',
          );
        }

        if (res.meta) {
          const payload =
            res.data && typeof res.data === 'object' && !Array.isArray(res.data)
              ? { ...(res.data as Record<string, unknown>), _meta: res.meta }
              : { result: res.data, _meta: res.meta };
          return jsonResult(payload);
        }

        return jsonResult(res.data ?? {});
      },
    );
  }

  return server;
}
