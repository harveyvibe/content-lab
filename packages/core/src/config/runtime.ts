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

export function isCloudMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CONTENT_LAB_CLOUD_MODE?.trim() === 'true';
}

export function isVercelRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  const vercel = env.VERCEL?.trim();
  return vercel === '1' || vercel === 'true';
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

export function resolveDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResolvedDatabaseConfig {
  const remoteUrl =
    env.TURSO_DATABASE_URL?.trim() || env.LIBSQL_URL?.trim() || '';
  const authToken =
    env.TURSO_AUTH_TOKEN?.trim() || env.LIBSQL_AUTH_TOKEN?.trim() || undefined;

  if (remoteUrl && /^(libsql|https?|wss?):\/\//i.test(remoteUrl)) {
    return {
      url: remoteUrl,
      authToken,
      isRemote: true,
      isMemory: false,
      displayPath: 'remote:libsql',
    };
  }

  const overridePath = env.CONTENT_LAB_DB_PATH?.trim();
  if (
    (isVercelRuntime(env) || isCloudMode(env)) &&
    env.NODE_ENV !== 'test' &&
    overridePath !== ':memory:'
  ) {
    throw new Error(
      'TURSO_DATABASE_URL (or LIBSQL_URL) is required in Vercel/Cloud mode.',
    );
  }

  let dbPath: string;
  if (overridePath) {
    dbPath =
      overridePath === ':memory:' ? ':memory:' : path.resolve(overridePath);
  } else {
    const repoRoot = findRepoRoot(process.cwd());
    dbPath = repoRoot
      ? path.join(repoRoot, 'data', 'content-lab.db')
      : path.join(os.homedir(), '.content-lab', 'content-lab.db');
  }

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

export function requireVaultSecretForCloud(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const secret = env.CONTENT_LAB_VAULT_SECRET?.trim() ?? '';
  if (isCloudMode(env) && secret.length < 32) {
    throw new Error(
      'CONTENT_LAB_VAULT_SECRET must be at least 32 characters in Cloud Mode.',
    );
  }
  return secret;
}
