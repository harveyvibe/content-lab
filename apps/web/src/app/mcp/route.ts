import { handleMcpHttpRequest } from '@content-lab/mcp/http';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handleMcpHttpRequest(req);
}

export async function POST(req: Request) {
  return handleMcpHttpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpHttpRequest(req);
}

export async function OPTIONS(req: Request) {
  return handleMcpHttpRequest(req);
}
