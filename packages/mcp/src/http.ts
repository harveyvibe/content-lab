import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ensureDbReady, TOOL_CATALOG } from '@content-lab/core';
import { createContentLabMcpServer } from './server.js';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, X-ContentLab-Token, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [key, val] of Object.entries(CORS_HEADERS)) {
    headers.set(key, val);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export interface HandleMcpHttpOptions {
  createServer?: (req: Request) => McpServer | Promise<McpServer>;
  discoveryMetadata?: Record<string, unknown>;
}

export async function handleMcpHttpRequest(
  req: Request,
  options: HandleMcpHttpOptions = {},
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method === 'GET') {
    const accept = req.headers.get('accept') || '';
    if (!accept.includes('text/event-stream') || accept.includes('text/html')) {
      return new Response(
        JSON.stringify(
          {
            name: 'content-lab',
            version: '0.3.0',
            transport: 'streamable-http',
            endpoint: '/mcp',
            toolsCount: TOOL_CATALOG.length + 2,
            ...(options.discoveryMetadata ?? {}),
          },
          null,
          2,
        ),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...CORS_HEADERS,
          },
        },
      );
    }
  }

  if (req.method === 'DELETE') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed.' },
        id: null,
      }),
      {
        status: 405,
        headers: {
          'Content-Type': 'application/json',
          Allow: 'GET, POST, DELETE, OPTIONS',
          ...CORS_HEADERS,
        },
      },
    );
  }

  await ensureDbReady();

  const rawBody = await req.text();
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32700, message: 'Parse error: Invalid JSON' },
        id: null,
      }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS,
        },
      },
    );
  }

  const headers = new Headers(req.headers);
  const currentAccept = headers.get('accept') || '';
  if (
    !currentAccept.includes('application/json') ||
    !currentAccept.includes('text/event-stream')
  ) {
    headers.set('accept', 'application/json, text/event-stream');
  }
  if (!headers.get('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const normalizedReq = new Request(req.url, {
    method: 'POST',
    headers,
    body: rawBody,
  });

  const server = options.createServer
    ? await options.createServer(req)
    : createContentLabMcpServer();

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const res = await transport.handleRequest(normalizedReq, { parsedBody });
    return withCors(res);
  } finally {
    await server.close().catch(() => {});
  }
}
