#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const OSS_TARGETS = [
  'packages/core',
  'packages/ui',
  'packages/mcp',
  'packages/cli',
  'skills',
  'apps/oss',
];

const IGNORE_DIRS = new Set([
  'node_modules',
  'dist',
  '.next',
  '.turbo',
  '.git',
  'coverage',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.mdx',
  '.css',
  '.yml',
  '.yaml',
  '.env',
  '.example',
]);

const FORBIDDEN_PACKAGES = [
  '@content-lab/cloud',
  'better-auth',
  'standardwebhooks',
  '@polar-sh/',
];

const FORBIDDEN_RULES = [
  {
    name: 'cloud-package-import',
    regex: /@content-lab\/cloud/,
  },
  {
    name: 'better-auth-leak',
    regex: /\bbetter-auth\b/,
  },
  {
    name: 'standardwebhooks-leak',
    regex: /\bstandardwebhooks\b/,
  },
  {
    name: 'polar-sdk-leak',
    regex: /@polar-sh\//,
  },
  {
    name: 'polar-env-leak',
    regex: /\bPOLAR_[A-Z0-9_]+/,
  },
  {
    name: 'turso-env-leak',
    regex: /\bTURSO_[A-Z0-9_]+/,
  },
  {
    name: 'upstash-env-leak',
    regex: /\bUPSTASH_[A-Z0-9_]+/,
  },
  {
    name: 'cloud-mode-env-leak',
    regex: /\bCONTENT_LAB_CLOUD_MODE\b/,
  },
  {
    name: 'is-cloud-mode-leak',
    regex: /\bisCloudMode\b/,
  },
  {
    name: 'cloud-guard-leak',
    regex: /\bcloud-guard\b/,
  },
  {
    name: 'paywall-modal-leak',
    regex: /\bPaywallModal\b/,
  },
  {
    name: 'balance-micros-leak',
    regex: /\bbalanceMicros\b/,
  },
  {
    name: 'format-micro-usd-leak',
    regex: /\bformatMicroUsd\b/,
  },
  {
    name: 'price-usd-micros-leak',
    regex: /\bpriceUsdMicros\b/,
  },
  {
    name: 'insufficient-credits-leak',
    regex: /\bINSUFFICIENT_CREDITS\b/,
  },
  {
    name: 'gateway-token-prefix-leak',
    regex: /\bclab_live_/,
  },
  {
    name: 'local-port-31300-leak',
    regex: /(?:localhost|127\.0\.0\.1):31300/,
  },
  {
    name: 'dot-localhost-leak',
    regex: /\.localhost\b/,
    allowFiles: [
      /^apps\/oss\/next\.config\.[cm]?[jt]s$/,
      /^apps\/oss\/scripts\/run-next\.mjs$/,
      /^packages\/core\/src\/security\/ssrf\.ts$/,
      /^packages\/core\/tests\/security\.test\.ts$/,
    ],
  },
  {
    name: 'loopback-ip-leak',
    regex: /127\.0\.0\.1/,
    allowFiles: [
      /^apps\/oss\/scripts\/run-next\.mjs$/,
      /^packages\/core\/src\/security\/ssrf\.ts$/,
      /^packages\/core\/tests\/security\.test\.ts$/,
      // Standard default Ollama base URL in local-first OSS engine/settings
      /^packages\/core\/src\/ai\/providers\.ts$/,
      /^packages\/core\/src\/db\/repo\.ts$/,
      /^apps\/oss\/src\/components\/SettingsClient\.tsx$/,
    ],
  },
];

function walkFiles(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) return collected;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, collected);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (TEXT_EXTENSIONS.has(ext) || entry.name === '.env.example') {
        collected.push(full);
      }
    }
  }
  return collected;
}

const violations = [];
let scannedFiles = 0;

for (const relTarget of OSS_TARGETS) {
  const absTarget = path.join(REPO_ROOT, relTarget);
  if (!fs.existsSync(absTarget)) continue;

  // 1. Check package.json dependencies explicitly
  const pkgJsonPath = path.join(absTarget, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const allDeps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
        ...(pkg.peerDependencies ?? {}),
        ...(pkg.optionalDependencies ?? {}),
      };
      for (const depName of Object.keys(allDeps)) {
        for (const forbidden of FORBIDDEN_PACKAGES) {
          if (depName === forbidden || depName.startsWith(forbidden)) {
            violations.push({
              file: path.relative(REPO_ROOT, pkgJsonPath).replace(/\\/g, '/'),
              line: 1,
              rule: 'forbidden-package-dep',
              excerpt: `Forbidden dependency "${depName}"`,
            });
          }
        }
      }
    } catch (err) {
      violations.push({
        file: path.relative(REPO_ROOT, pkgJsonPath).replace(/\\/g, '/'),
        line: 1,
        rule: 'invalid-package-json',
        excerpt: String(err),
      });
    }
  }

  // 2. Scan all source/doc files line-by-line
  const files = walkFiles(absTarget);
  for (const absFile of files) {
    scannedFiles += 1;
    const relFile = path.relative(REPO_ROOT, absFile).replace(/\\/g, '/');
    const content = fs.readFileSync(absFile, 'utf8');
    const lines = content.split(/\r?\n/);

    for (const rule of FORBIDDEN_RULES) {
      if (rule.allowFiles?.some((re) => re.test(relFile))) {
        continue;
      }
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (rule.regex.test(line)) {
          violations.push({
            file: relFile,
            line: i + 1,
            rule: rule.name,
            excerpt: line.trim().slice(0, 120),
          });
        }
      }
    }
  }
}

if (violations.length > 0) {
  console.error(
    `[check-oss-boundaries] FAILED — found ${violations.length} OSS boundary violation(s) across ${scannedFiles} scanned files:\n`,
  );
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.excerpt}`);
  }
  process.exit(1);
}

console.log(
  `[check-oss-boundaries] PASSED — 0 violations across ${scannedFiles} OSS files (${OSS_TARGETS.filter((t) => fs.existsSync(path.join(REPO_ROOT, t))).join(', ')}).`,
);
