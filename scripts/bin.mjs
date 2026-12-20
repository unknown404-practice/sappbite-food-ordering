import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const [, , pkgName, ...rest] = process.argv;

if (!pkgName) {
  console.error('Usage: node scripts/bin.mjs <package-name[:bin-name]> [args...]');
  process.exit(1);
}

const [packageId, binName, ...extraSegments] = pkgName.split(':');
if (!packageId || extraSegments.length > 0 || (binName !== undefined && binName.length === 0)) {
  console.error(`Invalid package specifier: ${pkgName}`);
  process.exit(1);
}

function findPackageDir(startDir, targetPackage) {
  let current = resolve(startDir);
  while (true) {
    const candidate = join(current, 'node_modules', targetPackage);
    if (existsSync(join(candidate, 'package.json'))) {
      return candidate;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

const packageDir = findPackageDir(process.cwd(), packageId);
if (!packageDir) {
  console.error(`Could not locate package "${packageId}" from ${process.cwd()}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const binField = manifest.bin;

let relativeBin;
if (typeof binField === 'string') {
  const defaultName = packageId.split('/').pop();
  if (binName !== undefined && binName !== defaultName) {
    console.error(`Binary "${binName}" not found in package "${packageId}"`);
    process.exit(1);
  }
  relativeBin = binField;
} else if (binField && typeof binField === 'object') {
  if (binName !== undefined) {
    relativeBin = Object.hasOwn(binField, binName) ? binField[binName] : undefined;
    if (typeof relativeBin !== 'string' || relativeBin.length === 0) {
      console.error(`Binary "${binName}" not found in package "${packageId}"`);
      process.exit(1);
    }
  } else {
    const defaultName = packageId.split('/').pop();
    relativeBin =
      (defaultName && Object.hasOwn(binField, defaultName) ? binField[defaultName] : undefined) ??
      Object.values(binField)[0];
  }
}

if (typeof relativeBin !== 'string' || relativeBin.length === 0) {
  console.error(`Could not resolve CLI entrypoint for "${pkgName}"`);
  process.exit(1);
}

const binPath = resolve(packageDir, relativeBin);
if (!existsSync(binPath)) {
  console.error(`Resolved CLI entrypoint does not exist for "${pkgName}": ${binPath}`);
  process.exit(1);
}

const child = spawn(process.execPath, [binPath, ...rest], { stdio: 'inherit' });

function stopChild(signal = 'SIGTERM') {
  if (!child.killed && child.exitCode === null && child.signalCode === null) {
    child.kill(signal);
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stopChild(signal));
}

if (typeof process.send === 'function') {
  process.on('message', (message) => {
    if (message === 'sappbite:shutdown') {
      stopChild('SIGTERM');
    }
  });
  process.on('disconnect', () => stopChild('SIGTERM'));
}

child.on('error', (error) => {
  console.error(`Failed to execute ${pkgName}:`, error);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
