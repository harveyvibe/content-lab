import fs from 'node:fs';
import path from 'node:path';
import { redirect } from 'next/navigation';
import { isCloudMode } from '@content-lab/core';
import { SettingsClient } from '@/components/SettingsClient';

export const dynamic = 'force-dynamic';

function resolveMcpDistPath(): string {
  let current = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    const candidate = path.join(current, 'packages', 'mcp', 'dist', 'index.js');
    if (fs.existsSync(candidate) || fs.existsSync(path.join(current, 'packages', 'mcp', 'package.json'))) {
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(process.cwd(), 'packages/mcp/dist/index.js');
}

export default function SettingsPage() {
  if (isCloudMode()) {
    redirect('/console');
  }
  const mcpEntryPath = resolveMcpDistPath();
  return <SettingsClient mcpEntryPath={mcpEntryPath} />;
}
