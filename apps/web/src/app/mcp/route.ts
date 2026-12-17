import { isCloudMode } from '@content-lab/core';
import { handleMcpHttpRequest } from '@content-lab/mcp/http';
import { enforceGatewayTokenRateLimit } from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  return handleMcpHttpRequest(req, { enforceBilling: isCloudMode() });
}

export async function POST(req: Request) {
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
  return handleMcpHttpRequest(req, { enforceBilling: isCloudMode() });
}

export async function DELETE(req: Request) {
  return handleMcpHttpRequest(req, { enforceBilling: isCloudMode() });
}

export async function OPTIONS(req: Request) {
  return handleMcpHttpRequest(req, { enforceBilling: isCloudMode() });
}
