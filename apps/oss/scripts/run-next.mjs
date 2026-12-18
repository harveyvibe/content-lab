import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');

const cmd = process.argv[2] || 'dev';
const extraArgs = process.argv.slice(3);

const host = process.env.HOST?.trim() || '127.0.0.1';
const port = process.env.PORT?.trim() || '31300';

const hasFlag = (args, shortFlag, longFlag) =>
  args.some(
    (arg) =>
      arg === shortFlag ||
      arg === longFlag ||
      arg.startsWith(`${longFlag}=`) ||
      (shortFlag.length === 2 && arg.startsWith(shortFlag)),
  );

const isServerCommand = cmd === 'dev' || cmd === 'start';
const hostArgs =
  isServerCommand && !hasFlag(extraArgs, '-H', '--hostname') ? ['-H', host] : [];
const portArgs =
  isServerCommand && !hasFlag(extraArgs, '-p', '--port') ? ['-p', port] : [];

const child = spawn(
  process.execPath,
  [nextBin, cmd, ...hostArgs, ...portArgs, ...extraArgs],
  { stdio: 'inherit' },
);

child.on('error', (error) => {
  console.error(error);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
