import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ResolvedDatabaseConfig {
  url: string;
  authToken?: string;
  isRemote: boolean;
  isMemory: boolean;
  displayPath: string;
}

function findRepoRoot(startDir: string): string | null {
  let current = path.resolve(startDir);
  for (let i = 0; i < 8; i += 1) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
          name?: string;
        };
        if (parsed.name === 'content-lab') {
          return current;
        }
      } catch {
        // Continue walking up
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

export function toLibsqlFileUrl(dbPath: string): string {
  if (dbPath === ':memory:') return ':memory:';
  return `file:${dbPath.replace(/\\/g, '/')}`;
}

export function resolveLocalDbPath(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const overridePath = env.CONTENT_LAB_DB_PATH?.trim();
  if (overridePath) {
    return overridePath === ':memory:' ? ':memory:' : path.resolve(overridePath);
  }
  const repoRoot = findRepoRoot(process.cwd());
  return repoRoot
    ? path.join(repoRoot, 'data', 'content-lab.db')
    : path.join(os.homedir(), '.content-lab', 'content-lab.db');
}

export function resolveLocalDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResolvedDatabaseConfig {
  const dbPath = resolveLocalDbPath(env);
  if (dbPath === ':memory:') {
    return {
      url: ':memory:',
      isRemote: false,
      isMemory: true,
      displayPath: ':memory:',
    };
  }

  return {
    url: toLibsqlFileUrl(dbPath),
    isRemote: false,
    isMemory: false,
    displayPath: dbPath,
  };
}
