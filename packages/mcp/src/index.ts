#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ensureDbReady } from '@content-lab/core';
import { createContentLabMcpServer } from './server.js';

async function main() {
  await ensureDbReady();
  const server = createContentLabMcpServer({ transport: 'mcp_stdio' });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Content Lab MCP server running on stdio');
}

main().catch((err) => {
  console.error('Fatal MCP error:', err);
  process.exit(1);
});
