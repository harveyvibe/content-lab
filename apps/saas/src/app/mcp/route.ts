import {
  enforceGatewayTokenRateLimit,
  executeGatewayTool,
  extractGatewayBearerToken,
  getAllToolsTelemetry,
  getCloudCatalogTool,
  getToolCreditCost,
  listCloudCatalogTools,
  toPublicCloudCatalogEntry,
} from '@content-lab/cloud';
import { handleMcpHttpRequest } from '@content-lab/mcp/http';
import { createContentLabMcpServer } from '@content-lab/mcp/server';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function createSaasMcpOptions() {
  return {
    discoveryMetadata: {
      edition: 'saas',
      auth: 'Bearer clab_live_... token (create in /account -> Developer API)',
      llmsTxt: '/llms.txt',
      skillMd: '/skill.md',
    },
    createServer: async (req: Request) => {
      await ensureSaasReady();
      const authToken = extractGatewayBearerToken(req);

      return createContentLabMcpServer({
        listTools: async (filter) => {
          const telemetryMap = await getAllToolsTelemetry();
          return listCloudCatalogTools({
            category: filter?.category,
            query: filter?.query,
            telemetryMap,
          });
        },
        getTool: async (toolId) => {
          const entry = getCloudCatalogTool(toolId);
          if (!entry) return null;
          const telemetryMap = await getAllToolsTelemetry();
          return toPublicCloudCatalogEntry(entry, telemetryMap.get(entry.id));
        },
        formatToolDescription: (tool) => {
          const credits = getToolCreditCost(tool.id);
          return `${tool.description} (${credits} credits/call, Miss = 0 credits)`;
        },
        executeTool: async (toolId, input) => {
          const res = await executeGatewayTool({
            toolId,
            input,
            transport: 'mcp_http',
            authToken,
            enforceBilling: true,
          });
          return {
            ok: res.ok,
            code: res.code,
            error: res.error,
            data: res.data,
            meta: res.meta
              ? (res.meta as unknown as Record<string, unknown>)
              : undefined,
          };
        },
      });
    },
  };
}

export async function GET(req: Request) {
  await ensureSaasReady();
  return handleMcpHttpRequest(req, createSaasMcpOptions());
}

export async function POST(req: Request) {
  await ensureSaasReady();
  const rateLimited = await enforceGatewayTokenRateLimit(req, 'mcp_http', 30);
  if (rateLimited) {
    rateLimited.headers.set('Access-Control-Allow-Origin', '*');
    rateLimited.headers.set(
      'Access-Control-Allow-Methods',
      'GET, POST, DELETE, OPTIONS',
    );
    rateLimited.headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Accept, Authorization, X-ContentLab-Token, Mcp-Session-Id, MCP-Protocol-Version',
    );
    return rateLimited;
  }
  return handleMcpHttpRequest(req, createSaasMcpOptions());
}

export async function DELETE(req: Request) {
  await ensureSaasReady();
  return handleMcpHttpRequest(req, createSaasMcpOptions());
}

export async function OPTIONS(req: Request) {
  return handleMcpHttpRequest(req, createSaasMcpOptions());
}
