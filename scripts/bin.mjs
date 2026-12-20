import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const [, , pkgName, ...rest] = process.argv;

if (!pkgName) {
  console.error('Usage: node scripts/bin.mjs <package-name[:bin-name]> [args...]');
  process.exit(1);
}

const [packageId, binName, ...extraSegments] = pkgName.split(':');
const PACKAGE_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const packageSegments = packageId ? packageId.split('/') : [];
const isValidSegment = (segment) =>
  PACKAGE_SEGMENT_PATTERN.test(segment) && segment !== '.' && segment !== '..';
const isValidPackageId =
  packageId &&
  (packageId.startsWith('@')
    ? packageSegments.length === 2 &&
      packageSegments[0].length > 1 &&
      isValidSegment(packageSegments[0].slice(1)) &&
      isValidSegment(packageSegments[1])
    : packageSegments.length === 1 && isValidSegment(packageSegments[0]));

if (
  !isValidPackageId ||
  extraSegments.length > 0 ||
  (binName !== undefined && binName.length === 0)
) {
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
const binRelativeToPackage = relative(packageDir, binPath);
if (
  binRelativeToPackage.length === 0 ||
  binRelativeToPackage === '..' ||
  binRelativeToPackage.startsWith(`..${sep}`) ||
  isAbsolute(binRelativeToPackage)
) {
  console.error(`Resolved CLI entrypoint escapes package directory for "${pkgName}": ${binPath}`);
  process.exit(1);
}
if (!existsSync(binPath) || !statSync(binPath).isFile()) {
  console.error(
    `Resolved CLI entrypoint does not exist or is not a file for "${pkgName}": ${binPath}`,
  );
  process.exit(1);
}

const child = spawn(process.execPath, [binPath, ...rest], { stdio: 'inherit' });

function stopChild(signal = 'SIGTERM') {
  if (!child.killed && child.exitCode === null && child.signalCode === null) {
    child.kill(signal);
  }
}

const signalHandlers = new Map();
for (const signal of ['SIGINT', 'SIGTERM']) {
  const handler = () => stopChild(signal);
  signalHandlers.set(signal, handler);
  process.on(signal, handler);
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
    // Remove our own handler before re-raising so POSIX delivers the default signal disposition.
    const handler = signalHandlers.get(signal);
    if (handler) {
      process.removeListener(signal, handler);
    }
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
